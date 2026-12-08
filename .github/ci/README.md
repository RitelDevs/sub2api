# 按改动范围运行 CI

当前工作流由 GitHub Actions 在 `on.push.paths` 和 `on.pull_request.paths` 匹配改动文件时启动。前端、后端、安全扫描、部署、Prism 和两套多机验收各自维护路径规则。修改某项检查的依赖时，也要更新所属工作流的触发路径。Anthropic 流验证的官方 SDK 脚本和依赖清单归 `anthropic-stream-integrity.yml`。

后端 `backend-ci.yml` 的 `test` 作业启动 PostgreSQL 和 Redis 服务，并在 runner 上安装原生 `redis-server`，供自行创建 Redis 子进程的测试使用。作业在 `backend` 目录运行一次 `make test-all`。Make 先测试嵌套收款模块，再运行 `go test -tags=unit,integration ./...`。任一阶段失败即返回失败。`golangci-lint` 单独运行。前端由 `frontend-ci.yml` 执行 `make test-frontend`。

`CI selection rules` 在 PR 或 `production` 推送涉及 `.github/ci/`、`.github/workflows/`、`backend/Makefile` 时运行，也支持手动执行。在仓库根目录可运行相同检查，需要 Python 3、PyYAML、Git、GNU Make 和 POSIX shell。

```bash
python3 -m pip install PyYAML==6.0.3
python3 -m unittest discover -s .github/ci -p 'test_*.py' -v
```

配置测试用代表性的源码和依赖文件校验各工作流的触发范围。后端用临时的 `go` 命令执行真实 Makefile，分别验证两阶段成功、收款模块失败和应用测试失败。运行实际 Go、前端或集成测试的方法见 [TESTING.md](../../TESTING.md)。

本目录也保留 `select_jobs.py`、`scopes.json` 和 `go_tests.py` 供复核历史的作业复用和分片结果。它们的测试使用临时 Git 仓库、模拟的 GitHub 返回或本地进程。当前工作流的作业和触发条件以 `.github/workflows/` 下各自的 YAML 为准。
