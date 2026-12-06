#!/usr/bin/env bash
set -euo pipefail

if [ -x "/opt/poys/.venv/bin/python" ]; then
  exec /opt/poys/.venv/bin/python /opt/poys/launcher.py "$@"
else
  exec python3 /opt/poys/launcher.py "$@"
fi
