#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
units="$HOME/.config/systemd/user"

install -D -m 755 "$here/keep_spaces.py" "$HOME/.local/share/sunroom/keep_spaces.py"
install -D -m 644 -t "$units" "$here/sunroom-keep-spaces.service" "$here/sunroom-keep-spaces.timer"
systemctl --user daemon-reload
systemctl --user enable --now sunroom-keep-spaces.timer
