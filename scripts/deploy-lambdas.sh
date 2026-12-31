#!/usr/bin/env bash
# Puts the function code in lambda-functions/ live, from your own machine with
# your own AWS sign-in. It replaces code only: never settings, routes, triggers
# or permissions.
#
#   ./scripts/deploy-lambdas.sh                       what differs from live (changes nothing)
#   ./scripts/deploy-lambdas.sh apply [function ...]  upload it, after you confirm
#   ./scripts/deploy-lambdas.sh restore <folder>      put back the code that apply saved
#
#   FORCE="name ..."  replace a function although AWS has code the repo never had
#   IGNORE_API=1      skip the API check: to fix an API that is failing, or to change how it answers
#
# Needs: aws, curl, git, python3.

set -euo pipefail
shopt -s inherit_errexit 2> /dev/null || true
umask 077

export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
readonly ROOT
readonly API=https://api.security-videos.brianandkelly.ws/v4
readonly APP_ORIGIN=https://security-videos.brianandkelly.ws
readonly BACKUPS="$HOME/lambda-backups"
readonly SELF=./scripts/deploy-lambdas.sh
FORCE=${FORCE:-}
IGNORE_API=${IGNORE_API:-}

TMP=""
PENDING="" # a function whose upload has started and has not yet passed its checks
UNDO=""
UNDO_DIR=""
BEFORE=""
READY=""
STATE=""
DETAIL=""

say() { printf '%s\n' "$*"; }
die() {
    printf 'STOP: %s\n' "$*" >&2
    exit 1
}
tool() { python3 -I "$ROOT/scripts/lambda_package.py" "$ROOT/lambda-functions" "$@"; }
has() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }

finish() {
    local status=$?
    [ -z "$PENDING" ] || printf '\n%s may be running the new code. %s\n' "$PENDING" "$UNDO" >&2
    [ -z "$TMP" ] || rm -rf "$TMP"
    exit "$status"
}
trap finish EXIT

# ---------- the live API ----------

probe() {
    local method=$1 path=$2
    shift 2
    curl -s -o /dev/null --max-time 30 -X "$method" "$@" -w "$method $path %{http_code}" "$API/$path" || true
    printf '\n'
}

# How the live API treats someone who is not signed in. It must not change
api_state() {
    local junk="deploy-check-$RANDOM$RANDOM"
    probe GET cameras
    probe GET cameras -H "Cookie: session_token=$junk"
    probe GET lastfive -H "Cookie: session_token=$junk"
    probe GET image/labels -H "Authorization: $junk"
    probe GET auth/status -H "Cookie: session_token=$junk"
    probe OPTIONS lastfive -H "Origin: $APP_ORIGIN" -H "Access-Control-Request-Method: GET"
    probe POST auth/google -H "Content-Type: application/json" --data '{}'
}

# No failures, and no data for someone who is not signed in
healthy() {
    local let_in
    if grep -q -E ' (000|5[0-9][0-9])$' <<< "$1"; then return 1; fi
    let_in=$(grep -E '^GET (cameras|lastfive|image/labels) ' <<< "$1" | grep -v -E ' (401|403)$' || true)
    [ -z "$let_in" ]
}

api_unchanged() {
    local now=""
    for _ in 1 2 3; do
        now=$(api_state)
        [ "$now" != "$BEFORE" ] || return 0
        sleep 5
    done
    printf 'The API now answers differently:\n%s\n' "$now" >&2
    return 1
}

# ---------- comparing ----------

# Downloads what is live to $TMP/<name>.live.zip and notes its checksum and architecture
fetch_live() {
    local info sha arch url
    # --query keeps the function's settings, which include secrets, out of the reply
    info=$(aws lambda get-function --function-name "$1" \
        --query '[Configuration.CodeSha256, Configuration.Architectures[0], Code.Location]' --output text) ||
        die "cannot read $1"
    read -r sha arch url <<< "$info"
    curl -sSf --max-time 120 -o "$TMP/$1.live.zip" "$url" || die "could not download the code of $1"
    [ "$(tool sha "$TMP/$1.live.zip")" = "$sha" ] || die "the download of $1 does not match what AWS says is live"
    printf '%s %s\n' "$sha" "$arch" > "$TMP/$1.meta"
}

