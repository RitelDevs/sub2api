"""Exercise the nginx switch CLI with temporary files, mocked commands and synthetic procfs."""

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


class SwitchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.root = self.base / "edge"
        self.backup = self.base / "backup"
        self.backup.mkdir()
        self.calls = []
        self.marker = self.backup / "needs-restore"
        self.show = f"systemctl show {UNIT} --property=MainPID --value"
        self.pid = b"100\n"
        self.proc = self.base / "proc"
        self.on_reload = None
        self.elapsed = 0
        for patch in (
            mock.patch.object(nginx_switch.subprocess, "run", side_effect=self.run_command),
            mock.patch.object(nginx_switch, "PROC", self.proc),
            mock.patch.object(nginx_switch, "WORKER_TIMEOUT", 0.5),
            mock.patch.object(nginx_switch, "time", monotonic=lambda: self.elapsed,
                              sleep=self.tick),
            mock.patch.object(nginx_switch.signal, "signal"),
            mock.patch.object(nginx_switch.os, "umask"),
        ):
            patch.start()
            self.addCleanup(patch.stop)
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

    def tick(self, seconds):
        self.elapsed += seconds

    def run_command(self, argv, **kwargs):
        line = " ".join(argv)
        self.calls.append(line)
        if line == self.show:
            self.assertTrue(self.marker.exists())
            self.assertEqual(kwargs["stdout"], subprocess.PIPE)
            return subprocess.CompletedProcess(argv, 0, stdout=self.pid)
        self.assertEqual(kwargs["stdout"], subprocess.DEVNULL)
        self.assertEqual(kwargs["stderr"], subprocess.DEVNULL)
        if self.fail_command == argv[0] or (
            self.fail_command == "reload-once" and line == self.reload
            and self.calls.count(self.reload) == 1
        ):
            raise subprocess.CalledProcessError(1, argv, stderr=b"secret-value")
        if self.fail_command == "edit" and line == self.check:
            with (self.root / FILES[-1]).open("ab") as stream:
                stream.write(b"external\n")
        if line == self.reload and self.on_reload:
            self.on_reload()
        return subprocess.CompletedProcess(argv, 0)

    def invoke(self, *extra, fail="", ok=True):
        self.calls = []
        self.fail_command = fail
        argv = [str(SCRIPT), "--root", str(self.root), "--backup-dir", str(self.backup), *extra]
        with mock.patch.object(sys, "argv", argv), mock.patch("builtins.print") as output:
            if ok:
                nginx_switch.main()
            else:
                with self.assertRaises(nginx_switch.SwitchError) as caught:
                    nginx_switch.main()
                self.failure = str(caught.exception)
                self.assertNotIn("secret-value", self.failure)
            self.assertNotIn("secret-value", str(output.call_args_list))
        self.assertEqual(self.stage.read_bytes(), ACTIVE)
        return self.calls

    def workers(self, active, draining=()):
        def process(pid, parent, title):
            directory = self.proc / str(pid)
            directory.mkdir(parents=True, exist_ok=True)
            stat_line = f"{pid} (nginx process) S {parent} " + "0 " * 17 + str(pid * 10)
            (directory / "stat").write_text(stat_line)
            (directory / "cmdline").write_bytes(b"nginx: " + title + b"\0")

        process(100, 1, b"master process")
        process(200, 100, b"cache manager process")
        for pid in active:
            process(pid, 100, b"worker process")
        for pid in draining:
            process(pid, 100, b"worker process is shutting down")
        task = self.proc / "100/task/100"
        task.mkdir(parents=True, exist_ok=True)
        # 999 disappeared after the kernel enumerated the master's children.
        children = [200, 999, *active, *draining]
        (task / "children").write_text(" ".join(map(str, children)))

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
            unit=UNIT, restore=False, wait_workers=False,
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

    def test_six_unquoted_routes_including_two_on_one_line(self):
        for i, name in enumerate(FILES):
            route = b"location /a { proxy_pass http://127.0.0.1:8081; }"
            if i == 0:
                route += b" location /b { proxy_pass http://127.0.0.1:8081/b; }"
            (self.root / name).write_bytes(route)
        original = self.snapshot(self.root)
        self.assertEqual(self.invoke(), [self.check, self.reload])
        for name, (data, _) in original.items():
            self.assertEqual((self.root / name).read_bytes(), data.replace(b":8081", b":18083"))
        self.invoke("--restore")
        self.assertEqual(self.snapshot(self.root), original)

    def test_mixed_quoted_source_fails_before_backup(self):
        for url in (b'"http://127.0.0.1:8081/mcp"', b"'http://127.0.0.1:8081'"):
            with self.subTest(url=url):
                data = b"proxy_pass http://127.0.0.1:8081; proxy_pass " + url + b";"
                (self.root / FILES[-1]).write_bytes(data)
                before = self.snapshot(self.root)
                self.assertEqual(self.invoke(ok=False), [])
                self.assertIn("source proxy_pass remains", self.failure)
                self.assertEqual(self.snapshot(self.root), before)
                self.assertEqual(list(self.backup.iterdir()), [])

    def test_residual_unquoted_source_is_detected_independently(self):
        data = b"proxy_pass http://127.0.0.1:8081; proxy_pass http://127.0.0.1:8081/path;"
        (self.root / FILES[0]).write_bytes(data)
        pattern = nginx_switch.PASS
        with mock.patch.object(nginx_switch, "PASS") as broken:
            broken.sub.side_effect = lambda change, text: pattern.sub(
                change, text, count=1 if text == data else 0
            )
            self.assertEqual(self.invoke(ok=False), [])
        self.assertIn("source proxy_pass remains", self.failure)
        self.assertEqual((self.root / FILES[0]).read_bytes(), data)
        self.assertEqual(list(self.backup.iterdir()), [])

    def test_restore_waits_for_handoff_but_allows_draining_streams(self):
        self.workers([99])
        self.on_reload = lambda: self.workers([101], draining=[99])
        self.assertEqual(self.invoke("--wait-workers"), [self.check, self.show, self.reload, self.show])
        self.assertTrue(self.marker.exists())
        self.elapsed = 0
        self.on_reload = lambda: self.workers([101, 102])

        def drain(seconds):
            self.assertTrue(self.marker.exists())
            self.tick(seconds)
            if self.elapsed >= 0.2:
                self.workers([102], draining=[101])

        nginx_switch.time.sleep = drain
        calls = self.invoke("--wait-workers", "--restore")
        self.assertEqual(calls, [self.check, self.show, self.reload, self.show])
        self.assertGreaterEqual(self.elapsed, 0.3)
        self.assertFalse(self.marker.exists())
        self.assertEqual(self.invoke("--restore", "--wait-workers"), [])

    def test_restore_timeout_rolls_back_and_keeps_marker_for_retry(self):
        self.invoke()
        self.workers([101])

        def only_rollback_succeeds():
            if self.calls.count(self.reload) == 2:
                self.workers([102], draining=[101])

        self.on_reload = only_rollback_succeeds
        self.invoke("--restore", "--wait-workers", ok=False)
        self.assertIn("timed out, rolled back", self.failure)
        self.assertTrue(self.marker.exists())
        self.assertEqual(self.snapshot(self.root), self.switched)
        self.on_reload = lambda: self.workers([103])
        self.invoke("--restore", "--wait-workers")
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertFalse(self.marker.exists())

    def test_recovery_after_overlapping_generations_uses_initial_worker_count(self):
        self.workers([101])

        def overlap_until_rollback():
            if self.calls.count(self.reload) == 1:
                self.workers([101, 102])
            else:
                self.workers([103], draining=[101, 102])

        self.on_reload = overlap_until_rollback
        self.invoke("--wait-workers", ok=False)
        self.assertIn("timed out, rolled back", self.failure)
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertTrue(self.marker.exists())

    def test_unconfirmed_switch_and_recovery_require_another_reload(self):
        self.workers([101])
        self.invoke("--wait-workers", ok=False)
        self.assertIn("rollback unconfirmed", self.failure)
        self.assertEqual(self.calls.count(self.reload), 2)
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertTrue(self.marker.exists())
        self.on_reload = lambda: self.workers([103])
        self.invoke("--restore", "--wait-workers")
        self.assertIn(self.reload, self.calls)
        self.assertFalse(self.marker.exists())

    def test_bad_mainpid_or_missing_active_workers_blocks_reload(self):
        self.workers([], draining=[101])
        for pid in (b"0\n", b"100\n"):
            with self.subTest(pid=pid):
                self.backup = self.base / ("backup-" + pid.strip().decode())
                self.backup.mkdir()
                self.marker = self.backup / "needs-restore"
                self.pid = pid
                self.assertEqual(self.invoke("--wait-workers", ok=False), [self.check, self.show])
                self.assertEqual(self.snapshot(self.root), self.original)
                self.assertTrue(self.marker.exists())

    def test_replaced_master_is_not_a_confirmed_handoff(self):
        self.workers([101])

        def change_master():
            self.workers([102])
            self.pid = b"200\n"

        self.on_reload = change_master
        self.invoke("--wait-workers", ok=False)
        self.assertIn("MainPID changed", self.failure)
        self.assertEqual(self.calls.count(self.reload), 2)
        self.assertEqual(self.snapshot(self.root), self.original)
        self.assertTrue(self.marker.exists())

    def test_busy_directory_fails_immediately(self):
        fd = os.open(self.root, os.O_DIRECTORY)
        self.addCleanup(os.close, fd)
        fcntl.flock(fd, fcntl.LOCK_EX)
        self.assertEqual(self.invoke(ok=False), [])
        self.assertEqual(list(self.backup.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
