#!/bin/sh
# Commit everything and push. A failed push is logged and never stops the work.
cd "$(dirname "$0")/.." || exit 1
git add -A
git commit -q -m "$1

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01WagLJnf2kbBvbmQ9TwbU1r" || exit 0
if timeout 60 git push -q origin main; then echo "pushed $(git log --oneline -1)"
else echo "- $(date -Iseconds) push failed for $(git rev-parse --short HEAD); will retry at the next commit" >> STUCK.md; echo "PUSH FAILED"; fi
