#!/usr/bin/env bash
# =============================================================================
# Wait for Heroku Release and Dynos to be Ready
# =============================================================================
#
# Polls Heroku release status until it succeeds, then waits for all dynos
# to be in "up" state.
#
# Usage:
#   ./wait_for_heroku_release.sh <app_name> [max_attempts]
#
# Arguments:
#   app_name      - Heroku app name (required)
#   max_attempts  - Maximum polling attempts (optional, default: 60)
#
# Environment:
#   HEROKU_API_KEY - Heroku API key (required, used by heroku CLI)
#
# Output (GITHUB_OUTPUT, if running in GitHub Actions):
#   release_version - Set once the new release is current (e.g. "v123")
#   dynos           - "ready", "crashed" or "timeout"
#
# Exit codes:
#   0 - Release succeeded (dynos may still be starting if dyno startup times out)
#   1 - Release failed, release completion timed out, or dyno crash detected
#
# =============================================================================

set -euo pipefail

APP_NAME="${1:-}"
MAX_ATTEMPTS="${2:-60}"
POLL_INTERVAL=5

if [ -z "$APP_NAME" ]; then
  echo "Error: Heroku app name is required"
  echo "Usage: $0 <app_name> [max_attempts]"
  exit 1
fi

set_output() {
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    echo "$1=$2" >> "$GITHUB_OUTPUT"
  fi
}

# Release Completion: Wait for Heroku release to complete
echo "Release Completion: Waiting for Heroku release to complete on ${APP_NAME}..."
echo "Max attempts: ${MAX_ATTEMPTS}, Poll interval: ${POLL_INTERVAL}s"

for ((i = 1; i <= MAX_ATTEMPTS; i++)); do
  json=$(heroku releases --json -a "$APP_NAME")
  status=$(echo "$json" | jq -r '.[0].status')
  current=$(echo "$json" | jq -r '.[0].current')
  target_release=$(echo "$json" | jq -r '.[0].version')

  if [ "$status" == "pending" ]; then
    echo "Waiting for release v${target_release} to finish (attempt $i/$MAX_ATTEMPTS)..."
    sleep "$POLL_INTERVAL"
    continue
  fi

  if [ "$status" == "succeeded" ] && [ "$current" == "true" ]; then
    echo "::notice::✅ Release v${target_release} completed successfully and is now current."
    set_output release_version "v${target_release}"
    break
  fi

  echo "::error::❌ Heroku release failed with status: $status"
  exit 1
done

if [ "$status" == "pending" ]; then
  echo "::error::❌ Timed out waiting for Heroku release to complete after $MAX_ATTEMPTS attempts"
  exit 1
fi

# Dyno Startup: Wait for all dynos to be up and web dynos on target release (handles preboot)
echo ""
echo "Dyno Startup: Waiting for all dynos to be ready (web dynos on release v${target_release})..."

