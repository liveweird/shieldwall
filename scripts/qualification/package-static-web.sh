#!/usr/bin/env bash

set -euo pipefail

usage() {
  printf 'Usage: %s <local-git-commit> <new-output-directory>\n' "$0" >&2
  exit 2
}

stage() {
  printf '\n==> %s\n' "$1"
}

if [ "$#" -ne 2 ]; then
  usage
fi

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
repository=$(git -C "$script_directory/../.." rev-parse --show-toplevel)
commit=$(git -C "$repository" rev-parse --verify "$1^{commit}") || {
  printf 'Commit is not available in the local repository: %s\n' "$1" >&2
  exit 2
}
source_date_epoch=$(git -C "$repository" show -s --format=%ct "$commit")
short_commit=$(git -C "$repository" rev-parse --short=12 "$commit")

output_parent_input=$(dirname -- "$2")
output_name=$(basename -- "$2")
if [ ! -d "$output_parent_input" ] || [ "$output_name" = '.' ] || [ "$output_name" = '..' ]; then
  printf 'Output parent must exist and output must name a new directory: %s\n' "$2" >&2
  exit 2
fi
output_parent=$(CDPATH= cd -- "$output_parent_input" && pwd -P)
output_directory=$output_parent/$output_name
if [ -e "$output_directory" ]; then
  printf 'Refusing to replace existing output: %s\n' "$output_directory" >&2
  exit 2
fi

require_bind_path() {
  case "$1" in
    *,*)
      printf \
        'Docker --mount supports colons in bind paths but uses commas as delimiters; choose a path without a comma: %s\n' \
        "$1" >&2
      exit 2
      ;;
  esac
}
temporary_parent=${TMPDIR:-/tmp}
require_bind_path "$temporary_parent"
require_bind_path "$output_directory"
require_bind_path "$script_directory/package-static-web.sh"
require_bind_path "$script_directory/playwright.archive.config.ts"

mkdir "$output_directory"
printf '%s\n' \
  'Qualification is incomplete. Preserve this directory for diagnosis and retry with a new output directory.' \
  >"$output_directory/INCOMPLETE"

temporary_root=$(mktemp -d "$temporary_parent/shieldwall-static-release.XXXXXX")
production_image=
dev_image=
browser_image=
production_container_id=
build_container_id=
browser_container_id=

cleanup() {
  status=$?
  trap - EXIT
  for container_id in "$production_container_id" "$build_container_id" "$browser_container_id"; do
    if [ -n "$container_id" ]; then
      docker container rm -f "$container_id" >/dev/null 2>&1 || true
    fi
  done
  for image in "$production_image" "$dev_image" "$browser_image"; do
    if [ -n "$image" ]; then
      docker image rm "$image" >/dev/null 2>&1 || true
    fi
  done
  case "$temporary_root" in
    "$temporary_parent"/shieldwall-static-release.*) rm -rf -- "$temporary_root" ;;
    *) printf 'Refusing unsafe temporary cleanup: %s\n' "$temporary_root" >&2 ;;
  esac
  exit "$status"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

source_directory=$temporary_root/source
production_web=$temporary_root/production-web
independent_web=$temporary_root/independent-web
archive_web=$temporary_root/archive-web
browser_artifacts=$temporary_root/playwright-artifacts
mkdir \
  "$source_directory" \
  "$production_web" \
  "$independent_web" \
  "$archive_web" \
  "$browser_artifacts"

run_nonce=$(printf '%s' "${temporary_root##*.}" | tr '[:upper:]' '[:lower:]')
run_id=shieldwall-qualification-$short_commit-$run_nonce
production_image=$run_id-production
dev_image=$run_id-dev
browser_image=$run_id-browser
production_container=$run_id-production-copy
build_container=$run_id-independent-build
browser_container=$run_id-browser-smoke
extract_image=node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8

host_uid=$(id -u)
host_gid=$(id -g)
archive_name=shieldwall-web.tar.gz

printf '%s\n' "$commit" >"$output_directory/SOURCE_COMMIT"
printf '%s\n' "$source_date_epoch" >"$output_directory/SOURCE_DATE_EPOCH"

