#!/usr/bin/env bash
# Prints the "## Release notes" section of a PR body read from stdin:
# everything up to the next "## " heading, with HTML comments and
# surrounding blank lines removed. Prints nothing if there is no such section.
set -euo pipefail

tr -d '\r' |
  perl -0777 -pe 's/<!--.*?-->//gs' |
  awk '
    /^##[ \t]+[Rr]elease [Nn]otes[ \t]*$/ { inside = 1; next }
    inside && /^##[ \t]/ { exit }
    inside { print }
  ' |
  # Trim leading and trailing blank lines.
  awk 'NF { started = 1 } started { lines[++n] = $0 } END { while (n > 0 && lines[n] ~ /^[ \t]*$/) n--; for (i = 1; i <= n; i++) print lines[i] }'
