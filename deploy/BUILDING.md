# Local builds and compact runtime images

Source compilation belongs on the development machine (Windows WSL for the
Ritel deployment). Production only receives verified artifacts. No script in
this document accesses a production host or changes Compose.

## Build locally

Use Python 3.11 or later for releases. The builder and its offline tests also
work with the macOS system Python 3.9.6. Run commands from the repository root.
Builds require a clean, committed checkout. `ritel-console/` is the Ritel UI.
`frontend/` is a Ranxi mirror and is never a build input here.

| Mode | Tools and inputs | Output |
| --- | --- | --- |
| `--console-only` | Git, Node, pinned pnpm, Ritel sources and installed dependencies | Portable `dist/` and `console.json` |
| `--check-console DIR` | Python, the portable directory and the local contract | JSON verification result on stdout, no writes |
| `--console DIR` | Git, Go, backend sources and the portable directory | Linux server, resources and `manifest.json` |
| Default | Both build toolchains | Same server release plus a reusable `console/` directory |

All modes use `contracts/console.openapi.json`. To prepare a frontend build,
use the Node version range and exact `packageManager` in `ritel-console/package.json`
and run `pnpm --dir ritel-console install --frozen-lockfile`. For server builds,
use the exact Go version in `backend/go.mod` and prepare modules with
`go mod download` in `backend/`. The builder never installs dependencies or runs
`go mod tidy`. `--offline` requests cached dependencies and disables Go module
and toolchain downloads. It does not isolate the build process from the network.

### Build once and reuse the console

```sh
console="$HOME/.cache/sub2api-build/my-console"
python3 deploy/build-local.py --ritel --console-only --offline --output "$console"
python3 deploy/build-local.py --ritel --check-console "$console"
python3 deploy/build-local.py --ritel --console "$console" --offline \
  --arch arm64 --output "$HOME/.cache/sub2api-build/my-server-arm64"
```

Pass the directory containing `console.json` and `dist/`. Copy these two entries
together to move the artifact between machines. Both consumers verify the original
manifest and payload without loading either UI source tree or invoking Node or
pnpm. `--check-console` also works with a dirty checkout and without Git or Go.
It checks the current contract on disk and exits nonzero on failure.

Use the same origin options at each step. `--ritel` selects exactly
`https://account.ritel.si` and `https://dash.ritel.si`. Omit it for native login
(both origins empty) or supply both `--account-origin` and `--console-origin`
as exact HTTPS origins for a custom installation. The builder rejects conflicting
`--ritel` overrides, strips inherited `VITE_` settings and rejects active local
`.env` files and shadow Vite configurations in `ritel-console/`. It invokes
`vite.config.ts` explicitly with a fresh output directory outside the checkout.

### Build both in one command

```sh
python3 deploy/build-local.py --ritel \
  --go /home/ritel/.local/lib/go1.27.5/bin/go \
  --pnpm /path/to/pnpm-9.15.9 \
  --output /home/ritel/.cache/sub2api-build/RELEASE
```

`./ritel build` runs the local mirror check and forwards build options with
`--ritel`. `make build-ritel` forwards `BUILD_ARGS` with `--ritel`. `--plan`
shows build commands and paths without executing them. An external console is verified even
when planning. `--output` must be a new directory outside the source tree and
outside the input artifact. Without it, the builder prints a path under
`${XDG_CACHE_HOME:-~/.cache}/sub2api-build/<commit>/`. Local builds distinguish
version, epoch and origins. Reuse builds include the target architecture and the
console's `artifact_sha256` so different consoles can be paired with one backend.
The final JSON line reports the manifest path, its SHA-256 and the console directory.

Once the annual summary skill is available on the main site, use
`./ritel build --wrapped-skill-ready` (optionally with `--console-only`).
Only a fresh `--ritel` console build accepts this flag. It sets
`VITE_WRAPPED_SKILL_READY=true` for the frontend command after environment
cleanup. By default the variable stays unset. With the flag, `--plan` shows
`"wrapped_skill_ready": true` and the default output path includes `-wrapped`.
Omit the flag for `--console DIR` and `--check-console DIR`. These modes use
the console as built and cannot change its features.

Server builds replace `backend/internal/web/dist` with a verified copy, run the
embedded web tests on the host and compile for `linux/amd64` by default with
`CGO_ENABLED=0`, `-tags embed`, `-trimpath` and `-mod=readonly`. Run server
builds in separate checkouts if building concurrently. `--console-only` leaves
the embedded directory alone. Failed commands leave logs in the output directory.

