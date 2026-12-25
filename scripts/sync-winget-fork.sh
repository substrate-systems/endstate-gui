#!/usr/bin/env bash
# Brings the master branch of the winget-pkgs fork up to date with microsoft/winget-pkgs.
#
# GitHub can refuse a sync that brings in changed workflow files. So the sync has a token
# of its own, which may update this fork, workflow files included. It is a secret of the
# winget-fork-sync environment, which only the jobs that sync the fork use.
#
# FORK_OWNER  account that holds the fork; check-winget-token.sh reports it
# GH_TOKEN    the WINGET_FORK_SYNC_TOKEN secret; without it, the script changes nothing
set -euo pipefail

if [ -z "${GH_TOKEN:-}" ]; then
    echo "The WINGET_FORK_SYNC_TOKEN secret is not set, so this run does not sync the winget-pkgs fork."
    exit 0
fi

fork="${FORK_OWNER:?FORK_OWNER is empty}/winget-pkgs"
if ! result=$(gh api --method POST "repos/$fork/merge-upstream" -f branch=master --jq '.message' 2>&1); then
    case "$result" in
        # GitHub also answers 403 when it limits the rate of requests.
        *"(HTTP 403)"*) advice="If this is not a rate limit, renew" ;;
        *"(HTTP 401)"* | *"(HTTP 404)"* | *"(HTTP 422)"*) advice="Renew" ;;
        *) advice="" ;;
    esac
    if [ -n "$advice" ]; then
        message="GitHub refused WINGET_FORK_SYNC_TOKEN for the sync of $fork. $advice that token on the $FORK_OWNER account and replace the secret in the winget-fork-sync environment. GitHub's answer:"
    else
        message="GitHub did not sync $fork with microsoft/winget-pkgs:"
    fi
    # %0A keeps an answer of several lines in one annotation.
    echo "::error::$message ${result//$'\n'/%0A}"
    exit 1
fi
echo "$fork: $result"
