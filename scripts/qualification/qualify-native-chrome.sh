#!/usr/bin/env bash

set -euo pipefail

usage() {
  cat >&2 <<EOF
Usage: $0 <preview-base-url> <new-output-directory>

Use SHIELDWALL_QUALIFICATION_CASE=firelight-handoffs with a Vite dev server
to measure matched stable and alternating local firelight rankings.

Environment:
  SHIELDWALL_QUALIFICATION_CHROME_EXECUTABLE
      Host Chrome executable (default: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome)
  SHIELDWALL_QUALIFICATION_BROWSER_IMAGE
      Already-built driver image (default: shieldwall-browser:latest)
  SHIELDWALL_QUALIFICATION_PROFILE
      Optional maximum-rate capture: chrome-trace or page-cpu

The launcher also forwards SHIELDWALL_QUALIFICATION_CASE, _RENDERER,
_DISTANT_SHADOWS (full or simpler), _RENDER_DIAGNOSTICS,
_DEVICE_SCALE_FACTOR, _FULL_BATTLE_RUNS, _WORKER_MEMORY, and
_SOAK_FRAME_TIMING when they are set.
EOF
  exit 2
}

if [ "$#" -ne 2 ]; then
  usage
fi

preview_base_url=$1
output_parent_input=$(dirname -- "$2")
output_name=$(basename -- "$2")
chrome_executable=${SHIELDWALL_QUALIFICATION_CHROME_EXECUTABLE:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
browser_image=${SHIELDWALL_QUALIFICATION_BROWSER_IMAGE:-shieldwall-browser:latest}
profile_mode=${SHIELDWALL_QUALIFICATION_PROFILE:-}

if [ -z "$preview_base_url" ] || [ -z "$browser_image" ]; then
  usage
fi
case "$profile_mode" in
  ''|chrome-trace|page-cpu) ;;
  *)
    printf 'SHIELDWALL_QUALIFICATION_PROFILE accepts chrome-trace or page-cpu: %s\n' \
      "$profile_mode" >&2
    exit 2
    ;;
esac
if [ ! -x "$chrome_executable" ]; then
  printf 'Chrome executable is not executable: %s\n' "$chrome_executable" >&2
  exit 2
fi
if [ ! -d "$output_parent_input" ] || [ "$output_name" = '.' ] || [ "$output_name" = '..' ]; then
  printf 'Output parent must exist and output must name a new directory: %s\n' "$2" >&2
  exit 2
fi

output_parent=$(CDPATH='' cd -- "$output_parent_input" && pwd -P)
output_directory=$output_parent/$output_name
if [ -e "$output_directory" ]; then
  printf 'Refusing to replace existing output: %s\n' "$output_directory" >&2
  exit 2
fi
if [ -n "$profile_mode" ]; then
  case "$output_directory" in
    *,*)
      printf 'Docker bind paths cannot contain commas: %s\n' "$output_directory" >&2
      exit 2
      ;;
  esac
fi

temporary_parent=${TMPDIR:-/tmp}
case "$temporary_parent" in
  *,*)
    printf 'Docker bind paths cannot contain commas: %s\n' "$temporary_parent" >&2
    exit 2
    ;;
esac

mkdir "$output_directory"
printf '%s\n' \
  'Qualification is incomplete. Preserve this directory for diagnosis and retry with a new output directory.' \
  >"$output_directory/INCOMPLETE"

if ! driver_image_id=$(docker image inspect --format '{{.Id}}' "$browser_image" 2>"$output_directory/driver.log"); then
  printf 'Cannot resolve the local driver image; see %s/driver.log.\n' "$output_directory" >&2
  exit 1
fi
printf '%s\n' "$driver_image_id" >"$output_directory/driver-image.txt"

profile=$(mktemp -d "${temporary_parent%/}/shieldwall-native-chrome.XXXXXX")
chrome_pid=

