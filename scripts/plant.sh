#!/bin/bash
# Plant one grain and push it. Two submissions can be approved at the same moment, so when the push is refused because
# main moved, this starts over from main as it then stands: the registry and the list are written again on top of it.
set -euo pipefail
git config user.name "seedbank-bot"
git config user.email "seedbank-bot@users.noreply.github.com"
BRANCH=${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}
for try in 1 2 3 4 5; do
  rm -f .ingest-slug .ingest-error .ingest-repeat
  node scripts/ingest.mjs
  git add grains.json img feed
  git commit -q -m "grain: $(cat .ingest-slug) (#${ISSUE_NUMBER:-0})"
  if git push -q origin "HEAD:$BRANCH"; then exit 0; fi
  echo "push refused, starting over from $BRANCH (try $try)"
  git fetch -q origin "$BRANCH"
  git reset -q --hard FETCH_HEAD
  sleep "$try"
done
echo "main kept moving: not pushed after 5 tries" > .ingest-error
exit 1