# Sets STATE to same, ready or foreign (AWS has code the repo never had), and DETAIL
compare() {
    local differences state sha file note
    differences=$(tool compare "$1" "$TMP/$1.live.zip") || die "cannot compare $1"
    STATE=same
    DETAIL=""
    while IFS=$'\t' read -r state sha file; do
        [ -n "$state" ] || continue
        [ "$STATE" = foreign ] || STATE=ready
        case $state in
            changed) note="differs" ;;
            added) note="new, not in AWS yet" ;;
            removed) note="in AWS but not in the repo, so it would be removed" ;;
            *) die "cannot compare $1" ;;
        esac
        # A version git knows is an older one of ours; any other was made in AWS
        if [ "$sha" != - ] && ! git -C "$ROOT" cat-file -e "$sha" 2> /dev/null; then
            STATE=foreign
            note="$note. AWS's version has never been in the repo"
        fi
        DETAIL+="      $file: $note"$'\n'
    done <<< "$differences"
}

# Lists how each named function differs, and puts those to upload in READY
plan() {
    local name same=0
    READY=""
    for name in "$@"; do
        fetch_live "$name"
        compare "$name"
        if [ "$STATE" = same ]; then
            same=$((same + 1))
            continue
        fi
        if [ "$STATE" = foreign ] && ! has "$name" "$FORCE"; then
            say "  $name: LEFT ALONE, because uploading would lose a change made in AWS"
            say "      To replace it anyway: FORCE=$name $SELF apply"
        else
            say "  $name: would be updated"
            READY="$READY $name"
        fi
        printf '%s' "$DETAIL"
    done
    say "  $same of $# match what is live."
}

# ---------- the checkout ----------

# Prints why this checkout must not be deployed from, or nothing
checkout_problem() {
    local head branch
    git -C "$ROOT" fetch --quiet origin development master 2> /dev/null ||
        { say "GitHub could not be reached to compare with"; return 0; }
    [ -z "$(git -C "$ROOT" status --porcelain)" ] ||
        { say "there are uncommitted or untracked files"; return 0; }
    head=$(git -C "$ROOT" rev-parse HEAD)
    for branch in development master; do
        [ "$head" != "$(git -C "$ROOT" rev-parse "origin/$branch")" ] || return 0
    done
    say "the commit checked out is not the latest development or master on GitHub"
}

# Deploying master after development has moved on would put older code live
warn_if_older() {
    git -C "$ROOT" diff --quiet HEAD origin/development -- 'lambda-functions/*/*' ||
        say "NOTE: development on GitHub has different function code. Make sure you are not putting older code live."
}

# ---------- uploading ----------

# Calls a function with its harmless test request and prints "error:status"
call_function() {
    local error
    tool event "$1" > "$TMP/event.json" || return 1
    error=$(aws lambda invoke --function-name "$1" --payload "fileb://$TMP/event.json" \
        --query FunctionError --output text "$TMP/reply") || return 1
    tool result "$TMP/reply" "$error" || return 1
    rm -f "$TMP/reply" # it can hold links to videos
}

# Replaces a function's code and confirms AWS now has exactly that package
upload() {
    local name=$1 package=$2 arch=$3 now
    # AWS replies with the function's settings, which include secrets: never show it
    aws lambda update-function-code --function-name "$name" --architectures "$arch" \
        --zip-file "fileb://$package" > /dev/null || return 1
    aws lambda wait function-updated --function-name "$name" || return 1
    now=$(aws lambda get-function-configuration --function-name "$name" --query CodeSha256 --output text) || return 1
    [ "$now" = "$(tool sha "$package")" ]
}

