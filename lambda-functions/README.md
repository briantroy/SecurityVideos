# Lambda functions

Copies of the code running in AWS (us-east-1) as of 2026-12-29. Each folder is named after its Lambda function, and each downloaded package matched Lambda's SHA-256 checksum. Editing a file here does not deploy it.

## Changed since the copy, not yet deployed

All of these work with the web app as it was before this branch, and can be deployed one at a time in any order.

| Function | Change |
|---|---|
| `camera_temperatures`, `camera_batteries` | The `latest` request takes camera names from `camera-info.json` (bucket `security-alarms-metadata`) instead of scanning the history table, which had grown too large to read in time. Needs `s3:GetObject` on that file. No longer logs the request. |
| `last5Videos_v3` | Paging rewritten: a next-page key whenever there are older videos, and it stops at the end of history. No longer logs the request. |
| `internalJWTAuthenticator` | Passes the user's email to the API. Less logging. |
| `authStatus`, `googleIDTokentoJWT` | Less logging. |
| `UserSeenVideos_v2`, `video-event-view` | Only the signed-in user's own records. This takes effect once `internalJWTAuthenticator` is deployed too. |
| `getCameraNamesv2` | Changes are accepted only from the web app's own origins. |
| `gAppsFamilyAuthenticator` | The Google token must be issued to this app. `GOOGLE_CLIENT_ID` can override the built-in ID. |

## Settings

Every function uses the handler `lambda_function.lambda_handler`. Layers and environment variable values are not included.

| Function | Called by | Runtime | Memory (MB) | Timeout (s) | Environment variables | Layers |
|---|---|---|---|---|---|---|
| last5Videos_v3 | `GET /lastfive`, `GET /lastfive/{camera}` | python3.13 | 128 | 30 | | |
| getCameraNamesv2 | `GET`, `POST /cameras` | python3.13 | 128 | 11 | | |
| camera_temperatures | `GET /temperatures/latest`, `/temperatures/history` | python3.14 | 128 | 29 | | |
| camera_batteries | `GET /battery/latest`, `/battery/history` | python3.14 | 128 | 30 | | |
| UserSeenVideos_v2 | `GET /viewed-videos/{userId}` | python3.13 | 128 | 30 | `EVENT_VIEWS_TABLE_NAME`, `VIDEO_VIEWS_TABLE_NAME`, `MAX_EVENTS_LIMIT`, `MAX_VIDEOS_LIMIT` | |
| video-event-view | `PUT /viewed-videos/{userId}` | python3.13 | 128 | 3 | `EVENT_VIEWS_TABLE_NAME`, `VIDEO_VIEWS_TABLE_NAME` | |
| camera-images-api_v2 | `GET /still-images/lastfive`, `/still-images/lastfive/{camera}` | python3.13 | 128 | 12 | | |
| security-image-labels-api_v2 | `GET /image/labels` | python3.13 | 128 | 190 | | |
| googleIDTokentoJWT | `POST /auth/google` | python3.13 | 128 | 3 | `GOOGLE_CLIENT_ID`, `JWT_SECRET`, `ALLOWED_DOMAIN` | Python-JWT, Python-google-auth, Python-requests |
| authStatus | `/auth/status` | python3.13 | 128 | 3 | `JWT_SECRET` | Python-JWT |
| authLogout | `POST /auth/logout` | python3.13 | 128 | 3 | | |
| internalJWTAuthenticator | API authorizer (session cookie) | python3.13 | 128 | 12 | `JWT_SECRET` | Python-JWT |
| gAppsFamilyAuthenticator | API authorizer for `/image/labels` | python3.8 | 128 | 3 | | |
| optionsCORSHandler | `OPTIONS` requests | python3.13 | 128 | 3 | | |
| security_cam_video_added | S3 video upload | python3.9 | 512 | 90 | | ffmpeg |
| security-image-upload-processor-rekognition | S3 still image upload | python3.8 | 128 | 15 | | |

Older function versions that the current `v4` API stage does not call are not included.
