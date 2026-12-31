""" API endpoint handler to load videos """
from __future__ import print_function

import json
import time
from datetime import date, timedelta
import boto3
from boto3.dynamodb.conditions import Key
from decimal import Decimal
from boto3.dynamodb.conditions import Attr

ALLOWED_ORIGINS = {
    "https://security-videos.brianandkelly.ws",
    "https://sec-vid-dev.brianandkelly.ws",
    "http://localhost:3000"
}

# History is considered finished after this many days in a row with no videos.
MAX_EMPTY_DAYS = 60
# Most videos one request returns. The app asks for up to 100.
MAX_RESULTS = 200
# DynamoDB applies a filter after the limit, so filtered queries read more.
FILTERED_QUERY_LIMIT = 100
# API Gateway gives up after 29 seconds. Stop reading early enough to answer:
# with less than this left we return what we have (or, lower still, nothing).
STOP_WITH_RESULTS_MS = 15000
STOP_EMPTY_MS = 8000


class DecimalEncoder(json.JSONEncoder):
    """Convert DynamoDB Decimal to int/float for JSON serialization."""
    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super(DecimalEncoder, self).default(obj)


def lambda_handler(event, context):
    """ Lambda Handler """
    # Get the Origin header (handle both possible capitalizations)
    headers_in = event.get('headers') or {}
    origin = headers_in.get('origin') or headers_in.get('Origin')

    cors_headers = {
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Vary': 'Origin'
    }
    # Only echo allowed origins
    if origin in ALLOWED_ORIGINS:
        cors_headers['Access-Control-Allow-Origin'] = origin

    # Figure out HTTP method (works with both HTTP API and REST API event shapes)
    method = event.get('httpMethod') or event.get('requestContext', {}).get('http', {}).get('method')

    # Handle preflight OPTIONS request
    if method == 'OPTIONS':
        return {
            "statusCode": 204,
            "headers": cors_headers,
            "body": ""
        }

    dyndb = boto3.resource('dynamodb')

    # Parse inputs safely
    qs = event.get('queryStringParameters') or {}
    path = event.get('pathParameters') or {}

    # camera in the path (e.g., /videos/{camera})
    camera_name = path.get('camera')

    num_results = min(max(1, to_int(qs.get('num_results'), 10)), MAX_RESULTS)
    older_than_ts = to_int(qs.get('older_than_ts'), None)
    newer_than_ts = to_int(qs.get('newer_than_ts'), None)

    if camera_name:
        # One camera's history is a single index, so one query is enough. There
        # is a next page only when DynamoDB says so.
        page = query_camera(dyndb, camera_name, num_results, older_than_ts, newer_than_ts)
        items, next_key = page.get('Items', []), page.get('LastEvaluatedKey')
    else:
        video_date = qs.get('video_date') or time.strftime('%Y-%m-%d')
        filter_expression = build_filter(qs['filter']) if 'filter' in qs else None
        table = dyndb.Table('security_video_timeline')
        if newer_than_ts is not None:
            # Checking for new videos: only the requested day
            page = query_day(table, video_date, filter_expression, num_results, older_than_ts, newer_than_ts)
            items, next_key = page.get('Items', []), page.get('LastEvaluatedKey')
        else:
            items, next_key = read_timeline(
                table, video_date, older_than_ts, num_results, filter_expression, context)

    print("camera={} filter={} requested={} returned={} next={}".format(
        camera_name, qs.get('filter'), num_results, len(items), next_key))

    response = generate_signed_uri({
        'Items': items,
        'Count': len(items),
        'LastEvaluatedKey': next_key
    })
    return {
        "statusCode": 200,
        "headers": cors_headers,
        "body": json.dumps(response, cls=DecimalEncoder)
    }


def to_int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def build_filter(filter_name):
    """ The DynamoDB filter expression for one of the saved camera groups. """
    this_filter = get_s3_camera_metadata()['filters'][filter_name]
    if this_filter['operator'] == 'contains':
        return Attr('camera_name').contains(this_filter['value'])
    if this_filter['operator'] == 'not_contains':
        return ~Attr('camera_name').contains(this_filter['value'])
    if this_filter['operator'] == 'in':
        return Attr('camera_name').is_in(this_filter['value'])
    return None


def previous_day(video_date):
    """ The day before a YYYY-MM-DD date, or None if it is not a date. """
    try:
        return (date.fromisoformat(video_date) - timedelta(days=1)).isoformat()
    except (ValueError, OverflowError):
        return None


