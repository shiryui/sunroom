#!/usr/bin/env python3
import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

HIDDEN_CHAT_PREFIX = "sunroom-space-"


def settled_hidden_chats(database):
    connection = sqlite3.connect(f"{Path(database).resolve().as_uri()}?mode=ro", uri=True, timeout=10)
    try:
        rows = connection.execute(
            "SELECT thread_id, title, payload_json FROM orchestration_v2_projection_threads"
            " WHERE substr(thread_id, 1, ?) = ? AND archived_at IS NULL AND deleted_at IS NULL"
            " ORDER BY thread_id",
            (len(HIDDEN_CHAT_PREFIX), HIDDEN_CHAT_PREFIX),
        ).fetchall()
    finally:
        connection.close()
    chats = ((thread_id, title, json.loads(payload)) for thread_id, title, payload in rows)
    return [
        (thread_id, title)
        for thread_id, title, chat in chats
        if chat["settledOverride"] == "settled" and chat.get("group")
    ]


def t3_program(home):
    runtime = json.loads((home / "userdata/server-runtime.json").read_text())
    return home / "runtime/versions" / runtime["serverVersion"] / "t3"


def main():
    home = Path(os.environ.get("T3CODE_HOME") or Path.home() / ".t3")
    failed = False
    for thread_id, title in settled_hidden_chats(home / "userdata/statev2.sqlite"):
        result = subprocess.run(
            [t3_program(home), "thread", "unsettle", "--base-dir", home, thread_id],
            capture_output=True,
            text=True,
            timeout=40,
        )
        if result.returncode == 0:
            print(f"Kept the space {title}")
        else:
            failed = True
            print(f"Could not keep the space {title}: {result.stderr.strip()}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
