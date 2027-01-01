# Ritel.SI 控制台接口契约

[console.openapi.json](console.openapi.json) 使用 OpenAPI 3.1。`1.3.1` 共登记 30 个操作，仅约束本项目使用的字段。路径含 `/api/v1`，调用 `apiClient` 时省略前缀。有 `code` 的成功响应由客户端解包，供应商接口直接返回 JSON 或空响应。

## 本人年度用量

`GET /api/v1/auth/me` 在本人资料 `data` 下增加可选布尔值 `usage_wrapped_enabled`。沿用控制台 `User` 与继承它的 `CurrentUserResponse`，不另生成资料类型。仅在当前会话已确认、主站设置已加载且本人最新资料显式为 `true` 时展示入口。分站入口、分站账号、缺省、`false` 或仅有本地缓存时关闭。切换身份后重查。此字段不属于公开设置，也不能代替接口鉴权。

`GET /api/v1/usage/wrapped` 仅供主站账号在主站入口只读查询本人。服务端先核对请求站点和登录账号归属，再读缓存或汇总。分站入口（含同分站账号）和分站账号（含从主站访问）均不得取得年报。`scope` 固定为 `site_only`，仅表示统计范围，不能用来授权。客户端不传用户、站点、分组或密钥 ID。

用量记录中，标准费用、记录费用、输入或输出 Token、缓存创建或读取 Token、图片或视频计数、图片输入或输出 Token 任一为正即计入。免费图片和视频也可能使请求数大于零。

`summary` 的以下三项均为必填 JSON 数字，空年均为 0。按月和按模型的 `actual_cost` 同样是用量记录费用，不含钱包或套餐拆分字段。

| 字段 | 金额口径 |
| --- | --- |
| `actual_cost` | 汇总用量记录的费用，包含套餐、团队及其他计费。 |
| `wallet_debit` | 仅对 `actual_cost` 为正的余额计费记录，按请求和密钥匹配回执，汇总扣款人为本人、未扣团队且大于零的 `wallet_debit`。无回执的历史记录、扣款人为他人或团队的记录均不计入。 |
| `subscription_cost` | 单列套餐计费记录的 `actual_cost` 合计。 |

三项不能相互差减推算。旧响应缺少拆分字段时，隐藏相应金额，禁止用记录费用或零补值。充值退款不冲减历史请求的扣款回执。

- `year` 从 2024 至所选时区的当年，默认当年，一月默认上一年（最早 2024）。`timezone` 为空时兼容 `tz`，均为空时沿用服务端默认时区。按当地元旦零点至次年元旦零点前统计。
- 例如 `GET /api/v1/usage/wrapped?year=2026&timezone=Asia%2FShanghai&nocache=1`。`nocache=1` 仅跳过本次读缓存，兼容 `refresh=1`。响应标记 `Cache-Control: private, no-store`。服务端读缓存按本人、年份、时区及时间范围隔离，`X-Usage-Stats-Cache` 返回 `hit`、`miss` 或 `bypass`。
- `code=0` 时解包 `data` 为 `UserAnnualWrapped`。`monthly` 按 1 至 12 月补齐，空月 `top_model` 为空字符串，`top_models` 至多五项。`cache_hit_rate` 与 `share` 均为百分数，保留一位小数。`first_request_at` 为 UTC 时间，`peak_day` 为当地日期，两项无记录时均须返回 `null`。无正 Token 时 `peak_month` 为 0，判断空年看 `summary.requests`，有实扣的零 Token 请求仍计入。
- 未登录返回 401，站点或账号无权访问返回 403，站点不可用时可能返回 404。年份或时区无效返回 400。旧版可能由 `/usage/:id` 返回 400 `Invalid usage ID`，也可能返回 404。缺少读取能力或查询超时分别返回 503 `WRAPPED_UNAVAILABLE`、`WRAPPED_TIMEOUT`。以上情况均不展示零用量，不回退到其他账号或管理端查询。

## v2.32.6 增量

按 Ranxi `f66f69913` 的 handler、DTO 和路由核对。以下各项独立判断，不能用一个新接口推断另一个接口可用。

