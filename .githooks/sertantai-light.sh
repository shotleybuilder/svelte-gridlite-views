#!/usr/bin/env bash
# sertantai-light.sh - the light checks every sertantai repo runs in its git
# hooks: no .env files, no secrets, no tenant (customer) names.
#
# Master copy: sertantai-hub/devkit/githooks/sertantai-light.sh. Other repos keep
# an identical copy at .githooks/sertantai-light.sh; the hub's devkit/drift.sh
# reports any copy that differs. Change the master, never a copy.
#
# Two ways to use it:
#   sourced  (the hub's .githooks/lib.sh): defines the check functions only.
#   executed (every other repo), one line per hook:
#     pre-commit:  "$ROOT/.githooks/sertantai-light.sh" pre-commit || EXIT_CODE=1
#     pre-push:    REFS=$(cat)   # once, at the top: git's ref lines on stdin
#                  "$ROOT/.githooks/sertantai-light.sh" pre-push <<< "$REFS" || EXIT_CODE=1
#     commit-msg:  "$ROOT/.githooks/sertantai-light.sh" commit-msg "$1" || exit 1
#   It exits 0 when clean and 1 on any failure.
#   The docs-only rule (which changes need only these light checks):
#     sourced:  sertantai_is_doc <path>   (0 = a doc)
#     executed: "$ROOT/.githooks/sertantai-light.sh" docs-only "${FILES[@]}"
#               exits 0 when every file is a doc (skip the long checks), 1 otherwise.
#   Docs are root *.md files, docs/**, .claude/{sessions,plans,versions,reviews}/** and
#   .claude/session-profile.md (read by the session commands and agents, never by CI):
#   exactly CI's paths-ignore, CI_DOCS_ONLY_GLOBS in devkit/deploy/lib.sh (the two must
#   agree; devkit/test/run.sh checks it). A nested .md (a help page, a skill) is code.
#   Classify with deletions included (no --diff-filter), or a deleted code file is missed.
#
# Tenant names never go in a repo: they are read from
# ~/.config/sertantai/tenant-names (override: SERTANTAI_TENANT_NAMES), one per
# line, matched case-insensitively as whole words, '#' comments allowed.
#
# Optional per-repo settings, .githooks/sertantai-light.conf (sourced):
#   ENV_ALLOW=(.env.development)   # extra committed env-file basenames to allow
#   TENANT_ALLOW=(<entry>)         # names-file entries this repo may contain (Jason's
#                                  # decision per repo; e.g. a code name). Whole entries,
#                                  # case-insensitive, removed before the match, so every
#                                  # other name is still refused. drift.sh shows them.
#
# Feed checks with `< <(...)`, never `cmd | check_*`: a pipe runs the check in a
# subshell and its FAILED=1 is lost.

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; NC='\033[0m'
FAILED=${FAILED:-0}
ok()   { echo -e "${GREEN}✓${NC} $1"; }
info() { echo -e "${BLUE}·${NC} $1"; }
warn() { echo -e "${YELLOW}!${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; FAILED=1; }

TENANT_NAMES_FILE="${SERTANTAI_TENANT_NAMES:-$HOME/.config/sertantai/tenant-names}"
ENV_ALLOW=("${ENV_ALLOW[@]}")
TENANT_ALLOW=("${TENANT_ALLOW[@]}")

SECRET_PATTERNS='-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|(GHCR_TOKEN|SECRET_KEY_BASE|RESTIC_PASSWORD[A-Z_]*|POSTGRES_PASSWORD|[A-Z_]*_API_KEY)=[^$[:space:]"'"'"'<{][^[:space:]]{11,}'

check_env_files() { # <files...>
  local f b a bad=0
  for f in "$@"; do
    b=$(basename "$f")
    for a in "${ENV_ALLOW[@]}"; do [ "$b" = "$a" ] && continue 2; done
    case "$b" in
      .env.example|.env.production|*.example) ;;
      .env|.env.*) fail "env file in the change: $f"; bad=1 ;;
    esac
  done
  [ $bad = 0 ] && ok "no .env files"
}

check_secrets() { # stdin: unified diff
  local hits
  hits=$(grep -E '^\+[^+]' | grep -nE -- "$SECRET_PATTERNS" | cut -c1-160)
  if [ -n "$hits" ]; then fail "possible secret in the change:"; echo "$hits"; else ok "no secrets"; fi
}

# The '+' lines of a unified diff (stdin) for the tenant-name scan, without
# generated lockfiles: their base64 hashes match short names by chance
# (two letters between `+` and `=` read as a whole word), and hold no prose.
tenant_scan_lines() {
  awk '/^\+\+\+ /{skip = ($2 ~ /(^|\/)(package-lock\.json|mix\.lock|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|uv\.lock)$/); next} !skip && /^\+[^+]/'
}

# The names to scan for: the file's entries, less this repo's TENANT_ALLOW
tenant_names() {
  local n a t
  while IFS= read -r n; do
    t=$(sed 's/^[[:space:]]*//; s/[[:space:]]*$//' <<< "$n")
    for a in "${TENANT_ALLOW[@]}"; do [ "${t,,}" = "${a,,}" ] && continue 2; done
    printf '%s\n' "$n"
  done < <(grep -vE '^\s*(#|$)' "$TENANT_NAMES_FILE")
}

