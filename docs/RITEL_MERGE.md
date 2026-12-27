# Ranxi 更新与本机验收

## 确定两侧版本

以 `origin/main` 的 Ritel 提交为起点，先查 `git status -sb`、`git worktree list`、`git remote get-url upstream`。确认业务上游是 `ranxi2001/sub2api` 后，选定 `production` 上的具体 tag，记录 `git rev-parse '<tag>^{commit}'`。Go 模块名与远端来源无关。

从已确认的主干建候选分支。固定版本后不在同一验收轮次中追新标签。按上游、独立后端补丁、改版前端的顺序合流。禁止对整个目录选一侧覆盖。2027 页面已重排时，先追踪功能对应的实际路由、组件、请求和读写模型，再迁移上游逻辑。

## 检查两侧改动

下面的命令复核本轮版本。`600b449d3` 是原 Ritel 主干，`791cff1dd` 是独立前端基线。共同祖先为 Ranxi `v2.32.3`。新版本应改用新的基线和目标，不复用本轮迁移记录。

```sh
python3 tools/audit_upstream_merge.py 600b449d3 v2.32.5 HEAD \
  --frontend 791cff1dd --ports tools/ranxi-v2.32.5-ports.json --verbose
git diff --check 600b449d3..HEAD
python3 -B -m unittest tools/test_audit_upstream_merge.py
```

- 工具只读已提交的树。`lost-*` 表示至少一侧改动被整文件还原或删除，`active-workflow` 表示活动工作流回流，任一项会让命令失败。未提交变更另用 `git diff` 与 `git ls-files --others --exclude-standard` 检查。
- `both-kept-local` 和 `both-kept-upstream` 必须复核另一侧意图。`both-edited` 也可能漏掉单个分支、赋值或回调。用 `git diff <共同祖先> <单侧提交> -- <文件>` 分别检查两侧，再对照候选。以 `be01c7a56` 为例，SMTP 备用投递及 IPv6 保存成功标记都属于局部丢失。
- 只有核对过的上游新增文件迁移可以用 `--ports` 记录。记录绑定上游、已审提交和实际目标文件内容。目标变化后重新评审。本版两份分站表单复用 `src/features/subsites/`。三份旧搜索实现改由 `vite.adminSettingsSearch.ts`、`src/utils/adminSettingsIndex.ts` 及已有分区字段表承接。`archived-verbatim` 核对工作流归档，包含两侧内容相同的文件。当前基线应有 19 份。缺失或改写会报 `lost-workflow`。已由一侧删除、另一侧没有改动的旧入口无需恢复。
- 本轮统计导出从 `3b2600b77` 和 `04a9f7ae5` 移入，退订只取 `fb705c113`，不要再次合并原工作树。保留 `dac433362`、`33c7d240a`、`600b449d3` 的行为并检查后续变动。完整性不能仅靠祖先关系确认。

## 验证

使用 `frontend/package.json` 指定的 pnpm 和 `backend/go.mod` 指定的 Go。在干净候选上运行以下命令。`verify-generated` 会重建生成文件并与 HEAD 比对，先保存手上的改动。

```sh
make -C backend verify-generated
RITEL_REVIEW_BASE=791cff1dd pnpm --dir frontend run verify:local
pnpm --dir frontend exec vitest run --maxWorkers=3 --minWorkers=1
pnpm --dir frontend run build
(cd backend && go test -mod=readonly -tags=unit -timeout=20m -p 2 ./...)
(cd backend && go vet ./... && go test -tags=embed ./internal/web)
(cd backend && go build -tags=embed -o bin/server ./cmd/server)
(cd frontend && node scripts/verify-responsive-console.mjs ../backend/internal/web/dist)
```

macOS 为套接字测试设置短且私有的临时目录。另对改动的服务和装配运行 `go test -race -tags=unit`。涉及存储时用隔离的 PostgreSQL 和 Redis，按 [TESTING.md](../TESTING.md) 运行集成测试，核对跳过项。验证时不要使用生产库、真实上游账号或交易。

浏览器检查覆盖三语、明暗、桌面和 390px。用真实嵌入服务验证用户接入、密钥、工单、分站、供应商权限、退订、管理统计和超过 1,000 行的 CSV。统计面板要由实际点击触发请求，核对样本数、零值、部分失败和重试。只调用 API 无法验证用户入口。

统一账号模式需另建带 `VITE_RITEL_ACCOUNT_ORIGIN` 与 `VITE_RITEL_CONSOLE_ORIGIN` 的产物，在 `site-navigation` 指定 `DASH_DIST` 复核跨站旅程。合成会话只验证前端契约。真实 OIDC、生产代理、真实上游、数据库升级和蓝绿切换需在各自环境另行验收。