deploy_one() {
    local name=$1 sha arch before after
    read -r sha arch < "$TMP/$name.meta"
    before=$(call_function "$name") ||
        die "cannot call $name, so a new version could not be checked. Nothing was uploaded for it."
    tool zip "$name" "$TMP/$name.new.zip" || die "cannot package $name"
    cp "$TMP/$name.live.zip" "$UNDO_DIR/$name.zip"
    say "Uploading $name"
    PENDING=$name
    if upload "$name" "$TMP/$name.new.zip" "$arch" &&
        after=$(call_function "$name") &&
        tool judge "$before" "$after" &&
        { [ -n "$IGNORE_API" ] || api_unchanged; }; then
        PENDING=""
        say "  uploaded and checked"
        return 0
    fi
    say "$name failed its check. Putting the old code back."
    upload "$name" "$UNDO_DIR/$name.zip" "$arch" || die "could not put $name back. $UNDO"
    PENDING=""
    die "$name is back on its old code. Nothing after it was uploaded. $UNDO"
}

confirm() {
    local answer
    say ""
    say "$1"
    printf 'Type yes to go ahead: '
    read -r answer || answer=""
    say ""
    [ "$answer" = yes ] || die "not confirmed, so nothing was changed"
}

do_apply() {
    local problem name
    problem=$(checkout_problem)
    [ -z "$problem" ] || die "apply only deploys what is merged, and $problem"
    say "Comparing with what is live:"
    plan "$@"
    [ -n "$READY" ] || { say "Nothing to deploy."; return 0; }
    warn_if_older
    if [ -z "$IGNORE_API" ]; then
        BEFORE=$(api_state)
        healthy "$BEFORE" || {
            say "$BEFORE"
            die "the API is not answering as it should, before any change. To deploy a fix anyway: IGNORE_API=1 $SELF apply"
        }
    fi
    confirm "Upload to the LIVE functions:$READY"
    UNDO_DIR="$BACKUPS/$(date -u +%Y%m%d-%H%M%SZ)"
    mkdir -p "$UNDO_DIR"
    UNDO="To put the old code back: $SELF restore $UNDO_DIR"
    for name in $READY; do deploy_one "$name"; done
    say "Done. $UNDO"
}

do_restore() {
    local dir=$1 package name arch names=""
    [ -d "$dir" ] || die "there is no folder $dir"
    for package in "$dir"/*.zip; do
        [ -e "$package" ] || die "there is no saved code in $dir"
        names="$names $(basename "$package" .zip)"
    done
    confirm "Put this saved code back on the LIVE functions:$names"
    for name in $names; do
        arch=$(aws lambda get-function-configuration --function-name "$name" \
            --query 'Architectures[0]' --output text) || die "cannot read $name"
        say "Restoring $name"
        upload "$name" "$dir/$name.zip" "$arch" || die "could not restore $name"
    done
    BEFORE=$(api_state)
    healthy "$BEFORE" || {
        say "$BEFORE"
        die "the code is back, but the API is still not answering as it should"
    }
    say "Done. The API is answering as it should."
}

main() {
    local step=${1:-look} needed names problem
    [ $# -eq 0 ] || shift
    case $step in
        look | apply | restore) ;;
        *) die "unknown step '$step'. Use: apply, restore <folder>, or nothing to just look" ;;
    esac
    for needed in aws curl git python3; do
        command -v "$needed" > /dev/null || die "$needed is needed"
    done
    TMP=$(mktemp -d)
    if [ "$step" = restore ]; then
        [ $# -eq 1 ] || die "use: $SELF restore <folder>"
        do_restore "$1"
        return
    fi
    names=$(tool names "$@")
    # shellcheck disable=SC2086 # function names have no spaces
    if [ "$step" = apply ]; then
        do_apply $names
        return
    fi
    problem=$(checkout_problem)
    [ -z "$problem" ] || say "NOTE: apply would refuse, because $problem."
    say "Comparing with what is live:"
    # shellcheck disable=SC2086
    plan $names
    if [ -z "$READY" ]; then say "Nothing to deploy."; else say "To deploy: $SELF apply"; fi
    say "Nothing was changed."
}

main "$@"