### Inspect provenance

- `console.json` format 1 records the producer's commit, repository tree, clean
  state, source path, version, timestamps, Node and pnpm versions, public origins
  and input SHA-256 values for `package.json`, `pnpm-lock.yaml`, `vite.config.ts`
  and the contract. `files` maps every relative path in `dist/` to its SHA-256.
  `artifact_sha256` covers the sorted compact JSON excluding this field.
- `manifest.json` keeps format 1. Top-level `source`, `version`, `build_date`
  and `source_date_epoch` describe the Go build. `console` carries the original
  console metadata plus `manifest_sha256` for the exact bytes of `console.json`.
  Its file map stays in `frontend`. Top-level `tools` and `inputs` combine the
  recorded frontend values with the current Go version and module hashes.
  `binary` and `resources` retain their existing packaging fields.
- `--console-only` defaults to the console package version. Server builds use
  `backend/scripts/resolve-version.sh` as before. `--version` overrides the
  release being built. The default epoch is the commit timestamp and
  `SOURCE_DATE_EPOCH` overrides it. Neither option relabels an external console.

Verification rejects symlinks in the artifact, missing, extra or changed files,
broken local script, link and image references in `index.html`, origin mismatches
and any byte difference in `inputs["contracts/console.openapi.json"]` versus the
local contract. A matching contract covers only the APIs described there. The
checksums detect corruption. Verify the printed manifest SHA-256 against a trusted
producer receipt when accepting an artifact from another machine. A party able
to replace both files and hashes can forge unsigned metadata.

Run the offline build and packaging tests with `python3 -B -m unittest deploy/tests/test_build_pipeline.py`.
They use temporary fixtures and simulate compilation and Docker operations.

## Package on a fixed runtime

Use an independently verified runtime-only image, addressed by immutable image
ID or repository digest. It must contain the required OS libraries, CA roots,
timezone database, UID/GID 1000, entrypoint, healthcheck, and version-compatible
`pg_dump`/`psql`, and contain no previous application binary in any layer. For
an existing deployment, verify its full image Config and filesystem contract
when creating this baseline. A new Alpine build with mutable package indexes
does not establish equivalence with the deployed runtime.

```sh
python3 deploy/package-runtime.py \
  --manifest /home/ritel/.cache/sub2api-build/RELEASE/manifest.json \
  --runtime-image sha256:APPROVED_RUNTIME_IMAGE_ID \
  --tag sub2api:RELEASE
```

The packaging context contains only the verified binary, fallback resources,
Dockerfile and ignore file. Use a local Docker Engine with BuildKit, Buildx
named OCI contexts and an OCI-capable `docker image save`. The runtime must
already be present in the same engine, match the target platform and contain
at most four layers. Packaging exports it by local image ID into a separate
temporary OCI layout, verifies the blob hashes and binds the exported manifest
to the inspected ID. BuildKit reads that digest from the client over a named
`--build-context`. This keeps packaging offline even when the Dockerfile
resolver would otherwise try a registry for `sha256:...` or `repo@sha256:...`.
`--network=none` alone only controls networking for build steps.

The packager checks the backup tools, preserves runtime Config except for the
release labels, and adds two layers using `COPY --chown` for the executable
and resources. It reads the untagged result from `--iidfile`, validates that
exact image's platform, layers, Config, executable mode/ownership and file
hashes, then assigns `--tag` and checks the tag still points to the verified
ID. Use a distinct target tag per release. The `image-*.json` receipt beside
the artifact records the immutable result ID, runtime ID, runtime manifest
digest and artifact manifest SHA. Use the receipt's ID for later promotion.
Approval of the runtime baseline still requires checking historical layers for
an old application binary.

The root `Dockerfile` remains the generic complete source build;
`Dockerfile.goreleaser` remains the upstream prebuilt-binary packaging path.
For reproducible container source builds, pass immutable Node/Go/Alpine/Postgres
image digests and explicit `VERSION`, `COMMIT` and `DATE` arguments. Both source
Dockerfiles use a fixed frontend output path, accept the public origin build
arguments, and retain PostgreSQL backup clients. Their `.dockerignore` excludes
old generated embeds and operational/private material.

## Release and recovery

A compact new image does not itself free disk while old images or backup
manifests still reference the old layers. Keep a verified compact rollback
image and existing recovery references, update the release and archive
allowlists through their normal locks/CAS workflow, then retire only an exact
approved set after independent verification. Do not use a global prune,
delete containerd content directly, or overwrite production business data.
