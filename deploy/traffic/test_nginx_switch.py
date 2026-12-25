"""Exercise the nginx switch CLI with temporary files and a fake-only PATH."""

import fcntl
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

if __package__:
    from . import nginx_switch
else:
    import nginx_switch


SCRIPT = Path(__file__).with_name("nginx_switch.py")
FILES = [
    f"sub2api-sites/{name}.ritel.si.conf" for name in ("api", "api-dr", "api-cf", "dash")
] + ["snippets/ritel-mcp-proxy.inc"]
UNIT = "ritel-tokyo-api-inner.service"
UNCHANGED = (
    b"# proxy_pass http://127.0.0.1:8081;\r\n"
    b"set $x 'text; proxy_pass http://127.0.0.1:8081/ignored;';\n"
    b"proxy_pass http://127.0.0.1:80810/;\n"
    b"proxy_pass https://127.0.0.1:8081/;\n"
    b"proxy_pass http://127.0.0.10:8081/;\n"
    b"proxy_pass http://127.0.0.1:8081$port;\n"
)
ACTIVE = (
    b"  proxy_pass http://127.0.0.1:8081; # secret-value\r\n"
    b"location /mcp { proxy_pass\thttp://127.0.0.1:8081/mcp/$arg_path?q=8081; }\n"
)
FAKE = """#!/bin/sh
echo secret-value
echo secret-value >&2
name=${0##*/}
echo "$name $*" >> "$BASE/calls"
if [ "$FAIL" = "$name" ]; then exit 1; fi
if [ "$FAIL" = "reload-once" ] && [ "$name" = systemctl ] && [ ! -e "$BASE/failed" ]; then
    : > "$BASE/failed"
    exit 1
fi
if [ "$FAIL" = edit ] && [ "$name" = nginx ]; then
    echo external >> "$BASE/edge/snippets/ritel-mcp-proxy.inc"
fi
"""


class SwitchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.root = self.base / "edge"
        self.backup = self.base / "backup"
        self.backup.mkdir()
        self.log = self.base / "calls"
        self.log.touch()
        for cmd in ("nginx", "systemctl"):
            path = self.base / cmd
            path.write_text(FAKE)
            path.chmod(0o700)
        for i, name in enumerate(FILES):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(UNCHANGED + ACTIVE + f"# {i}".encode())
            path.chmod(0o640 if i % 2 else 0o600)
        self.stage = self.root / "nginx.stage.conf"
        self.stage.write_bytes(ACTIVE)
        self.original = self.snapshot(self.root)
        self.switched = {
            name: (UNCHANGED + ACTIVE.replace(b":8081", b":18083") + f"# {i}".encode(), meta)
            for i, (name, (_, meta)) in enumerate(self.original.items())
        }
        self.check = f"nginx -p {self.root}/ -c {self.stage} -t"
        self.reload = f"systemctl reload {UNIT}"

    def snapshot(self, root):
        result = {}
        for name in FILES:
            path = root / name
            info = path.stat()
            result[name] = path.read_bytes(), (info.st_uid, info.st_gid, stat.S_IMODE(info.st_mode))
        return result

    def invoke(self, *extra, fail="", ok=True):
        self.log.write_text("")
        command = [
            sys.executable, "-B", "-S", str(SCRIPT), "--root", str(self.root),
            "--backup-dir", str(self.backup), *extra,
        ]
        result = subprocess.run(
            command, env={"PATH": str(self.base), "BASE": str(self.base), "FAIL": fail},
            capture_output=True, text=True, timeout=30,
        )
        self.assertNotIn("secret-value", result.stdout + result.stderr)
        self.assertEqual(result.returncode, 0 if ok else 1, result.stderr)
        self.assertEqual(self.stage.read_bytes(), ACTIVE)
        return self.log.read_text().splitlines()

    def test_switch_and_idempotent_restore(self):
        args = ["--unit", UNIT, "--from-port", "8081", "--to-port", "18083"]
        self.assertEqual(self.invoke(*args), [self.check, self.reload])
        self.assertEqual(self.snapshot(self.root), self.switched)
        self.assertEqual(self.snapshot(self.backup), self.original)
        self.assertEqual(self.invoke(ok=False), [])
        self.assertEqual(self.invoke("--restore"), [self.check, self.reload])
        self.assertEqual(self.invoke("--restore"), [])
        self.assertEqual(self.snapshot(self.root), self.original)

    def test_all_five_files_required_before_changes(self):
        (self.root / FILES[-1]).write_bytes(UNCHANGED)
        before = self.snapshot(self.root)
        self.assertEqual(self.invoke(ok=False), [])
        self.assertEqual(self.snapshot(self.root), before)
        self.assertEqual(list(self.backup.iterdir()), [])

    def test_symlink_rejected_before_changes(self):
        path = self.root / FILES[-1]
        path.unlink()
        path.symlink_to(self.stage)
        self.assertEqual(self.invoke(ok=False), [])
        self.assertTrue(path.is_symlink())
        self.assertEqual(list(self.backup.iterdir()), [])

    def test_partial_install_failure_rolls_back(self):
        args = SimpleNamespace(
            root=self.root, backup_dir=self.backup, from_port=8081, to_port=18083,
            unit=UNIT, restore=False,
        )
        rename = os.replace

        def fail_on_last(src, dest):
            if dest == self.root / FILES[-1]:
                raise OSError("write failed")
            rename(src, dest)

        with mock.patch.object(nginx_switch, "command") as command:
            with mock.patch("os.replace", side_effect=fail_on_last):
                with self.assertRaisesRegex(nginx_switch.SwitchError, "rolled back"):
                    nginx_switch.execute(args)
            command.assert_not_called()
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertEqual(self.snapshot(self.backup), self.original)
        self.assertFalse(list(self.root.rglob(".nginx-switch-*")))

    def test_check_failure_rolls_back_without_reload(self):
        self.assertEqual(self.invoke(fail="nginx", ok=False), [self.check])
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertEqual(self.invoke("--restore"), [])

    def test_reload_failure_rechecks_and_reloads_previous_version(self):
        for args, expected in (([], self.original), (["--restore"], self.switched)):
            if args:
                self.backup = self.base / "second"
                self.backup.mkdir()
                self.invoke()
            self.assertEqual(self.invoke(*args, fail="reload-once", ok=False),
                             [self.check, self.reload] * 2)
            self.assertEqual(self.snapshot(self.root), expected)
            (self.base / "failed").unlink()

    def test_unconfirmed_rollback_retries_reload_even_when_disk_is_original(self):
        self.assertEqual(self.invoke(fail="systemctl", ok=False), [self.check, self.reload] * 2)
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertEqual(self.invoke("--restore"), [self.check, self.reload])
        self.assertEqual(self.invoke("--restore"), [])

    def test_restore_rejects_drift_before_overwriting_any_file(self):
        self.invoke()
        for args in (["--unit", "other.service"], ["--to-port", "18084"]):
            self.assertEqual(self.invoke("--restore", *args, ok=False), [])
        path = self.root / FILES[-1]
        for change in ("mode", "content"):
            if change == "mode":
                path.chmod(0o644)
            else:
                path.chmod(0o600)
                path.write_bytes(b"external")
            before = self.snapshot(self.root)
            self.assertEqual(self.invoke("--restore", ok=False), [])
            self.assertEqual(self.snapshot(self.root), before)

    def test_corrupt_backup_rejected(self):
        self.invoke()
        path = self.backup / FILES[0]
        path.write_bytes(path.read_bytes() + b"extra")
        self.assertEqual(self.invoke("--restore", ok=False), [])
        self.assertEqual(self.snapshot(self.root), self.switched)

    def test_restore_after_interrupted_write(self):
        self.invoke()
        path = self.root / FILES[0]
        path.write_bytes(self.original[FILES[0]][0])
        self.assertEqual(self.invoke("--restore"), [self.check, self.reload])
        self.assertEqual(self.snapshot(self.root), self.original)

    def test_edit_during_check_is_preserved_and_blocks_reload(self):
        self.assertEqual(self.invoke(fail="edit", ok=False), [self.check])
        current = self.snapshot(self.root)
        self.assertTrue(current[FILES[-1]][0].endswith(b"external\n"))
        for name in FILES[:-1]:
            self.assertEqual(current[name], self.original[name])

    def test_busy_directory_fails_immediately(self):
        fd = os.open(self.root, os.O_DIRECTORY)
        self.addCleanup(os.close, fd)
        fcntl.flock(fd, fcntl.LOCK_EX)
        self.assertEqual(self.invoke(ok=False), [])
        self.assertEqual(list(self.backup.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
