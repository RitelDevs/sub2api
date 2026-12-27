# Testing

Keep tests that can catch a distinct failure in user-visible behavior, data,
authorization, billing, or a protocol boundary. Prefer one representative test
per materially different behavior over an exhaustive matrix of equivalent inputs.
Do not test source spelling, component classes, private function structure, or
unchanged framework behavior. A failing test is not a reason to delete it; obsolete
expectations and coverage duplicated by another meaningful test are.

## Local changes

Run the existing tests for the changed behavior, plus lint/types when appropriate:

```sh
cd frontend
pnpm exec vitest run src/path/to/changed.spec.ts
pnpm run verify:local

cd ../backend
go test -tags=unit ./internal/package -run TestRelevantBehavior
```

For storage and transaction changes, use disposable PostgreSQL and Redis instances.
The repository harness accepts `SUB2API_TEST_POSTGRES_DSN` and `SUB2API_TEST_REDIS_URL`
together. Use a `postgres://` URL for PostgreSQL. Suites that create their own fixture databases replace its database path and require `CREATEDB` on the isolated instance. Without both, use Docker. Some other suites require Docker even with
these variables. Report skips separately. Never use a production endpoint.

## 本机验收与发布

- 本机执行 `pnpm --dir frontend run verify:local`、全量 Vitest 和 `pnpm --dir frontend run build`。前者检查设计、架构、三语、ESLint 和类型。生产构建也检查设计、架构和类型。
- 后端按改动范围做 `go test -tags=unit`、`go vet ./...` 与重点包的 `-race`。完整环境使用 `make -C backend test-all`，检查 `integration` 的实际执行与跳过记录。
- 发布前对嵌入前端执行 `go test -tags=embed ./internal/web` 和 `make -C backend build-embedded`，再用隔离数据库和真实浏览器验证。检查细节见[合并步骤](docs/RITEL_MERGE.md)。

Inspect actual UI interactions when changing them. Reuse previous evidence while
its code and relevant conditions remain unchanged. Stop after the changed behavior
and integration points have sufficient evidence; do not rerun whole suites merely
for reassurance. Historical regression proofs remain recoverable in Git.


## 远端 CI 门禁状态

GitHub Actions 不再是验收、合并或发布门禁。发布候选只接受本机测试、构建、真实前后端联调和浏览器记录。历史 workflow、issue 或截图只能用于追溯。