check_tenant_names_text() { # <label>, stdin: text to scan
  local label=$1 names
  if [ ! -s "$TENANT_NAMES_FILE" ] || ! grep -qvE '^\s*(#|$)' "$TENANT_NAMES_FILE"; then
    cat >/dev/null; warn "tenant-name scan skipped: no names in $TENANT_NAMES_FILE"; return 0
  fi
  names=$(tenant_names)
  if [ -z "$names" ]; then
    cat >/dev/null; warn "tenant-name scan skipped: every name is in this repo's TENANT_ALLOW"; return 0
  fi
  local hits
  hits=$(grep -inwF -f <(printf '%s\n' "$names") | cut -c1-160)
  local allowed=""
  [ ${#TENANT_ALLOW[@]} -gt 0 ] && allowed=" (${#TENANT_ALLOW[@]} allowed in this repo)"
  if [ -n "$hits" ]; then fail "tenant name in $label (never name customers):"; echo "$hits"; else ok "no tenant names in $label$allowed"; fi
}

# -- Executed: one whole hook ------------------------------------------------------

light_pre_commit() {
  local files
  mapfile -t files < <(git diff --cached --name-only --diff-filter=ACMR)
  [ ${#files[@]} -eq 0 ] && return 0
  check_env_files "${files[@]}"
  check_secrets < <(git diff --cached -U0 --diff-filter=ACMR)
  check_tenant_names_text "the staged changes" < <(git diff --cached -U0 --diff-filter=ACMR | tenant_scan_lines)
}

# stdin: git's pre-push lines (<local ref> <local sha> <remote ref> <remote sha>)
light_pre_push() {
  local zero=0000000000000000000000000000000000000000 _lr lsha _rr rsha c
  local commits=() files=() diff msgs
  while read -r _lr lsha _rr rsha; do
    [ -z "$lsha" ] || [ "$lsha" = "$zero" ] && continue    # deleting a ref
    if [ "$rsha" = "$zero" ]; then                          # new branch: commits on no remote
      mapfile -t -O "${#commits[@]}" commits < <(git rev-list "$lsha" --not --remotes)
    else
      mapfile -t -O "${#commits[@]}" commits < <(git rev-list "$rsha..$lsha")
    fi
  done
  [ ${#commits[@]} -eq 0 ] && return 0
  diff=$(mktemp); msgs=$(mktemp)
  for c in "${commits[@]}"; do
    git show -U0 --format= --diff-filter=ACMR "$c" >> "$diff"
    git log -1 --format=%B "$c" >> "$msgs"
    mapfile -t -O "${#files[@]}" files < <(git show --name-only --format= --diff-filter=ACMR "$c")
  done
  mapfile -t files < <(printf '%s\n' "${files[@]}" | sed '/^$/d' | sort -u)
  info "light checks on ${#commits[@]} pushed commit(s)"
  [ ${#files[@]} -gt 0 ] && check_env_files "${files[@]}"
  check_secrets < "$diff"
  check_tenant_names_text "the pushed changes" < <(tenant_scan_lines < "$diff")
  check_tenant_names_text "the commit messages" < "$msgs"
  rm -f "$diff" "$msgs"
}

# The docs-only rule, shared by every repo: a change of only these runs only the light checks.
# It matches CI_DOCS_ONLY_GLOBS (devkit/deploy/lib.sh), CI's paths-ignore, path for path.
sertantai_is_doc() { # <path>
  case "$1" in
    .claude/sessions/*|.claude/plans/*|.claude/versions/*|.claude/reviews/*|.claude/session-profile.md|docs/*) return 0 ;;
    */*) return 1 ;;   # a nested .md (help page, skill, README) is code, as in CI
    *.md) return 0 ;;
    *) return 1 ;;
  esac
}

light_docs_only() { # <files...>: 0 when every file is a doc
  local f
  for f in "$@"; do sertantai_is_doc "$f" || return 1; done
  return 0
}

light_commit_msg() { # <message file>
  check_tenant_names_text "the commit message" < <(grep -vE '^#' "$1")
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  ROOT=$(git rev-parse --show-toplevel) || exit 1
  cd "$ROOT" || exit 1
  # shellcheck source=/dev/null
  [ -f "$ROOT/.githooks/sertantai-light.conf" ] && source "$ROOT/.githooks/sertantai-light.conf"
  case "${1:-}" in
    pre-commit) light_pre_commit ;;
    pre-push) light_pre_push ;;
    docs-only) shift; light_docs_only "$@"; exit $? ;;
    commit-msg) [ -n "${2:-}" ] || { echo "usage: sertantai-light.sh commit-msg <file>" >&2; exit 2; }; light_commit_msg "$2" ;;
    *) echo "usage: sertantai-light.sh pre-commit | pre-push (refs on stdin) | commit-msg <file> | docs-only <files...>" >&2; exit 2 ;;
  esac
  if [ "$FAILED" != 0 ]; then
    echo -e "${RED}sertantai light checks failed${NC}. Fix the above; --no-verify is never used. Tenant names: $TENANT_NAMES_FILE"
    exit 1
  fi
  exit 0
fi
