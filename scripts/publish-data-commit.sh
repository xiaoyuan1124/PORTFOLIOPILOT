#!/usr/bin/env bash
# Publish a generated data commit without force-pushing or replacing newer data.
# The working tree must contain one committed generated-data change.
set -euo pipefail
for attempt in 1 2 3; do
  git fetch origin main
  if ! git merge-base --is-ancestor origin/main HEAD; then
    # Rebase only disjoint modifications. Never auto-resolve data conflicts.
    if ! git rebase origin/main; then
      git rebase --abort
      echo "::error::Concurrent changes conflict with generated caches. Re-run from latest main; no data overwritten."
      exit 1
    fi
  fi
  if git push origin HEAD:main; then exit 0; fi
  echo "::warning::Data publication attempt $attempt failed; refetching main."
  sleep "$((attempt * 2))"
done
echo "::error::Data publication failed after bounded retries."
exit 1