cleanup() {
  local status=$?
  local attempt
  trap - EXIT
  if [ -n "$chrome_pid" ]; then
    kill "$chrome_pid" 2>/dev/null || true
    for ((attempt = 0; attempt < 10; attempt++)); do
      if ! kill -0 "$chrome_pid" 2>/dev/null; then break; fi
      sleep 1
    done
    if kill -0 "$chrome_pid" 2>/dev/null; then
      printf 'Chrome did not exit within 10 seconds; terminating Chrome and keeping the run marked incomplete.\n' >&2
      kill -KILL "$chrome_pid" 2>/dev/null || true
      if [ "$status" -eq 0 ]; then status=1; fi
      for ((attempt = 0; attempt < 5; attempt++)); do
        if ! kill -0 "$chrome_pid" 2>/dev/null; then break; fi
        sleep 1
      done
    fi
    if kill -0 "$chrome_pid" 2>/dev/null; then
      printf 'Chrome still holds its temporary profile at %s.\n' "$profile" >&2
      exit "$status"
    fi
    wait "$chrome_pid" 2>/dev/null || true
  fi
  case "$profile" in
    "${temporary_parent%/}"/shieldwall-native-chrome.*)
      if ! rm -rf -- "$profile" && [ "$status" -eq 0 ]; then status=1; fi
      ;;
    *)
      printf 'Refusing unsafe temporary profile cleanup: %s\n' "$profile" >&2
      if [ "$status" -eq 0 ]; then status=1; fi
      ;;
  esac
  if [ "$status" -eq 0 ]; then rm -- "$output_directory/INCOMPLETE"; fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

"$chrome_executable" \
  --user-data-dir="$profile" \
  --remote-debugging-port=0 \
  --no-first-run \
  --no-default-browser-check \
  --disable-background-networking \
  --disable-background-timer-throttling \
  --disable-backgrounding-occluded-windows \
  --disable-renderer-backgrounding \
  about:blank >"$output_directory/chrome.log" 2>&1 &
chrome_pid=$!

for ((attempt = 1; attempt <= 30; attempt++)); do
  if [ -s "$profile/DevToolsActivePort" ]; then
    break
  fi
  if ! kill -0 "$chrome_pid" 2>/dev/null; then
    printf 'Chrome exited before publishing DevToolsActivePort; see %s/chrome.log.\n' \
      "$output_directory" >&2
    exit 1
  fi
  sleep 1
done
if [ ! -s "$profile/DevToolsActivePort" ]; then
  printf 'Timed out after 30 seconds waiting for Chrome DevTools; see %s/chrome.log.\n' \
    "$output_directory" >&2
  exit 1
fi

# macOS Bash treats an empty array expansion as unbound with set -u.
driver_arguments=(
  --env SHIELDWALL_QUALIFICATION_CASE
  --env SHIELDWALL_QUALIFICATION_RENDERER
  --env SHIELDWALL_QUALIFICATION_DISTANT_SHADOWS
  --env SHIELDWALL_QUALIFICATION_RENDER_DIAGNOSTICS
  --env SHIELDWALL_QUALIFICATION_DEVICE_SCALE_FACTOR
  --env SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS
  --env SHIELDWALL_QUALIFICATION_WORKER_MEMORY
  --env SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING
)
if [ -n "$profile_mode" ]; then
  driver_arguments+=(
    --mount "type=bind,source=$output_directory,target=/run/shieldwall-profile"
    --env "SHIELDWALL_QUALIFICATION_PROFILE=$profile_mode"
  )
fi

driver_script=scripts/qualification/browser.ts
if [ "${SHIELDWALL_QUALIFICATION_CASE:-}" = 'firelight-handoffs' ]; then
  driver_script=scripts/qualification/firelightHandoffs.ts
fi

set +e
docker run --pull=never --rm --init --shm-size 1g \
  --mount "type=bind,source=$profile/DevToolsActivePort,target=/run/shieldwall-cdp,readonly" \
  --env SHIELDWALL_QUALIFICATION_CDP_PORT_FILE=/run/shieldwall-cdp \
  --env "SHIELDWALL_QUALIFICATION_BASE_URL=$preview_base_url" \
  "${driver_arguments[@]}" \
  "$driver_image_id" pnpm exec tsx "$driver_script" \
  >"$output_directory/report.json" 2>"$output_directory/driver.log"
driver_status=$?
set -e

if [ "$driver_status" -ne 0 ]; then
  printf 'Qualification driver exited with status %s; see %s/driver.log.\n' \
    "$driver_status" "$output_directory" >&2
  exit "$driver_status"
fi
if [ ! -s "$output_directory/report.json" ]; then
  printf 'Qualification driver did not write a report; see %s/driver.log.\n' "$output_directory" >&2
  exit 1
fi