| 入口 | 读写约定 |
| --- | --- |
| 原生注册 | `GET /settings/public` 仅在 `email_verify_enabled` 明确为 `false` 时允许直接 `POST /auth/register`。`supplier_invite` 只转为注册请求的 `supplier_invite_token`，与 `invitation_code`、`promo_code`、`aff_code` 独立。统一账号暂不支持，禁止把令牌交给登录或发码接口。 |
| 优先调度 | `GET/PUT /admin/priority-scheduling/config` 随完整配置读写 `performance_scope`。新配置默认 `model`，`account` 使用账号统计。旧版缺失时省略。模型性能跨分组，质量按账号统计。分析和快照按结果中的范围展示。 |
| 请求失败切换 | `GET/PUT /admin/settings/request-failover` 只发改动。默认关闭，普通和高思考等待各为 5 至 1800 秒，高思考不得更短。`max_timeout_switches` 取 0 到 5，0 仅关闭超时切换。保存前后均 GET，结果不明时只读核对。 |
| 服务商共享并发 | `/admin/providers` 读到 `max_concurrency` 并确认 `GET /admin/providers/usage?ids=…` 后启用。读 `null` 表示不限，写 `0` 解除上限，省略保留。汇总 `in_use` 为 `null` 表示未知。`POST /admin/providers/{id}/accounts` 逐条核对 `index`，仅重试明确失败项。`DELETE …/accounts/{account_id}` 的 `removed` 返回账号 ID。 |
| 供应商管理 | `GET/PUT /admin/settings` 的 `paofu_ops_enabled` 是菜单偏好，角色授权独立检查。旧版缺失保留基础管理。`GET /admin/suppliers` 的默认结算率为 `null` 表示未设置，0 仍可自动审批。`/admin/supplier-board` 返回分组及未入组账号。邀请链接按需读取，重置要求二次验证。 |
| 自动入组 | `/admin/supplier-settings` 返回 `rules` 和 `overrides`，控制台读写完整规则，包括空前缀 `model_pattern`。空覆盖数组明确禁止自动入组。PUT 要求二次验证，整体替换后立即重评，返回 204，再 GET 核对。后端暂无版本锁，避免两人同时改同一份规则。 |
| 供应商自助 | `GET /supplier/accounts` 优先使用可选 `supports_batch_import`。上游未提供该位时，只识别已核对的公开版本 `2.32.6` 及对应 Ritel 补丁号。未知版本保留单条导入。`POST /supplier/accounts` 单条直接提交对象，批量 `items` 最多 100 条，整批事务，201 回执与请求形状对应。按真实审批和调度状态展示，不自动重发。 |

制品与目标仓的契约文件逐字节比对。保留 `1.1.0` 的目标仓继续搭配原 F 包。切换至 `1.2.0` 时先同步契约源、生成器和生成类型，再对真实合流提交复验。配对通过仅代表已执行的检查通过。

## 既有支付和实时指标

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

- 生成器处理已登记的基本类型、可空标量、枚举、数组和对象引用，覆盖切换规则、性能范围、共享成员、逐条处理结果、邀请和供应商回执。`SystemSettings` 与 `UpdateSettingsRequest` 继承生成的零售字段，`dashboard.ts` 复用并导出 `DashboardRealtimeMetrics`。数值范围和格式由契约及服务端校验。`--check` 只比较生成结果，文件缺失或过期会返回非零退出码。
- [Go 契约测试](../backend/internal/handler/admin/ritel_console_contract_test.go) 按操作从文档编译请求与响应 schema，复用内存设置夹具，检查 HTTP 响应、写入后回读和可选字段。使用 `-count=1` 保证只改仓库根目录的契约也会执行测试。
- [控制台行为测试](../ritel-console/src/api/admin/__tests__/consoleContract.spec.ts) 用本地适配器替代网络，核对实际请求路径、方法、JSON、解包后的缺失值、取消结果、退款参数、独立切换设置、调度快照、共享账号和两种供应商回执。运行上述命令只需要已有的 Go 模块缓存和 `ritel-console` 本地依赖。
