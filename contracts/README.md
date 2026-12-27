# Ritel.SI 控制台接口契约

[console.openapi.json](console.openapi.json) 是以下七个操作的 OpenAPI 3.1 契约。路径包含 `/api/v1`，`ritel-console` 的 `apiClient` 默认补上该前缀，并将成功响应的 `data` 解包给调用方。契约只描述下表中的字段，其他设置分区可以继续独立演进。

| 操作 | 兼容约定 |
| --- | --- |
| `GET /api/v1/admin/settings` | 未接入支付配置服务时，九个 `balance_retail_*` 字段全部省略。缺失的配置不能用本地默认值回填。 |
| `PUT /api/v1/admin/settings` | 请求体必传，各字段可省略。省略保留原值，客户端不发 `null`。`false` 和合法的 `0` 会写入。成功后按 GET 结构回读。未接入支付配置服务时写入零售字段返回 503。 |
| `GET /api/v1/admin/dashboard/realtime` | `enabled` 缺失表示状态未知，`false` 表示已关闭。只有开关和 `available` 均为 `true` 且单项状态为 `available` 才展示读数。旧响应仅有四个数值时也按不可用处理。 |
| `POST /api/v1/payment/orders/{id}/cancel` 与管理端 `/api/v1/admin/payment/orders/{id}/cancel` | HTTP 200 仍须区分 `cancelled` 和 `already_paid`。遇到未知状态、超时或并发收款，停止展示付款入口并核对原单。只在 `COMPLETED` 确认履约。 |
| `GET /api/v1/admin/payment/orders/{id}` | `data.order` 中的 `subscription_restart_review` 标记订阅重启挂起。已付款未履约时禁止普通重试。旧响应可省略标记。 |
| `POST /api/v1/admin/payment/orders/{id}/refund` | 新审批显式提交正金额，最多两位小数，不能超过原额。未履约重启单传 `deduct_balance: false`，不能用部分退款扣整期。渠道金额由后端结算。 |

以上支付约定从 Windows #14 的 `201b1de77` 提取。`1.1.0` 的制品摘要与只覆盖设置和实时指标的 `1.0.0` 不兼容。若仅有旧后端，不能依靠更新契约文件获得新行为。组合候选必须同时通过订单回读、取消竞态和退款审批测试。

## 修改与验证

先改契约。`BalanceRetailSettings` 定义读写共用的字段。PUT 请求在 `$ref` 旁补充仅写入时生效的约束，例如读取未设置的手动汇率可得到 `0`，提交时必须大于 `0`。第一个 PUT `schema.examples` 样例应覆盖所有零售字段，并尽量使用与默认值不同的值，Go 测试会把它提交给真实 handler。

在仓库根目录执行，使用 Python 3.9 以上标准库。第一条命令更新 [console.generated.ts](../ritel-console/src/api/admin/console.generated.ts)，日常检查可直接从第二条开始。

```sh
python3 contracts/gen_console_types.py
python3 contracts/gen_console_types.py --check
(cd backend && GOTOOLCHAIN=local GOPROXY=off GONOPROXY=none go test -mod=readonly -p 1 -tags=unit -run '^TestRitelConsoleContract' -count=1 ./internal/handler/admin)
(cd ritel-console && node node_modules/vitest/vitest.mjs run --no-cache --maxWorkers=1 --minWorkers=1 src/api/admin/__tests__/consoleContract.spec.ts src/api/admin/__tests__/dashboardRealtime.spec.ts)
```

- 生成器只处理这几个操作用到的对象、基本类型和枚举。`SystemSettings` 与 `UpdateSettingsRequest` 继承生成的零售字段，`dashboard.ts` 复用并导出 `DashboardRealtimeMetrics`。数值范围和格式由契约及服务端校验。`--check` 只比较生成结果，文件缺失或过期会返回非零退出码。
- [Go 契约测试](../backend/internal/handler/admin/ritel_console_contract_test.go) 按操作从文档编译请求与响应 schema，复用内存设置夹具，检查 HTTP 响应、写入后回读和可选字段。使用 `-count=1` 保证只改仓库根目录的契约也会执行测试。
- [控制台行为测试](../ritel-console/src/api/admin/__tests__/consoleContract.spec.ts) 用本地适配器替代网络，核对实际请求路径、方法、JSON、解包后的缺失值、取消结果与退款参数。运行上述命令只需要已有的 Go 模块缓存和 `ritel-console` 本地依赖。
