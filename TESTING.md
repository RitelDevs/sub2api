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
cd ritel-console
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

在仓根按实际影响选择，不重复运行已包含的套件。记录源码提交、制品版本、环境、通过数、失败和跳过。

| 范围 | 命令 | 核对内容 |
| --- | --- | --- |
| 后端 | `./ritel verify backend` | Go `unit` 全包和 `go vet`，无需 Node。另跑改动包的 `-race`。嵌套收款模块用 `make -C backend test-collection`。 |
| 自研控制台 | `./ritel verify console` | 镜像、契约生成一致性、设计、架构、三语、ESLint、类型和全量 Vitest，无需 Go。 |
| 接口变化 | `./ritel verify compatibility` | 生成类型、实际前端调用、共享用量夹具、设置与实时指标 HTTP 行为、支付取消与退款审批。涉及 Windows #14 时另以隔离 PostgreSQL 的 `COUPON_TEST_DSN` 跑 `^Test(RefundPostgres|CancelOrderPostgres|PaymentRestartPostgres)`。 |
| 后端复用已验收制品 | `./ritel verify compatibility --console DIR` | 校验 Ritel 域名、契约和静态文件，运行后端行为测试。引用制品原有前端验收记录。 |
| 工具链 | `python3 -B -m unittest tools.test_ritel tools.test_ritel_upstream_report tools.test_audit_upstream_merge deploy.tests.test_build_pipeline` | 临时 Git 仓、同步冲突、工作流归档、差异报告、构建及异常制品。 |

- 在干净检出执行 `make -C backend verify-generated`。存储变更按上文使用临时数据库和 Redis，检查实际跳过项。发布前用 `./ritel build` 或 `./ritel build --console DIR` 构建并运行宿主机嵌入测试。交接、回滚和上游审计见[协作手册](docs/RITEL_MERGE.md)。
- 原生登录模式用 `pnpm --dir ritel-console run build`，再在 `ritel-console/` 运行 `node scripts/verify-responsive-console.mjs dist`。浏览器复核三语、明暗、桌面和 390px。用隔离后端检查接入、密钥、工单、分站、供应商权限、退订、统计和超过一万行的 CSV。统计需点击真实入口，检查样本、零值、部分失败和重试。
- 统一账号另用 `./ritel build --console-only`，在同级 `site-navigation` 用 `DASH_DIST` 指向该制品的 `dist/` 运行 `node tools/check-journeys.mjs`。模拟会话不能证明真实 OIDC、生产代理或蓝绿切换可用。

### 个人控制台跨页检查

在 `ritel-console/` 执行 `node scripts/verify-personal-journey.mjs dist`。可在末尾加截图目录。使用本机已有的 Chrome 和 Playwright，`PLAYWRIGHT_MODULE` 可指定模块路径。统一账号版用交付制品的 `dist/` 复跑。脚本拦截所有 HTTP 请求，用合成账号和本地响应检查以下行为。

- 在总览切换「只看失败」，从扣费回执进入对应密钥。金额应与分析页一致，日期按浏览器本地日历计算。
- 选择 Token 用量和分组，重新加载后再打开记录。检查实际发出的密钥 ID、日期和分组，核对回执中的模型和当前报价入口。
- 打开接入选择，核对模型与分组，取消并清除精确筛选。覆盖 1440、390、320 像素的三语组合，检查布局、导航文字和意外跳转。

`UsageView.spec.ts` 另验快速切换后网址和读数一致、选中非峰值时段后返回、旧链接的默认分布、缺失标准费用和 CSV 标签。`KeysView.spec.ts` 覆盖跨午夜、换视图保留日期以及导航权限变化。真实交易、登录和请求走隔离环境联验。

### 接入应用与支付设置

在 `ritel-console/` 使用本机已有的 Playwright 和 Chrome。若 Playwright 位于其他工作区，将 `PLAYWRIGHT_MODULE` 设为其绝对模块路径。可用 `BROWSER_EXECUTABLE` 指定 Chrome。原生与统一账号构建各跑一次，第二次用交付目录中的 `dist/` 替换下方路径。

```sh
node scripts/verify-connect-journey.mjs dist
```

