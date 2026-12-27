.PHONY: build check-embedded build-embedded build-linux build-windows build-darwin generate verify-generated test test-unit test-unit-packages test-integration test-all test-collection test-e2e

VERSION ?= $(shell ./scripts/resolve-version.sh)
LDFLAGS ?= -s -w -X main.Version=$(VERSION)

build:
	CGO_ENABLED=0 go build -ldflags="$(LDFLAGS)" -trimpath -o bin/server ./cmd/server

# The upstream mirror's Vite default also writes here. Accept an existing Ritel
# dist without rebuilding it or requiring a release manifest for manual builds.
check-embedded:
	@test -s internal/web/dist/index.html && test -s internal/web/dist/shared/preferences.js && \
		grep -Fq '/shared/preferences.js' internal/web/dist/index.html || \
		{ echo 'Missing Ritel console in internal/web/dist. Run make build-frontend at the repository root.' >&2; exit 1; }

build-embedded: check-embedded
	CGO_ENABLED=0 go build -tags embed -ldflags="$(LDFLAGS)" -trimpath -o bin/server ./cmd/server

build-linux: check-embedded
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -tags embed -ldflags="$(LDFLAGS)" -trimpath -o sub2api ./cmd/server

build-windows: check-embedded
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -tags embed -ldflags="$(LDFLAGS)" -trimpath -o sub2api ./cmd/server

build-darwin: check-embedded
	CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -tags embed -ldflags="$(LDFLAGS)" -trimpath -o sub2api ./cmd/server

generate:
	go generate ./ent
	cd cmd/server && go run -mod=readonly github.com/google/wire/cmd/wire

# Regenerate in a clean checkout and reject drift, including new untracked Ent files.
verify-generated: generate
	git diff --exit-code HEAD -- ent cmd/server/wire_gen.go go.mod go.sum
	test -z "$$(git ls-files --others --exclude-standard -- ent cmd/server/wire_gen.go)"

test: test-collection
	go test ./...
	golangci-lint run ./...

# Defaults preserve the local full-suite behavior. CI adds JSON output and packages.
TEST_FLAGS ?=
TEST_PACKAGES ?= ./...

test-unit: test-collection
	$(MAKE) test-unit-packages

test-unit-packages:
	go test $(TEST_FLAGS) -tags=unit $(TEST_PACKAGES)

test-all: test-collection
	go test -tags=unit,integration ./...

test-integration:
	go test $(TEST_FLAGS) -tags=integration ./...

test-e2e:
	./scripts/e2e-test.sh

test-e2e-local:
	go test -tags=e2e -v -timeout=300s ./internal/integration/...

# The embedded collection engine is a nested module, outside ./... .
test-collection:
	go test $(TEST_FLAGS) github.com/v03413/bepusdt/app/conf github.com/v03413/bepusdt/app/task github.com/v03413/bepusdt/app/task/notify
