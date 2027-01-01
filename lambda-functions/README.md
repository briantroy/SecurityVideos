# Lambda functions

Copies of the code running in AWS (us-east-1) as of 2026-12-29. Each folder is named after its Lambda function, and each downloaded package matched Lambda's SHA-256 checksum. Editing a file here does not deploy it; the script below does.

## Deploying

`scripts/deploy-lambdas.sh` puts this code live. Run it yourself, from a clone of this repo, with your own AWS sign-in. Nothing in GitHub can reach AWS. It needs `aws`, `curl`, `git` and `python3`.

```bash
git clone https://github.com/briantroy/SecurityVideos.git   # the first time
git pull
./scripts/deploy-lambdas.sh                                 # what differs from live; changes nothing
./scripts/deploy-lambdas.sh apply                           # upload it, after you type yes
./scripts/deploy-lambdas.sh apply camera_temperatures       # only the functions named
./scripts/deploy-lambdas.sh restore ~/lambda-backups/<time> # put back what apply replaced
```

- **Code only.** Settings, environment variables, layers, routes, triggers and permissions are still changed by hand, and the script does not create functions.
- **Merged code only.** `apply` needs a clean checkout at the latest `development` or `master` on GitHub.
- **Checked.** It saves the live code first. After each upload it calls the function with its request in [deploy-checks.json](deploy-checks.json), and confirms the API still refuses anyone who is not signed in. If either fails, it puts the old code back and stops.
- **Changes made in AWS are kept.** A function whose live code was never in this repo is left alone. `FORCE="name"` replaces it anyway.
- **The API check can be skipped** with `IGNORE_API=1`: to deploy a fix while the API is failing, or a change that is meant to alter how it answers.

The test requests write nothing. The two upload processors fail on theirs straight away, so each deploy of one adds errors to its CloudWatch figures.

A new function needs a folder here and an entry in `deploy-checks.json`, which must be a request that changes nothing. To test the script: `python3 scripts/tests/test_deploy_lambdas.py`.

## Changed since the first copy

Deployed on 2026-12-29; the live code was then compared with these files and matched. All of these also work with the web app as it was before this branch.

| Function | Change |
|---|---|
| `camera_temperatures`, `camera_batteries` | The `latest` request takes camera names from `camera-info.json` (bucket `security-alarms-metadata`) instead of scanning the history table, which had grown too large to read in time. Needs `s3:GetObject` on that file. No longer logs the request. |
| `last5Videos_v3` | Paging rewritten: a next-page key whenever there are older videos, and it stops at the end of history. No longer logs the request. |
| `internalJWTAuthenticator` | Passes the user's email to the API. Less logging. |
| `authStatus`, `googleIDTokentoJWT` | Less logging. |
| `UserSeenVideos_v2`, `video-event-view` | Only the signed-in user's own records. |
| `getCameraNamesv2` | Changes are accepted only from the web app's own origins. |
| `gAppsFamilyAuthenticator` | The Google token must be issued to this app. `GOOGLE_CLIENT_ID` can override the built-in ID. |

Changed here on 2026-12-31, and live only once the script has been run. All of these also work with the web app as it was before the change.

| Function | Change |
|---|---|
| `security_cam_video_added` | A video with no camera time is dated when it arrives, in milliseconds. `camera-info.json` is replaced only if it has not changed since it was read (if the runtime's SDK can). |
| `getCameraNamesv2` | `camera-info.json` is replaced only if it has not changed since it was read; answers 409 if it keeps changing. |
| `googleIDTokentoJWT` | The web app can read why a sign-in was refused. |
| `camera_batteries` | At most 31 days of history. Errors carry no internal detail. |
| `last5Videos_v3`, `camera-images-api_v2` | At most 200 results in one request. |
| `UserSeenVideos_v2`, `video-event-view` | A signed-in email is required. Errors carry no internal detail. |

Search by object, live only once the script has been run. It also works with the web app as it was before the change; the search in the web app needs it, and says so until then. No new permissions or settings.

| Function | Change |
|---|---|
| `last5Videos_v3` | `objects` (names, separated by commas) returns only events holding one of them, going back through history; `moving=1` leaves out things that did not move. Each page looks back at most seven days, and says how far it got. Requests without `objects` are answered as before. |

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
