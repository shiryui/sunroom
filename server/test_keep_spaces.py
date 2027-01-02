import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("keep_spaces.py")
GARDEN = {"id": "garden", "name": "Garden"}


class KeepSpaces(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        (self.home / "userdata").mkdir()
        (self.home / "userdata/server-runtime.json").write_text('{"serverVersion": "1.2.3"}')
        self.calls = self.home / "calls"
        self.calls.touch()
        self.install_t3(exit_code=0)
        self.database = sqlite3.connect(self.home / "userdata/statev2.sqlite")
        self.addCleanup(self.database.close)
        self.database.execute(
            "CREATE TABLE orchestration_v2_projection_threads"
            " (thread_id TEXT, title TEXT, archived_at TEXT, deleted_at TEXT, payload_json TEXT)"
        )

    def install_t3(self, exit_code):
        program = self.home / "runtime/versions/1.2.3/t3"
        program.parent.mkdir(parents=True, exist_ok=True)
        program.write_text(f'#!/bin/sh\necho "$@" >> "{self.calls}"\necho refused >&2\nexit {exit_code}\n')
        program.chmod(0o755)

    def add(self, thread_id, settled="settled", group=GARDEN, archived=None, deleted=None):
        payload = json.dumps({"settledOverride": settled, "group": group})
        self.database.execute(
            "INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, ?, ?)",
            (thread_id, "Garden", archived, deleted, payload),
        )
        self.database.commit()

    def run_script(self):
        return subprocess.run(
            [sys.executable, SCRIPT],
            env={**os.environ, "T3CODE_HOME": str(self.home)},
            capture_output=True,
            text=True,
        )

    def test_reopens_a_settled_hidden_chat(self):
        self.add("sunroom-space-garden")
        self.assertEqual(self.run_script().returncode, 0)
        self.assertEqual(
            self.calls.read_text(),
            f"thread unsettle --base-dir {self.home} sunroom-space-garden\n",
        )

    def test_leaves_every_other_chat_alone(self):
        self.add("sunroom-space-open", settled=None)
        self.add("sunroom-space-archived", archived="2027-01-01")
        self.add("sunroom-space-deleted", deleted="2027-01-01")
        self.add("sunroom-space-ungrouped", group=None)
        self.add("ordinary-chat")
        self.assertEqual(self.run_script().returncode, 0)
        self.assertEqual(self.calls.read_text(), "")

    def test_fails_when_t3_refuses(self):
        self.install_t3(exit_code=1)
        self.add("sunroom-space-garden")
        result = self.run_script()
        self.assertEqual(result.returncode, 1)
        self.assertIn("refused", result.stderr)

    def test_fails_when_the_data_format_changed(self):
        self.database.execute("DROP TABLE orchestration_v2_projection_threads")
        self.database.commit()
        self.assertNotEqual(self.run_script().returncode, 0)


if __name__ == "__main__":
    unittest.main()
