#!/bin/sh
# Run by a repo admin with the GitHub CLI logged in (gh auth login). Requires admin on the repo.
# usage: sh scripts/apply_branch_protection.sh owner/repo [branch]
# Turns on: pull request required, 1 approval, payload-guard required, no force push, no deletion.
set -e
repo="$1"; branch="${2:-main}"
[ -n "$repo" ] || { echo "usage: $0 owner/repo [branch]"; exit 1; }
gh api -X PUT "repos/$repo/branches/$branch/protection" --input - <<JSON
{
  "required_status_checks": {"strict": true, "contexts": ["check"]},
  "enforce_admins": false,
  "required_pull_request_reviews": {"required_approving_review_count": 1, "dismiss_stale_reviews": true},
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
gh api -X PUT "repos/$repo/vulnerability-alerts" >/dev/null && echo "dependabot alerts on"
gh api -X PUT "repos/$repo/automated-security-fixes" >/dev/null && echo "dependabot security updates on"
echo "protection applied to $repo:$branch"