stage 'Recording qualification tool provenance in Docker'
docker run --rm \
  --network none \
  --user "$host_uid:$host_gid" \
  --mount "type=bind,src=$script_directory/package-static-web.sh,dst=/tools/package-static-web.sh,readonly" \
  --mount "type=bind,src=$script_directory/playwright.archive.config.ts,dst=/tools/playwright.archive.config.ts,readonly" \
  --mount "type=bind,src=$output_directory,dst=/output" \
  --entrypoint sh \
  "$extract_image" \
  -ec '
    script_hash=$(sha256sum /tools/package-static-web.sh)
    config_hash=$(sha256sum /tools/playwright.archive.config.ts)
    printf "%s  scripts/qualification/package-static-web.sh\n" "${script_hash%% *}" \
      > /output/QUALIFICATION_TOOL_SHA256SUMS
    printf "%s  scripts/qualification/playwright.archive.config.ts\n" "${config_hash%% *}" \
      >> /output/QUALIFICATION_TOOL_SHA256SUMS
  '

stage "Extracting commit $commit in Docker"
git -C "$repository" archive --format=tar "$commit" |
  docker run --rm -i \
    --network none \
    --user "$host_uid:$host_gid" \
    --mount "type=bind,src=$source_directory,dst=/source" \
    --entrypoint tar \
    "$extract_image" \
    -xf - -C /source

stage 'Building the production image'
docker build \
  --target production \
  --tag "$production_image" \
  "$source_directory" 2>&1 | tee "$output_directory/production-build.log"

stage 'Preparing the pinned development image'
docker build \
  --target dev \
  --tag "$dev_image" \
  "$source_directory" 2>&1 | tee "$output_directory/dev-image-build.log"

stage 'Running a fresh independent pnpm build in an owned container'
build_container_id=$(docker create \
  --name "$build_container" \
  --network none \
  "$dev_image" \
  pnpm build)
