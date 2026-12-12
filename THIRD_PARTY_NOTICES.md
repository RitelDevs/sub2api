# BEpusdt collection engine

The built-in cryptocurrency collection feature links BEpusdt into the Sub2API
server. BEpusdt is copyright its authors and distributed under GPL-3.0:
https://github.com/v03413/BEpusdt.

Pinned source: `v1.24.3-0.20260930070044-aa3bd5097f25`, commit
`aa3bd5097f25` (the pinned version is declared in `backend/go.mod`;
the maintained source is tracked in this repository). Its license is included at `LICENSES/BEpusdt-GPL-3.0.txt`.
No upstream administrator login or HTTP router is exposed by Sub2API.

Distributions of the combined server must comply with GPL-3.0, including keeping
copyright/license notices and providing the complete corresponding source and
build instructions for the combined work. The LGPL-3.0 license of the original
Sub2API sources is compatible with that combined distribution; it does not remove
the GPL obligations introduced by the linked BEpusdt engine.

Source builds use the maintained runtime copy in `backend/third_party/bepusdt`
through a local Go module replacement. It derives from the pinned version above;
scanner reliability changes and test commands are documented in its
`README.sub2api.md`. Include that source and its LICENSE in distributions. Build the
frontend with the existing frontend build commands, then build the server
from `backend` with `go build -tags embed ./cmd/server`. Keep the local
`backend/third_party/glebarez-go-sqlite` adapter in source distributions: it reuses
Sub2API's modernc SQLite driver to avoid duplicate SQL driver registration.

## Obsidian Prism

The optional Ritel Prism workspace includes visual code and assets from **Obsidian Prism**, copyright 2026 **RMvdesi**, revision `bf64fdc9ced2e485b60816e334601a565e1e144b` (v1.0.9-beta.2). The spectrum renderer, mascot rig, orbital geometry, logo and Home Studio materials are distributed with their GPL-3.0-only license and upstream attributions. Ritel adapted the visual module and its Vue integration on 2026-12-02. The combined frontend and interactive Studio with this module are distributed under GPL-3.0. Sub2API source and separately licensed assets retain their original notices. For distribution, provide the corresponding source of the actual combined build, including local changes, its lockfile and build scripts. [Original project](https://github.com/RMvdesi/obsidian-prism) · [Original author](https://github.com/RMvdesi) · [License, NOTICE, third-party credits and source preparation](frontend/src/design/console/prism/upstream/) · [Corresponding-source packaging](frontend/design-studio/package-source.py)

## Desk Pet for Grok Bot

The Grok companion uses the original fallback pixel robot from **Desk Pet for Grok Bot**, an independent community project by Jun Lee (`junlee30`) and contributors. The 18 base and accent PNG strips, frame manifest, sprite documentation and generator are unmodified copies of revision `adbe53b816055a8ec9fc88ac855dc89caae40d2b`, licensed under Apache-2.0. [Upstream revision](https://github.com/junlee30/grokbot-deskpet/tree/adbe53b816055a8ec9fc88ac855dc89caae40d2b) · [Sprites and manifest](frontend/src/design/console/prism/upstream/grokbot/desktop/public/sprites/) · [Generator](frontend/src/design/console/prism/upstream/grokbot/desktop/art/build-sprites.mjs)

When distributing the combined GPL-3.0 work, retain the upstream notices and Apache license, include the sprite sources and generator in the corresponding source, and mark any subsequent modifications to these upstream files. [Apache License 2.0](frontend/src/design/console/prism/upstream/grokbot/LICENSE)