for ((i = 1; i <= MAX_ATTEMPTS; i++)); do
  ps_json=$(heroku ps --json -a "$APP_NAME")
  
  dyno_count=$(echo "$ps_json" | jq 'length')
  
  if [ "$dyno_count" -eq 0 ]; then
    echo "No dynos found, waiting... (attempt $i/$MAX_ATTEMPTS)"
    sleep "$POLL_INTERVAL"
    continue
  fi
  
  # Check for crashed dynos - fail early if any dyno has crashed
  crashed_dynos=$(echo "$ps_json" | jq '[.[] | select(.state == "crashed")]')
  crashed_count=$(echo "$crashed_dynos" | jq 'length')
  
  if [ "$crashed_count" -gt 0 ]; then
    crashed_names=$(echo "$crashed_dynos" | jq -r '.[] | "\(.type).\(.name // .number)"' | tr '\n' ',' | sed 's/,$//')
    echo "::error::❌ Dyno crash detected! $crashed_count dyno(s) crashed: $crashed_names"
    set_output dynos crashed
    
    # Add error summary if available
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      {
        echo "## ❌ Deployment Failed"
        echo ""
        echo "**Release Completion:** ✅ Succeeded"
        echo "**Dyno Startup:** ❌ Failed - $crashed_count dyno(s) crashed"
        echo ""
        echo "The following dynos crashed:"
        echo "$crashed_dynos" | jq -r '.[] | "- `\(.type).\(.name // .number)` (state: \(.state))"'
        echo ""
        echo "Check logs for details:"
        echo "\`\`\`bash"
        echo "heroku logs --tail -a ${APP_NAME}"
        echo "heroku ps -a ${APP_NAME}"
        echo "\`\`\`"
      } >> "$GITHUB_STEP_SUMMARY"
    fi
    
    exit 1
  fi
  
  # Check if all dynos are up (any type)
  up_count=$(echo "$ps_json" | jq '[.[] | select(.state == "up")] | length')
  all_up=$( [ "$up_count" -eq "$dyno_count" ] && echo "true" || echo "false" )
  
  # Check web dynos for preboot completion (only web dynos go through preboot)
  web_dyno_count=$(echo "$ps_json" | jq '[.[] | select(.type == "web")] | length')
  web_on_target=$(echo "$ps_json" | jq --arg v "$target_release" '[.[] | select(.type == "web" and .release.version == ($v | tonumber))] | length')
  old_web_count=$(echo "$ps_json" | jq --arg v "$target_release" '[.[] | select(.type == "web" and .release.version != ($v | tonumber))] | length')
  
  # Success: all dynos up AND all web dynos on target release (preboot complete)
  if [ "$all_up" == "true" ] && [ "$old_web_count" -eq 0 ]; then
    echo "::notice::✅ All $up_count dynos are up! Web dynos on release v${target_release}. Traffic is now routed to new dynos."
    set_output dynos ready
    
    # Add success summary if available
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      {
        echo "## ✅ Deployment Successful"
        echo ""
        echo "**Release Completion:** ✅ Succeeded"
        echo "**Dyno Startup:** ✅ All $up_count dynos are up"
        echo ""
        echo "All dynos are running on release v${target_release} and traffic is routed to the new deployment."
      } >> "$GITHUB_STEP_SUMMARY"
    fi
    
    exit 0
  fi
  
  # Show current state and continue waiting
  echo "Waiting for dynos to be ready (attempt $i/$MAX_ATTEMPTS):"
  echo "  - Dynos up: $up_count / $dyno_count"
  if [ "$web_dyno_count" -gt 0 ]; then
    echo "  - Web dynos on v${target_release}: $web_on_target / $web_dyno_count"
    if [ "$old_web_count" -gt 0 ]; then
      echo "  - Old web dynos still serving: $old_web_count (preboot in progress)"
    fi
  fi
  sleep "$POLL_INTERVAL"
done

# GitHub Actions annotations for visibility
WARNING_MSG="⚠️ Timed out waiting for dynos to start after $MAX_ATTEMPTS attempts. Heroku release completed successfully, but dynos may still be initializing. The deployment will continue, but please verify dyno status manually."
echo "::warning::${WARNING_MSG}"
set_output dynos timeout

# Also add to GitHub Actions summary if available
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "## ⚠️ Deployment Warning"
    echo ""
    echo "**Release Completion:** ✅ Succeeded"
    echo "**Dyno Startup:** ⚠️ Timed out after ${MAX_ATTEMPTS} attempts"
    echo ""
    echo "The Heroku release completed successfully, but the script timed out while waiting for dynos to be ready."
    echo "Dynos may still be starting up. Please verify dyno status manually:"
    echo ""
    echo "\`\`\`bash"
    echo "heroku ps -a ${APP_NAME}"
    echo "\`\`\`"
  } >> "$GITHUB_STEP_SUMMARY"
fi
exit 0
