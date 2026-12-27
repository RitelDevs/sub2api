#!/usr/bin/env python3
"""Tokyo Sub2API release: keep one task owner and drain requests in both directions."""
import argparse
import copy
import datetime
import fcntl
import http.client
import ipaddress
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path("/srv/tokyo-api-1224")
EDGE = ROOT / "edge"
COMPOSE = ROOT / "runtime/compose.json"
ARCHIVE = Path("/etc/vm-la-diagnostic-archive/config.json")
INNER = "ritel-tokyo-api-inner.service"
BLUE = "sub2api"
GREEN = "sub2api-serving"
MAIN_PORT = 8081
TEMP_PORT = 18083
SHUTDOWN = 2100
STOP_MARGIN = 90
LABELS = ("org.opencontainers.image.revision", "org.opencontainers.image.version", "io.ritel.binary.sha256")
DRAIN_BUDGET = 3600


def log(*args):
    print(datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), *args, flush=True)


def check(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def output(*args, data=None, timeout=30):
    result = subprocess.run(args, input=data, capture_output=True, timeout=timeout)
    if result.returncode:
        # Compose and application logs may include private deployment settings.
        raise RuntimeError(f"{Path(args[0]).name} {args[1]} exited {result.returncode}")
    return result.stdout.decode().strip()


def inspect(name):
    return json.loads(output("docker", "inspect", name))[0]


def verify_image(digest):
    check(re.fullmatch(r"sha256:[a-f0-9]{64}", digest), "image ID required")
    metadata = inspect(digest)
    check(metadata["Id"] == digest, "image ID mismatch")
    labels = metadata["Config"]["Labels"]
    check(re.fullmatch(r"[a-f0-9]{40}", labels[LABELS[0]]), "revision missing")
    actual = output("docker", "run", "--rm", "--network", "none", "--read-only",
                    "--entrypoint", "/usr/bin/sha256sum", digest, "/app/sub2api").split()[0]
    check(actual == labels[LABELS[2]], "binary hash mismatch")
    log("verified", labels[LABELS[1]], labels[LABELS[0]][:12], actual[:12])
    return {key: labels[key] for key in LABELS}


def encode(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode()


def replace(path, previous, updated):
    check(path.is_file() and not path.is_symlink(), "unexpected config path")
    check(path.stat().st_mode & 0o777 == 0o600, "unexpected config permissions")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(updated)
        temp.flush()
        os.fsync(temp.fileno())
        os.fchown(temp.fileno(), path.stat().st_uid, path.stat().st_gid)
    try:
        check(path.read_bytes() == previous, "configuration changed concurrently")
        os.replace(temp.name, path)
        check(path.read_bytes() == updated, "readback mismatch")
    finally:
        Path(temp.name).unlink(missing_ok=True)


def snapshot(path, backup):
    content = path.read_bytes()
    with backup.open("xb") as file:
        file.write(content)
        file.flush()
        os.fsync(file.fileno())
    check(backup.read_bytes() == content, "backup mismatch")
    return content


def request(port, path):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        connection.request("GET", path, headers={"Connection": "close"})
        response = connection.getresponse()
        response.read()
        return response.status, response.headers
    finally:
        connection.close()


def health(port):
    status, headers = request(port, "/health")
    check(status == 200 and headers["X-Sub2api-Maintenance"] == "false", f"unhealthy :{port}")
    identity = headers["X-Sub2api-Instance"]
    check(identity and headers["X-Sub2api-Traffic-Control"] == "1", "missing lifecycle headers")
    return identity, int(headers["X-Sub2api-Active-Requests"])


def ready(name, port, digest):
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        container = inspect(name)
        check(container["Image"] == digest and container["RestartCount"] == 0, f"{name} changed or restarted")
        check(container["State"]["Running"], f"{name} not running")
        if container["State"]["Health"]["Status"] == "healthy":
            ident, active = health(port)
            if request(port, "/readyz")[0] == 200:
                check(request(port, "/v1/models")[0] == 401, "missing Key gate")
                check(request(port, "/api/v1/admin/users")[0] == 401, "missing admin gate")
                log("ready", name, ident[:10], "active", active)
                return ident
        time.sleep(2)
    raise RuntimeError(f"{name} readiness timeout")


def with_image(base, digest, labels):
    config = copy.deepcopy(base)
    service = config["services"][BLUE]
    service["image"] = digest
    service["labels"].update(labels)
    service["stop_grace_period"] = f"{SHUTDOWN + STOP_MARGIN}s"
    service["environment"].update({
        "DATABASE_MIGRATION_MODE": "validate",
        "SERVER_SHUTDOWN_TIMEOUT_SECONDS": str(SHUTDOWN),
        "SERVER_GRACEFUL_SHUTDOWN_TIMEOUT": str(SHUTDOWN),
        "SUB2API_NO_SUPERVISOR": "1",
    })
    return config


def replica(base, scratch, resume=False):
    service = copy.deepcopy(base["services"][BLUE])
    service["container_name"] = GREEN
    service["environment"].update({
        "RUNTIME_ROLE": "serving", "RUNTIME_SCHEDULER_SNAPSHOT_MODE": "reader",
        "DATABASE_MAX_OPEN_CONNS": "20", "DATABASE_MAX_IDLE_CONNS": "4",
        "API_KEY_AUTH_CACHE_L2_TTL_SECONDS": "0",
    })
    service["networks"] = {"runtime": {"gw_priority": 1}, "store": {}}
    service["ports"] = [{"host_ip": "127.0.0.1", "published": str(TEMP_PORT), "target": 8080}]
    # Preserve shared pages, plugins, pricing, attachments and credential-worker state.
    # Separate files owned by each process, including the pending usage spool.
    for folder in ("logs", "request-captures", "user-traffic-pending"):
        local = scratch / folder
        if resume:
            check(local.is_dir() and not local.is_symlink() and local.stat().st_uid == 1000,
                  "unexpected replica bind mount")
        else:
            local.mkdir(mode=0o700)
            os.chown(local, 1000, 1000)
        service["volumes"].append({"type": "bind", "target": f"/app/data/{folder}", "source": str(local)})
    return {"services": {GREEN: service}, "networks": base["networks"]}


def compose(project, config, *args, timeout=120):
    return output("docker", "compose", "-p", project, "-f", "-", *args, data=encode(config), timeout=timeout)


def check_migrations(service, digest, apply=False, pending=None):
    # Do not load the application entrypoint, Redis workers, or startup seeders.
    config = copy.deepcopy(service)
    job = config["services"][GREEN]
    job["image"] = digest
    # The previous release predates the serving role. Both migration CLIs
    # exit before application wiring and are compatible with the full role.
    job["environment"]["RUNTIME_ROLE"] = "full"
    flag = "-migrate-only" if apply else "-check-migrations"
    args = ("run", "--no-deps", "--rm", "-T", "--entrypoint", "/app/sub2api", GREEN, flag)
    if pending:
        # The candidate also knows all validated historical aliases. Before
        # migration its only permitted error is the exact planned file set.
        check(not apply, "unexpected mutation in baseline check")
        result = subprocess.run(["docker", "compose", "-p", GREEN, "-f", "-", *args],
                                input=encode(config), capture_output=True, timeout=120)
        expected = f"database has {len(pending)} pending migration(s): " + ", ".join(sorted(pending)) + ";"
        check(result.returncode == 1 and expected.encode() in result.stdout + result.stderr,
              "candidate schema check differs from planned migration list")
    else:
        compose(GREEN, config, *args, timeout=680)
    log(flag, digest[7:19], "ok")


def ledger():
    command = 'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
    sql = b"BEGIN READ ONLY; SELECT filename,checksum FROM schema_migrations ORDER BY 1; ROLLBACK;"
    rows = output("docker", "exec", "-i", "sub2api-postgres", "sh", "-c", command, data=sql)
    return dict(line.split("|", 1) for line in rows.splitlines())


def validate_indexes():
    command = 'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
    sql = b"""BEGIN READ ONLY;
      SELECT count(*) FROM pg_index WHERE indisready AND indisvalid AND indislive
      AND indexrelid IN ('idx_redeem_positive_receipts'::regclass, 'idx_payment_receipt_code'::regclass,
      'idx_catfk_receipt_ids'::regclass, 'idx_catfk_receipt_time'::regclass);
      ROLLBACK;"""
    result = output("docker", "exec", "-i", "sub2api-postgres", "sh", "-c", command, data=sql)
    check(result == "4", "incomplete concurrent indexes")


def workers():
    master = int(output("systemctl", "show", INNER, "-p", "MainPID", "--value"))
    check(master > 1, "inner service unavailable")
    pids = Path(f"/proc/{master}/task/{master}/children").read_text().split()
    result = set()
    for pid in pids:
        try:
            cmd = Path(f"/proc/{pid}/cmdline").read_bytes()
            if b"nginx: worker process" in cmd and b"shutting down" not in cmd:
                result.add(int(pid))
        except FileNotFoundError:
            continue
    return result


def verify_edge(port, origin_ip):
    expected = health(port)[0]
    config = output("nginx", "-p", str(EDGE) + "/", "-c", str(EDGE / "nginx.stage.conf"), "-T")
    destinations = re.findall(r"(?m)^\s*proxy_pass\s+[\"']?http://127\.0\.0\.1:(8081|18083)\b", config)
    check(destinations == [str(port)] * 6, "partial or unexpected inner proxy routes")
    for host in ("api", "api-cf", "api-dr", "dash"):
        domain = host + ".ritel.si"
        reply = output("curl", "--silent", "--show-error", "--fail", "--noproxy", "*", "--max-time", "5",
                       "--resolve", f"{domain}:443:{origin_ip}", "-o", "/dev/null",
                       "-w", "%{response_code} %header{x-sub2api-instance}", f"https://{domain}/health")
        check(reply == "200 " + expected, f"unexpected live target for {host}")
    log("six routes checked, four TLS hosts confirmed", port, expected[:10])


def switch(state, origin_ip, *, restore=False, backup_dir=None):
    if backup_dir is None:
        backup_dir = state / "edge"
    initial = workers()
    check(initial, "no active inner workers")
    args = [sys.executable, "-IB", str(Path(__file__).with_name("nginx_switch.py")),
            "--root", str(EDGE), "--unit", INNER, "--from-port", str(MAIN_PORT),
            "--to-port", str(TEMP_PORT), "--backup-dir", str(backup_dir), "--wait-workers"]
    if restore:
        args.append("--restore")
    output(*args, timeout=60)
    for _ in range(50):
        current = workers()
        if current and current.isdisjoint(initial):
            verify_edge(MAIN_PORT if restore else TEMP_PORT, origin_ip)
            log("proxy accepting on", MAIN_PORT if restore else TEMP_PORT, "worker count", len(current))
            return initial
        time.sleep(0.2)
    raise RuntimeError("new inner workers unconfirmed")


def gateway_pending(port, retiring):
    # This nginx master also owns unrelated long-lived sockets. A draining
    # worker cannot take fresh connections. Check whether any old client
    # connections are still unpaired (e.g. a buffered upload), and require
    # all nginx connections to the retiring port to be gone.
    connections = output("ss", "-Hntp", "state", "established")
    counts = {pid: [0, 0] for pid in retiring}
    destination = f"127.0.0.1:{port}"
    for row in connections.splitlines():
        nginx = '"nginx"' in row
        if not nginx and ("users:" in row or destination not in row):
            continue
        # Missing process metadata cannot rule out an nginx upstream.
        fields = row.split(maxsplit=4)
        if fields[3] == destination:
            return True
        if not nginx:
            continue
        local = fields[2].rsplit(":", 1)[1]
        match = re.search(r'"nginx",pid=(\d+)', row)
        if match and int(match[1]) in counts:
            pair = counts[int(match[1])]
            if local == "28444":
                pair[0] += 1
            elif local not in ("80", "443"):
                pair[1] += 1
    return any(inbound != outbound for inbound, outbound in counts.values())


def drain(port, ident, next_port, next_id, retiring):
    # Old nginx workers may still be receiving a request body before opening an upstream.
    # Shared workers can outlive the gateway requests that belonged to this release.
    if retiring is None:
        # A failed switch can reload twice during its own rollback. The short-lived
        # generation is already shutting down and is excluded by workers().
        master = int(output("systemctl", "show", INNER, "-p", "MainPID", "--value"))
        check(master > 1, "inner service unavailable")
        children = Path(f"/proc/{master}/task/{master}/children").read_text().split()
        retiring = set()
        for pid in children:
            try:
                cmd = Path(f"/proc/{pid}/cmdline").read_bytes()
            except FileNotFoundError:
                continue
            if b"nginx: worker process" in cmd and b"shutting down" in cmd:
                retiring.add(int(pid))
        check(workers(), "no active inner workers after rollback")
    started = time.monotonic()
    deadline = started + DRAIN_BUDGET
    quiet = 0
    next_report = 0
    while time.monotonic() < deadline:
        check(health(next_port)[0] == next_id and request(next_port, "/readyz")[0] == 200,
              "new target lost readiness")
        owner, active = health(port)
        check(owner == ident, "draining container changed identity")
        pending = sum(Path(f"/proc/{pid}").exists() for pid in retiring)
        idle = not active and (not pending or time.monotonic() - started >= 100)
        # Another nginx generation can outlive every PID captured at switch.
        if idle:
            idle = not gateway_pending(port, retiring)
        quiet = quiet + 1 if idle else 0
        if time.monotonic() >= next_report or quiet == 3:
            log("drain", port, "active", active, "retiring workers", pending)
            next_report = time.monotonic() + 30
        if quiet >= 3:
            return
        time.sleep(2)
    raise RuntimeError(f"still draining on {port}, no forced stop")


def start_primary(previous, config, digest):
    compose(config["name"], config, "config", "--quiet")
    updated = encode(config)
    replace(COMPOSE, previous, updated)
    output("docker", "compose", "-p", config["name"], "-f", str(COMPOSE), "up",
           "-d", "--no-deps", "--no-build", "--pull", "never", BLUE, timeout=180)
    ident = ready(BLUE, MAIN_PORT, digest)
    check(COMPOSE.read_bytes() == updated, "primary config drift")
    check(config["services"][BLUE]["labels"][LABELS[0]] in
          output("docker", "exec", BLUE, "/app/sub2api", "-version"), "live version mismatch")
    return ident


def stop_clean(name, digest):
    container = inspect(name)
    check(container["Image"] == digest, "unexpected retirement target")
    # Never send SIGKILL on deadline. Wait for the application to finish cleanup.
    output("docker", "stop", "--timeout", "-1", container["Id"], timeout=SHUTDOWN + STOP_MARGIN)
    state = inspect(container["Id"])["State"]
    check(not state["Running"] and state["ExitCode"] == 0 and not state["OOMKilled"], "unclean shutdown")
    log("retired", name)


def upgrade(args):
    state = args.state
    check(socket.gethostname() == args.expected_host and os.geteuid() == 0, "unexpected release host")
    check(state.is_absolute() and not state.is_symlink() and state.is_dir() and state.stat().st_mode & 0o077 == 0,
          "private release directory required")
    check(not (ROOT / "data/lb-maintenance").exists(), "maintenance in progress")
    archive_bytes = ARCHIVE.read_bytes()
    archive_config = json.loads(archive_bytes)
    check(archive_config["expected_hostname"] == args.expected_host
          and args.old in archive_config["approved_app_images"], "unexpected archive config")
    initial = COMPOSE.read_bytes()
    base = json.loads(initial)
    check(base["name"] == "tokyo-api-1224" and base["services"][BLUE]["image"] == args.old, "base mismatch")
    check(inspect(BLUE)["Config"]["Labels"]["com.docker.compose.project"] == base["name"], "wrong project")
    resume = args.resume_serving
    if not resume:
        check(GREEN not in output("docker", "ps", "-a", "--format", "{{.Names}}").splitlines(),
              "previous serving replica exists")
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", TEMP_PORT))
    check(args.old != args.new and args.new != args.fallback, "invalid release pair")
    verify_image(args.old)
    blue_id = ready(BLUE, MAIN_PORT, args.old)
    verify_edge(TEMP_PORT if resume else MAIN_PORT, args.origin_ip)
    target = with_image(base, args.new, verify_image(args.new))
    fallback = with_image(base, args.fallback, verify_image(args.fallback))
    before = ledger()
    additions = json.loads((state / "migrations.json").read_bytes())
    check(isinstance(additions, dict) and all(
        re.fullmatch(r"[a-zA-Z0-9_.-]+[.]sql", name) and isinstance(digest, str)
        and re.fullmatch(r"[a-f0-9]{64}", digest) for name, digest in additions.items()
    ), "invalid migration manifest")
    if additions and not args.preflight:
        check((state / "recovery.verified").is_file(), "missing verified recovery point")
    if resume:
        check(len(before) == args.baseline + len(additions) and additions.items() <= before.items(),
              "unexpected schema during release resume")
    else:
        check(len(before) == args.baseline and not set(before).intersection(additions), "unexpected migration history")
    scratch = state / "replica"
    if resume:
        check((state / "edge/needs-restore").is_file(), "no pending switch to resume")
        check((state / "compose.json.bak").read_bytes() == initial, "base drift during handoff")
        allowed = archive_config["approved_app_images"]
        check({args.old, args.new, args.fallback}.issubset(allowed), "unexpected archive settings")
        check(ready(GREEN, TEMP_PORT, args.new) == health(TEMP_PORT)[0], "replica changed")
    compose(base["name"], target, "config", "--quiet")
    compose(base["name"], fallback, "config", "--quiet")
    if not resume:
        # Migration checks run before creating persistent replica state. A failed
        # preflight can be retried in the same directory.
        with tempfile.TemporaryDirectory(prefix="preflight-", dir=state) as tmp:
            probe = replica(target, Path(tmp))
            compose(GREEN, probe, "config", "--quiet")
            check_migrations(probe, args.new, pending=additions)
            check_migrations(probe, args.fallback, pending=additions)
        if args.preflight:
            log("preflight passed", len(before), "existing migrations", len(additions), "planned")
            return
        scratch.mkdir(mode=0o700)
    green = replica(target, scratch, resume)
    compose(GREEN, green, "config", "--quiet")
    if not resume:
        (state / "edge").mkdir(mode=0o700)
        check(snapshot(COMPOSE, state / "compose.json.bak") == initial, "base drift")
        check(snapshot(ARCHIVE, state / "archive.json.bak") == archive_bytes, "archive config drift")
        approved = archive_config["approved_app_images"]
        for digest in (args.new, args.fallback):
            if digest not in approved:
                approved.append(digest)
        replace(ARCHIVE, archive_bytes, encode(archive_config))
        log("backup and archive config verified")
        if additions:
            check_migrations(green, args.new, apply=True)
        check(ledger() == {**before, **additions}, "unexpected migration delta")
    validate_indexes()
    for image in (args.new, args.fallback):
        check_migrations(green, image)
    log("schema verified", args.baseline, args.baseline + len(additions))
    replica_id = None
    green_id = None
    switch_attempted = False
    original_workers = None
    spool = scratch / "user-traffic-pending"

    def serving_container():
        container = inspect(GREEN)
        labels = container["Config"]["Labels"]
        check(container["Image"] == args.new and labels.get("com.docker.compose.project") == GREEN
              and labels.get("com.docker.compose.service") == GREEN, "unexpected serving replica")
        check(replica_id is None or container["Id"] == replica_id, "serving replica replaced")
        return container

    def confirm_target(container, port, image, ident):
        # Already warmed up by ready(). Do not wait another startup budget while
        # traffic is on a failing primary.
        status = container["State"]
        check(container["Image"] == image and container["RestartCount"] == 0
              and status["Running"] and status["Health"]["Status"] == "healthy", "target changed or unhealthy")
        check(health(port)[0] == ident and request(port, "/readyz")[0] == 200, "target lost readiness")
        check(request(port, "/v1/models")[0] == 401, "missing Key gate")
        check(request(port, "/api/v1/admin/users")[0] == 401, "missing admin gate")

    def retire_replica(ident):
        # The name may have been reused while draining. Only retire the pinned
        # container, and leave its bind mounts intact for reconciliation.
        container = serving_container()
        check(not container["State"]["Restarting"], "serving replica restarting")
        check(not any(spool.iterdir()), "replica spool needs reconciliation")
        if container["State"]["Running"]:
            check(ident and health(TEMP_PORT) == (ident, 0), "replica no longer idle")
            stop_clean(container["Id"], args.new)
        check(not any(spool.iterdir()), "replica spool needs reconciliation")
        output("docker", "rm", container["Id"])

    try:
        if not resume:
            compose(GREEN, green, "up", "-d", "--no-build", "--pull", "never", GREEN)
        else:
            check(any(m.get("Source") == str(spool) and m.get("Destination") == "/app/data/user-traffic-pending"
                      for m in serving_container()["Mounts"]), "unexpected replica state directory")
            switch_attempted = True
        replica_id = serving_container()["Id"]
        green_id = ready(GREEN, TEMP_PORT, args.new)
        check(green_id != blue_id, "replica identity conflict")
        check(COMPOSE.read_bytes() == initial, "base drift before switch")
        switch_attempted = True
        if not resume:
            original_workers = switch(state, args.origin_ip)
        drain(MAIN_PORT, blue_id, TEMP_PORT, green_id, original_workers)
        verify_edge(TEMP_PORT, args.origin_ip)
        check(COMPOSE.read_bytes() == initial, "base drift before handoff")
    except Exception:
        check(ready(BLUE, MAIN_PORT, args.old) == blue_id, "original primary changed")
        retiring = None if switch_attempted else set()
        if original_workers is not None or (state / "edge/needs-restore").exists():
            retiring = switch(state, args.origin_ip, restore=True)
            log("proxy restored to original primary")
        if GREEN in output("docker", "ps", "-a", "--format", "{{.Names}}").splitlines():
            container = serving_container()
            if replica_id is None:
                # Compose can fail after creation. Bind ownership to this run
                # before touching a container discovered only after the error.
                check(any(m.get("Source") == str(spool) and m.get("Destination") == "/app/data/user-traffic-pending"
                          for m in container["Mounts"]), "unconfirmed serving replica owner")
            replica_id = container["Id"]
            if container["State"]["Running"]:
                # A rejected candidate may serve /health while /readyz fails.
                green_id = green_id or health(TEMP_PORT)[0]
                check(green_id != blue_id, "replica identity conflict")
                drain(TEMP_PORT, green_id, MAIN_PORT, blue_id, retiring)
            retire_replica(green_id)
        raise

    stop_clean(BLUE, args.old)
    failed = False
    try:
        primary_id = start_primary(initial, target, args.new)
    except Exception:
        log("primary startup failed, restoring compatible primary while replica serves")
        current = COMPOSE.read_bytes()
        check(current in (initial, encode(target)), "external primary config change")
        # A late startup check can fail while the process is still serving
        # direct requests. Never let Compose replace it on a finite timeout.
        if BLUE in output("docker", "ps", "-a", "--format", "{{.Names}}").splitlines():
            attempt = inspect(BLUE)
            check(not attempt["State"]["Restarting"], "primary restarting")
            if attempt["State"]["Running"]:
                check(attempt["Image"] == args.new and
                      attempt["Config"]["Labels"].get("com.docker.compose.project") == base["name"],
                      "unexpected primary during fallback")
                attempt_id = health(MAIN_PORT)[0]
                check(attempt_id != green_id, "primary identity conflict")
                drain(MAIN_PORT, attempt_id, TEMP_PORT, green_id, set())
                stop_clean(attempt["Id"], args.new)
        primary_id = start_primary(current, fallback, args.fallback)
        failed = True
    primary_image = args.fallback if failed else args.new
    check(primary_id != green_id, "primary identity conflict")
    replica_workers = None
    try:
        replica_workers = switch(state, args.origin_ip, restore=True)
        drain(TEMP_PORT, green_id, MAIN_PORT, primary_id, replica_workers)
        verify_edge(MAIN_PORT, args.origin_ip)
        confirm_target(inspect(BLUE), MAIN_PORT, primary_image, primary_id)
    except Exception:
        # The restore may have succeeded even if subsequent worker or route
        # confirmation failed. A fresh switch needs a separate, empty backup.
        if replica_workers is not None or not (state / "edge/needs-restore").exists():
            confirm_target(serving_container(), TEMP_PORT, args.new, green_id)
            second = state / "second"
            second.mkdir(mode=0o700)
            switch(state, args.origin_ip, backup_dir=second)
            log("handoff failed, traffic returned to serving replica, both containers retained")
        raise
    retire_replica(green_id)
    check(not failed, "compatible fallback activated")
    log("release complete")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("old", "new", "fallback"):
        parser.add_argument("--" + flag, required=True)
    parser.add_argument("--expected-host", required=True, help="Expected hostname of the release target")
    parser.add_argument("--origin-ip", type=ipaddress.IPv4Address, required=True,
                        help="Origin IPv4 address for direct TLS health checks")
    parser.add_argument("--state", type=Path, required=True, help="Private release directory with migrations.json")
    parser.add_argument("--baseline", type=int, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--preflight", action="store_true")
    mode.add_argument("--resume-serving", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    with open("/run/lock/sub2api-release.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        upgrade(args)


if __name__ == "__main__":
    main()
