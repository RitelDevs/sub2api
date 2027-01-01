# Ritel.SI 控制台接口契约

[console.openapi.json](console.openapi.json) 使用 OpenAPI 3.1。`1.3.0` 共登记 32 个操作，仅约束本项目使用的字段。路径含 `/api/v1`，调用 `apiClient` 时省略前缀。有 `code` 的成功响应由客户端解包，供应商接口直接返回 JSON 或空响应。

## 大肥鱼托管收银

默认构建不显示托管渠道或管理入口，不声明托管能力。仅用 `vite build --mode dfy-preview` 构建本地联调版，配合模拟 API 与模拟收银页验证。本契约不提供收款授权，主线后端尚未实现该渠道。

联调版在 `GET /payment/checkout-info` 和该方式的报价、建单请求中使用单值查询参数 `dfy_checkout=v1`。旧端不声明时，后端必须隐藏该方式并拒绝它的报价与建单。其他付款方式的请求不加该参数。此标记仅做版本协商，不能代替授权。

`GET /payment/checkout-info` 按登录人和设备裁剪。桌面浏览器仅在支付开启、余额可用且 `methods.dfy_checkout.payment_type` 同名、币种 CNY、`available` 省略或为 true 时提供手选项。后台仍须独立验证本人资格。服务商类型及唯一支持方式均为 `dfy_checkout`。实例初始关闭，使用独立站间密钥，编辑留空保留原值。官方微信和格律的配置独立。

仅为无券余额充值提交一次 `POST /payment/orders`，零售定价先按同一方式报价并交回已确认的 `quote_token`。本站金额沿用原接口的十进制单位，实付人民币精确到分。首张有效待付回执可在独立窗口打开收银台，片段须为 42 位 base64url 字符加短横线，仅在首次导航时追加 `!pay`，接收页立即移除片段。响应禁止缓存，历史、查询、日志及分享不得包含票据。异常只按本站订单 ID 查本人原单，无法确定 ID 则查看订单列表。以 `COMPLETED` 为到账依据。停新后保留核单，迟到或退款异常需人工核实。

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

- 生成器处理已登记的基本类型、枚举和扁平对象，覆盖切换规则、性能范围、共享成员、逐条处理结果、邀请和供应商回执。`SystemSettings` 与 `UpdateSettingsRequest` 继承生成的零售字段，`dashboard.ts` 复用并导出 `DashboardRealtimeMetrics`。数值范围和格式由契约及服务端校验。`--check` 只比较生成结果，文件缺失或过期会返回非零退出码。
- [Go 契约测试](../backend/internal/handler/admin/ritel_console_contract_test.go) 按操作从文档编译请求与响应 schema，复用内存设置夹具，检查 HTTP 响应、写入后回读和可选字段。使用 `-count=1` 保证只改仓库根目录的契约也会执行测试。
- [控制台行为测试](../ritel-console/src/api/admin/__tests__/consoleContract.spec.ts) 用本地适配器替代网络，核对实际请求路径、方法、JSON、解包后的缺失值、取消结果、退款参数、独立切换设置、调度快照、共享账号和两种供应商回执。运行上述命令只需要已有的 Go 模块缓存和 `ritel-console` 本地依赖。
