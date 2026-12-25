#!/usr/bin/env python3
"""Temporarily switch the five inner nginx files. Run under the outer release lock.

Pass an existing empty --backup-dir, then repeat the same arguments with
--restore. Pass --wait-workers on both calls to confirm each worker handoff.
The directory lock covers only one command, never the rollout.
"""

import argparse
from dataclasses import dataclass, replace
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import tempfile
import time


PROC = Path("/proc")
WORKER_TIMEOUT = 10
ACL = "system.posix_acl_access"
FILES = (
    "sub2api-sites/api.ritel.si.conf",
    "sub2api-sites/api-dr.ritel.si.conf",
    "sub2api-sites/api-cf.ritel.si.conf",
    "sub2api-sites/dash.ritel.si.conf",
    "snippets/ritel-mcp-proxy.inc",
)

# Consume comments, quoted strings and escapes before looking for directives.
# Only the decimal port is replaced. URI suffixes and whitespace stay verbatim.
PASS = re.compile(rb"""(?mx)
    \#[^\n]* | "(?:\\.|[^"\\])*" | '(?:\\.|[^'\\])*' | \\.
  | (?P<prefix>(?:^|(?<=[;{}]))[ \t]*proxy_pass\s+http://127\.0\.0\.1:)
    (?P<port>[0-9]+)(?=[/?]|\s*;)
""")


class SwitchError(Exception):
    """Only fixed, non-sensitive messages may reach the command line."""


@dataclass(frozen=True)
class Config:
    data: bytes
    uid: int
    gid: int
    mode: int
    acl: bytes

    def switched(self, old, new, name):
        def change(match):
            if match["port"] == old:
                return match["prefix"] + new
            return match[0]

        data = PASS.sub(change, self.data)
        if data == self.data:
            raise SwitchError("missing source proxy_pass in " + name)
        return replace(self, data=data)


# Inspect arguments independently of PASS. Quoted URLs, comments between
# arguments and adjacent directives must not hide a route left on the old port.
TOKENS = re.compile(rb"""(?x)
    \#[^\n]* | "(?:\\.|[^"\\])*" | '(?:\\.|[^'\\])*' | [;{}]
    | (?:\\.|[^\s;{}"'\\])+
""")


def check_routes(data, old, name):
    source = b"http://127.0.0.1:" + old
    expect_url = False
    for match in TOKENS.finditer(data):
        token = match[0]
        if token.startswith(b"#"):
            continue
        if token.startswith((b'"', b"'")):
            token = token[1:-1]
        if expect_url and (token == source or token.startswith((source + b"/", source + b"?"))):
            raise SwitchError("source proxy_pass remains in " + name)
        expect_url = token == b"proxy_pass"


def read_config(path):
    if path.parent.is_symlink() or not stat.S_ISREG(path.lstat().st_mode):
        raise SwitchError("unsafe config path")
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as stream:
        fd = stream.fileno()
        info = os.fstat(fd)
        acl = os.getxattr(fd, ACL) if ACL in os.listxattr(fd) else b""
        return Config(stream.read(), info.st_uid, info.st_gid, stat.S_IMODE(info.st_mode), acl)


def snapshot(root):
    return {name: read_config(root / name) for name in FILES}