set +e
docker start --attach "$build_container_id" 2>&1 | tee "$output_directory/independent-build.log"
build_pipeline_status=("${PIPESTATUS[@]}")
set -e
build_state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$build_container_id")
build_state_name=${build_state%% *}
build_exit_code=${build_state##* }
if [ "${build_pipeline_status[1]}" -ne 0 ]; then
  exit "${build_pipeline_status[1]}"
fi
if [ "$build_state_name" != exited ]; then
  printf 'Independent build container did not reach exited state: %s\n' "$build_state" >&2
  exit 1
fi
if [ "$build_exit_code" -ne 0 ]; then
  exit "$build_exit_code"
fi
if [ "${build_pipeline_status[0]}" -ne 0 ]; then
  exit "${build_pipeline_status[0]}"
fi

stage 'Extracting and comparing production and independent web bytes'
production_container_id=$(docker create --name "$production_container" "$production_image")
docker cp "$production_container_id:/usr/share/nginx/html/." "$production_web"
docker cp "$build_container_id:/workspace/dist/." "$independent_web"
docker run --rm \
  --network none \
  --user "$host_uid:$host_gid" \
  --mount "type=bind,src=$production_web,dst=/production,readonly" \
  --mount "type=bind,src=$independent_web,dst=/independent,readonly" \
  --mount "type=bind,src=$output_directory,dst=/output" \
  --entrypoint bash \
  "$dev_image" \
  -euo pipefail -c '
    test -f /production/50x.html
    test ! -e /independent/50x.html
    cd /production
    find . -type f ! -path ./50x.html -print0 | sort -z | xargs -0 sha256sum \
      > /output/production-files.sha256
    cd /independent
    find . -type f -print0 | sort -z | xargs -0 sha256sum \
      > /output/independent-files.sha256
    production_sum=$(sha256sum /output/production-files.sha256)
    independent_sum=$(sha256sum /output/independent-files.sha256)
    if [ "${production_sum%% *}" != "${independent_sum%% *}" ]; then
      printf "Production files (excluding 50x.html):\n" >&2
      cat /output/production-files.sha256 >&2
      printf "Independent pnpm build files:\n" >&2
      cat /output/independent-files.sha256 >&2
      exit 1
    fi
    printf "Matched %s independently built web files; production adds only 50x.html.\n" \
      "$(wc -l < /output/independent-files.sha256)"
  '

stage 'Creating the normalized static archive and checksum in Docker'
docker run --rm \
  --network none \
  --user "$host_uid:$host_gid" \
  --env "ARCHIVE_NAME=$archive_name" \
  --env "SOURCE_DATE_EPOCH=$source_date_epoch" \
  --mount "type=bind,src=$production_web,dst=/web,readonly" \
  --mount "type=bind,src=$output_directory,dst=/output" \
  --entrypoint bash \
  "$dev_image" \
  -euo pipefail -c '
    tar --sort=name \
      --format=gnu \
      --numeric-owner \
      --owner=0 --group=0 \
      --mode=u+rwX,go+rX,go-w \
      --mtime="@$SOURCE_DATE_EPOCH" \
      -C /web -cf - . | gzip -n -9 > "/output/$ARCHIVE_NAME"
    cd /output
    sha256sum "$ARCHIVE_NAME" > SHA256SUMS
    sha256sum -c SHA256SUMS
  '

stage 'Extracting the completed archive in Docker'
docker run --rm \
  --network none \
  --user "$host_uid:$host_gid" \
  --mount "type=bind,src=$output_directory,dst=/input,readonly" \
  --mount "type=bind,src=$archive_web,dst=/web" \
  --entrypoint tar \
  "$dev_image" \
  -xzf "/input/$archive_name" -C /web

stage 'Building the pinned Playwright image from the archived commit'
docker build \
  --target browser \
  --tag "$browser_image" \
  "$source_directory" 2>&1 | tee "$output_directory/browser-image-build.log"

stage 'Smoke-testing command, sandbox and warrior art from the extracted archive'
browser_container_id=$(docker create \
  --name "$browser_container" \
  --network none \
  --shm-size 1g \
  --mount "type=bind,src=$archive_web,dst=/workspace/dist,readonly" \
  --mount "type=bind,src=$script_directory/playwright.archive.config.ts,dst=/workspace/scripts/qualification/playwright.archive.config.ts,readonly" \
  "$browser_image" \
  pnpm exec playwright test \
    --config scripts/qualification/playwright.archive.config.ts \
    tests/browser/command.spec.ts \
    tests/browser/sandbox.spec.ts \
    tests/browser/warriorArt.spec.ts)
set +e
docker start --attach "$browser_container_id" 2>&1 | tee "$output_directory/archive-browser.log"
browser_pipeline_status=("${PIPESTATUS[@]}")
set -e
browser_state=$(docker inspect --format '{{.State.Status}} {{.State.ExitCode}}' "$browser_container_id")
browser_state_name=${browser_state%% *}
browser_exit_code=${browser_state##* }
browser_status=0
if [ "${browser_pipeline_status[1]}" -ne 0 ]; then
  browser_status=${browser_pipeline_status[1]}
elif [ "$browser_state_name" != exited ]; then
  printf 'Browser smoke container did not reach exited state: %s\n' "$browser_state" >&2
  browser_status=1
elif [ "$browser_exit_code" -ne 0 ]; then
  browser_status=$browser_exit_code
elif [ "${browser_pipeline_status[0]}" -ne 0 ]; then
  browser_status=${browser_pipeline_status[0]}
fi

artifact_status=0
docker cp \
  "$browser_container_id:/tmp/shieldwall-archive-playwright/." \
  "$browser_artifacts" || artifact_status=$?
if [ "$artifact_status" -eq 0 ]; then
  mkdir "$output_directory/playwright-artifacts"
  docker run --rm \
    --network none \
    --user "$host_uid:$host_gid" \
    --mount "type=bind,src=$browser_artifacts,dst=/artifacts,readonly" \
    --mount "type=bind,src=$output_directory,dst=/output" \
    --entrypoint sh \
    "$dev_image" \
    -ec 'cp -R /artifacts/. /output/playwright-artifacts/' || artifact_status=$?
fi
if [ "$browser_status" -ne 0 ]; then
  exit "$browser_status"
fi
if [ "$artifact_status" -ne 0 ]; then
  exit "$artifact_status"
fi

rm -- "$output_directory/INCOMPLETE"

stage 'Qualification package complete'
printf 'Commit:  %s\n' "$commit"
printf 'Archive: %s/%s\n' "$output_directory" "$archive_name"
printf 'SHA-256: '
sed 's/  .*$//' "$output_directory/SHA256SUMS"