def read_timeline(table, video_date, older_than_ts, num_results, filter_expression, context):
    """
    Read newest-first from video_date backwards, one day at a time, until there
    are num_results videos.

    Returns (items, next_key). next_key says where the next page starts and is
    None only when there is nothing older.
    """
    items = []
    empty_days = 0
    day_has_videos = False

    while True:
        page = query_day(table, video_date, filter_expression,
                         num_results - len(items), older_than_ts, None)
        items.extend(page.get('Items', []))
        day_has_videos = day_has_videos or page.get('ScannedCount', 0) > 0
        last_key = page.get('LastEvaluatedKey')

        if last_key:
            older_than_ts = last_key['event_ts']
        else:
            # Finished with this day
            empty_days = 0 if day_has_videos else empty_days + 1
            day_has_videos = False
            older_than_ts = None
            video_date = previous_day(video_date)
            if video_date is None or empty_days >= MAX_EMPTY_DAYS:
                return items, None

        if len(items) >= num_results:
            break
        time_left = context.get_remaining_time_in_millis()
        if time_left < STOP_EMPTY_MS or (items and time_left < STOP_WITH_RESULTS_MS):
            break

    next_key = {'capture_date': video_date}
    if older_than_ts is not None:
        next_key['event_ts'] = older_than_ts
    return items, next_key


def query_camera(dyndb, camera_name, num_results, older_than_ts, newer_than_ts):
    """ One page of a single camera's videos. """
    table = dyndb.Table('security_alarm_videos')
    key_cond = Key('camera_name').eq(camera_name)
    scan_forward = False
    if older_than_ts is not None:
        key_cond = key_cond & Key('event_ts').lt(older_than_ts)
    elif newer_than_ts is not None:
        key_cond = key_cond & Key('event_ts').gt(newer_than_ts)
        scan_forward = True

    return table.query(
        Select='ALL_ATTRIBUTES',
        KeyConditionExpression=key_cond,
        ScanIndexForward=scan_forward,
        Limit=num_results,
    )


def query_day(table, video_date, filter_expression, num_results, older_than_ts, newer_than_ts):
    """ One page of one day of the all-camera timeline. """
    key_cond = Key('capture_date').eq(video_date)
    scan_forward = False
    if older_than_ts is not None:
        key_cond = key_cond & Key('event_ts').lt(older_than_ts)
    elif newer_than_ts is not None:
        key_cond = key_cond & Key('event_ts').gt(newer_than_ts)
        scan_forward = True

    query = {
        'Select': 'ALL_ATTRIBUTES',
        'KeyConditionExpression': key_cond,
        'ScanIndexForward': scan_forward,
        'Limit': num_results,
    }
    if filter_expression is not None:
        query['FilterExpression'] = filter_expression
        query['Limit'] = FILTERED_QUERY_LIMIT
    return table.query(**query)


def generate_signed_uri(data):
    """ Generates signed URIs for the videos - allowing app to load them.

    :param data: List of videos for which signed URIs will be generated.
    :return: The updated data with signed URIs
    """

    s3_client = boto3.client('s3')
    bucket = "security-alarms"
    new_items = []
    expiration = 3600 * 48

    for item in data['Items']:
        url = s3_client.generate_presigned_url(
            ClientMethod='get_object',
            Params={
                'Bucket': bucket,
                'Key': item['object_key']
            },
            ExpiresIn=expiration
        )
        item['uri'] = url
        if 'object_key_small' in item:
            url = s3_client.generate_presigned_url(
                ClientMethod='get_object',
                Params={
                    'Bucket': bucket,
                    'Key': item['object_key_small']
                },
                ExpiresIn=expiration
            )
            item['uri_small_video'] = url
        # fin
        if 'thumbnail_key' in item and item['thumbnail_key'] != "":
            url = s3_client.generate_presigned_url(
                ClientMethod='get_object',
                Params={
                    'Bucket': bucket,
                    'Key': item['thumbnail_key']
                },
                ExpiresIn=expiration
            )
            item['thumbnail_uri'] = url
        new_items.append(item)

    # end for

    data['Items'] = new_items

    return data

def get_s3_camera_metadata():
    import boto3
    import json
    bucket_name = "security-alarms-metadata"
    metadata_file = "camera-info.json"
    s3_resource = boto3.resource('s3')

    content_object = s3_resource.Object(bucket_name, metadata_file)
    file_content = content_object.get()['Body'].read().decode('utf-8')
    json_content = json.loads(file_content)
    return json_content