def sync_dir(path):
    fd = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def install(path, config, expected=None):
    fd, temp = tempfile.mkstemp(prefix=".nginx-switch-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(config.data)
            stream.flush()
            os.fchown(fd, config.uid, config.gid)
            # A new file can inherit a different access ACL from its directory.
            if config.acl:
                os.setxattr(fd, ACL, config.acl)
            elif ACL in os.listxattr(fd):
                os.removexattr(fd, ACL)
            os.fchmod(fd, config.mode)
            os.fsync(fd)
        if expected is not None and read_config(path) != expected:
            raise SwitchError("concurrent config change")
        os.replace(temp, path)
        sync_dir(path.parent)
    finally:
        Path(temp).unlink(missing_ok=True)


def manifest(args, original, switched):
    return {
        "version": 1, "root": str(args.root), "unit": args.unit,
        "from_port": args.from_port, "to_port": args.to_port,
        "files": {
            name: {
                "original": hashlib.sha256(config.data).hexdigest(),
                "switched": hashlib.sha256(switched[name].data).hexdigest(),
                "uid": config.uid, "gid": config.gid, "mode": config.mode,
                "acl": config.acl.hex(),
            }
            for name, config in original.items()
        },
    }


def prepare(args, current):
    backup = args.backup_dir
    index = backup / "manifest.json"
    if not args.restore and any(backup.iterdir()):
        raise SwitchError("backup directory must be empty")
    original = snapshot(backup) if args.restore else current
    old, new = str(args.from_port).encode(), str(args.to_port).encode()
    switched = {name: config.switched(old, new, name) for name, config in original.items()}
    expected = manifest(args, original, switched)

    if args.restore:
        if json.loads(read_config(index).data) != expected:
            raise SwitchError("backup or arguments differ")
        # An interrupted operation may have left a mix of the two known versions.
        for name in FILES:
            if current[name] not in (original[name], switched[name]):
                raise SwitchError("config drift in " + name)
        return original

    for name, config in switched.items():
        check_routes(config.data, old, name)

    for directory in sorted({(backup / name).parent for name in FILES}):
        directory.mkdir(mode=0o700)
    for name, config in original.items():
        install(backup / name, config)
    with index.open("x") as stream:
        json.dump(expected, stream, indent=2)
        stream.flush()
        os.fsync(stream.fileno())
    sync_dir(backup)
    if snapshot(backup) != original or json.loads(index.read_bytes()) != expected:
        raise SwitchError("backup verification failed")
    return switched


def command(argv, label, *, capture=False):
    try:
        result = subprocess.run(
            argv, check=True, timeout=15, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE if capture else subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        return result.stdout
    except (OSError, subprocess.SubprocessError):
        raise SwitchError(label + " failed") from None


def process_info(pid):
    # Fields 4 (parent) and 22 (start ticks) follow a parenthesized comm
    # which may itself contain spaces or parentheses.
    fields = (PROC / pid / "stat").read_bytes().rsplit(b") ", 1)[-1].split()
    if len(fields) < 20 or not fields[19].isdigit():
        raise SwitchError("invalid process identity")
    return fields[1].decode("ascii"), fields[19]


def main_process(unit):
    value = command(
        ["systemctl", "show", unit, "--property=MainPID", "--value"],
        "MainPID query", capture=True,
    ).strip()
    if not value.isdigit() or int(value) <= 1:
        raise SwitchError("invalid nginx MainPID")
    pid = value.decode("ascii")
    return pid, process_info(pid)[1]


def active_workers(master):
    pid, started = master
    children = (PROC / pid / "task" / pid / "children").read_text().split()
    active = set()
    for child in children:
        try:
            parent, birth = process_info(child)
            if parent != pid:
                continue
            title = (PROC / child / "cmdline").read_bytes().split(b"\0", 1)[0].strip()
        except (FileNotFoundError, ProcessLookupError):
            continue  # An exiting child can disappear between procfs reads.
        # Gracefully draining workers may retain streams long after handoff.
        if title == b"nginx: worker process":
            active.add((child, birth))
    if process_info(pid)[1] != started:
        raise SwitchError("nginx master changed")
    return active


def worker_generation(unit):
    master = main_process(unit)
    return master, active_workers(master)


def reload_unit(unit, generation, *, recovery=False):
    argv = ["systemctl", "reload", unit]
    if generation is None:
        command(argv, "reload")
        return

    master, old = generation
    required = len(old)
    if recovery:
        # Both generations may be accepting after a timeout. Exclude both,
        # but require only the original worker count for the rollback.
        try:
            master, old = worker_generation(unit)
        except (OSError, SwitchError):
            command(argv, "rollback reload")
            raise

    command(argv, "reload")
    deadline = time.monotonic() + WORKER_TIMEOUT
    previous = None
    while time.monotonic() < deadline:
        active = active_workers(master)
        if active == previous and active.isdisjoint(old) and len(active) >= required:
            if main_process(unit) != master:
                raise SwitchError("nginx MainPID changed")
            return
        previous = active
        time.sleep(0.1)
    raise SwitchError("nginx worker handoff timed out")


def verify(root, expected):
    if snapshot(root) != expected:
        raise SwitchError("config changed during operation")


def rollback(root, before, target):
    # Restore every file we can still identify, even if one file has drifted.
    for name in FILES:
        try:
            path = root / name
            if before[name] != target[name] and read_config(path) == target[name]:
                install(path, before[name], target[name])
        except (OSError, SwitchError):
            continue
    verify(root, before)


def execute(args):
    root = args.root
    before = snapshot(root)
    target = prepare(args, before)
    pending = args.backup_dir / "needs-restore"
    if args.restore and before == target and not pending.exists():
        return "already restored"

    check = ["nginx", "-p", str(root) + "/", "-c", str(root / "nginx.stage.conf"), "-t"]
    # Keep this marker until the original config has also been reloaded. A
    # retry after interruption must not infer the running state from disk.
    if not args.restore or not pending.exists():
        pending.touch(exist_ok=False)
        sync_dir(args.backup_dir)
    reload_attempted = False
    try:
        for name in FILES:
            if before[name] != target[name]:
                install(root / name, target[name], before[name])
        verify(root, target)
        command(check, "nginx check")
        verify(root, target)
        generation = worker_generation(args.unit) if args.wait_workers else None
        if generation is not None and not generation[1]:
            raise SwitchError("no active nginx workers before reload")
        reload_attempted = True
        reload_unit(args.unit, generation)
        verify(root, target)
    except (Exception, KeyboardInterrupt) as error:
        reason = str(error) if isinstance(error, SwitchError) else "operation failed"
        try:
            rollback(root, before, target)
            if reload_attempted:
                command(check, "rollback check")
                verify(root, before)
                reload_unit(args.unit, generation, recovery=True)
                verify(root, before)
            if not args.restore and not args.wait_workers:
                pending.unlink()
                sync_dir(args.backup_dir)
        except (Exception, KeyboardInterrupt):
            raise SwitchError(reason + ", rollback unconfirmed") from None
        raise SwitchError(reason + ", rolled back") from None

    if args.restore:
        pending.unlink(missing_ok=True)
        sync_dir(args.backup_dir)
        return "restored"
    return "switched"


def interrupted(_signal, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--root", type=Path, default=Path("/srv/tokyo-api-1224/edge"))
    parser.add_argument("--unit", default="ritel-tokyo-api-inner.service")
    parser.add_argument("--from-port", type=int, default=8081)
    parser.add_argument("--to-port", type=int, default=18083)
    parser.add_argument("--backup-dir", type=Path, required=True)
    parser.add_argument("--restore", action="store_true")
    parser.add_argument(
        "--wait-workers", action="store_true",
        help="confirm new nginx workers after each reload (10s per handoff)",
    )
    args = parser.parse_args()
    if not (1 <= args.from_port <= 65535 and 1 <= args.to_port <= 65535
            and args.from_port != args.to_port):
        parser.error("expected two distinct valid ports")
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.@:-]*\.service", args.unit):
        parser.error("expected a single service unit")

    os.umask(0o077)
    signal.signal(signal.SIGTERM, interrupted)
    args.root = args.root.resolve(strict=True)
    args.backup_dir = args.backup_dir.resolve(strict=True)
    lock = os.open(args.root, os.O_DIRECTORY)
    try:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SwitchError("another switch is running") from None
        print("nginx_switch:", execute(args))
    finally:
        os.close(lock)


if __name__ == "__main__":
    try:
        main()
    except SwitchError as error:
        sys.exit("nginx_switch: " + str(error))
    except (Exception, KeyboardInterrupt):
        sys.exit("nginx_switch: invalid input or I/O failure")