脚本使用真实路由和模拟接口，拦截剪贴板和应用启动。检查手机接入链接、桌面新建和取消、主分组与额外分组、订阅到期、分站撤权、临时读错和请求记录详情。Magpie、CC Switch 与手动配置均不得自动调用客户端。真实客户端导入、登录和推理单独联验。

支付变更运行 `pnpm exec vitest run src/views/admin/__tests__/SettingsView.spec.ts`。在隔离环境分别模拟系统设置已写而支付写入失败、写入后回读失败。核对重新读取不触发 PUT、补交仅携带尚未保存的编辑、放弃后不覆盖他人的修改。另查实际存储的变化，见[适配清单](docs/console-backlog.md)。

Inspect actual UI interactions when changing them. Reuse previous evidence while
its code and relevant conditions remain unchanged. Stop after the changed behavior
and integration points have sufficient evidence; do not rerun whole suites merely
for reassurance. Historical regression proofs remain recoverable in Git.


## 远端 CI 门禁状态

GitHub Actions 不再是验收、合并或发布门禁。发布候选只接受本机测试、构建、真实前后端联调和浏览器记录。历史 workflow、issue 或截图只能用于追溯。

### v2.32.6 增量联验

先运行 `./ritel verify console` 和 `./ritel verify compatibility`。接收静态包时另用 `./ritel verify compatibility --console DIR` 检查契约摘要、文件与原有 Go 行为。这个命令没有运行新增业务的全部场景。在含 v2.32.6 的候选中补跑以下检查，数据库测试只允许使用可丢弃的空库。

```sh
cd backend
GOPROXY=off GOTOOLCHAIN=local go test -mod=readonly -tags=unit -count=1 -p 2 \
  -run '^Test(Supplier|ProviderLimit|ProviderSlot|ProviderLoad|PriorityLunaTraffic|PriorityPerformanceScope|RequestFailover|OpenAIFirstOutputFailoverStopsAfterOneAccountSwitch|AuthService_Register_EmailVerify|AuthService_VerifyTurnstileForRegister)' \
  ./internal/handler/admin ./internal/handler ./internal/service
# 仅当 SUB2API_PROVIDER_TEST_DSN 已指向专用空库时执行。测试会运行迁移。
GOPROXY=off GOTOOLCHAIN=local go test -mod=readonly -tags=integration -count=1 -v \
  -run '^TestProviderAccountsPostgres$' ./internal/server/routes
```

检查匹配到的用例名称与跳过项。使用三语、明暗主题及手机和桌面两种宽度，按下表复核。模拟页面用 `dev/shot.mjs`，浏览器操作使用独立模拟服务。已读提示按浏览器和管理员隔离，关闭一处后刷新并检查同 ID 的其他位置，旧提示与其他功能仍保持各自的状态。

| 入口与提示 ID | 浏览器与行为验证 |
| --- | --- |
| 网关设置 `gateway-request-failover-v1` | `GatewayResources.spec.ts` 检查旧版缺失、非法时长、次数为零、部分成功及断线重查。打开 `/admin/settings#settings-section-request-failover` 后保存并刷新。 |
| 优先调度配置 `priority-performance-scope-v1` | `PrioritySchedulingScope.spec.ts` 对比两种范围、无样本、在途编辑及旧版。修改范围后核对回读和实际分析结果。 |
| 渠道配置 → 服务商 `provider-shared-concurrency-v1` | `MatureProvidersPanel.accounts.spec.ts` 检查成员、弹窗和未知计数。逐项核实成功、失败、已有成员和解绑结果。 |
| 功能设置、供应商看板和入组设置 `supplier-operations-v1` | `SettingsView.spec.ts`、`SupplierOperations.spec.ts` 检查权限、暂时离线、冲突、空覆盖及二次验证。邀请只允许原生账号按需读取。 |
| 注册与供应商自助 | `RegisterView.spec.ts`、`EmailVerifyView.spec.ts`、`central-login-redirect.spec.ts`、`SupplierView.spec.ts` 检查邀请、验证策略、单条和整批回执、跨标签页换号以及撤权。 |

线上迁移前的授权意图核对和组合验证见[适配清单](docs/console-backlog.md)。
