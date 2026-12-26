# 管理端统计与兑换码导出

以下路径共用 `/api/v1/admin` 前缀和现有管理员鉴权。JSON 字段均位于成功响应的 `data` 中，旧数值字段仍返回数字。接入时请先看可用性和样本数，缺少观测值时显示「暂无数据」，读取失败时显示「暂不可用」。

## `GET /dashboard/realtime`

全局或实时监控关闭时，`enabled=false`，跳过采样且不返回缓存中的观测值。监控开启时，每个进程对同一轮采样只发起一次聚合，结果最多复用 3 秒。`window_start` 和 `window_end` 给出最近 60 秒的左闭右开窗口。

| 字段 | 来源与单位 |
| --- | --- |
| `active_requests` | 采样时未删除账号占用的并发槽位总数，包含 Live 租约，排除排队请求。区域并发缓存无法提供全局实际占用时整项标为不可用，不把预留额度当成活跃请求。各批次分别观测，缺少任一账号的读数时整项不可用。 |
| `requests_per_minute` | 窗口内 Ops 的成功数加终态错误总数。无请求时为可用的 0。历史仪表盘 `rpm` 使用不同的五分钟平均口径。 |
| `average_response_time` | 窗口内用量记录的非空 `duration_ms` 平均值，单位为毫秒。 |
| `error_rate` | Ops 按 SLA 计入的错误数除以 SLA 请求数，取值 0～1。分母为零时无样本。 |

`availability` 按上表字段分别返回 `available`、`no_data` 或 `unavailable`。只有 `available` 表示数值可直接展示。顶层 `available` 表示至少一项查询成功，包含成功读到空集合的情况。`partial=true` 表示仅有部分查询成功。`/dashboard/stats` 和 `/dashboard/snapshot-v2` 继续使用原有历史聚合。

## `GET /groups/:id/stats`

`total_api_keys` 和 `active_api_keys` 对主分组及附加绑定去重，忽略软删除的密钥。活跃按 `status=active` 统计。`total_requests` 按保留期内 `usage_logs.group_id` 计数，`total_cost` 使用同一批记录的 `actual_cost`，与分组用量汇总口径一致。密钥移组或删除不会转移历史用量。请求数大于零、费用为零表示有免费用量。不存在或已删除的分组返回 404，简易模式返回 403。

## `GET /proxies/:id/stats`

`total_accounts` 和 `active_accounts` 统计当前配置，包含静态和按请求选择的代理，按账号去重。不存在或已删除的代理返回 404。

`request_window_start` 到 `request_window_end` 为最近一小时，按开始时间左闭右开。`total_requests` 只统计能明确归属到该代理最终出口的应用层 V2 追踪。一次操作即使发生重试也只计一次。缺少归属信息、被截断的追踪和边缘服务器记录不计入。追踪写入可能丢样，不能据此推算全站请求总量。

- `success_rate` 是 `successful_requests / success_rate_samples × 100`。分子为 `completed`，分母为已知终态，包括失败、中断、受限和客户端断开等。它衡量观测到的应用操作完成率，不能直接用于判断代理故障比例。
- `average_latency` 取整次操作的非负 `server_elapsed_ms` 均值，包含重试耗时。有效样本数为 `average_latency_samples`。
- `request_stats_status` 为 `observed` 时两项都完整，`partial` 时按各自样本数展示，`no_data` 表示没有可归属的记录，`unavailable` 表示诊断查询失败或超时。后两种情况仍返回有效的账号数。两项指标只有各自的样本数大于零时才能展示数值。

## `GET /redeem-codes/stats`

`total_codes` 和 `by_type` 统计余额、并发、订阅、邀请和历史 `trial` 码，排除管理员调账及通过 `payment_orders.recharge_code` 关联的支付履约码。`has_data` 表示该集合是否非空。`unused_codes` 是未使用且未过期的库存总量。`active_codes` 是其中满足实际使用前提的数量。余额码、并发码和邀请码可以直接使用。订阅码还需要绑定未删除的订阅分组，负数天数的订阅码需要存在未删除用户的对应订阅。历史 `trial` 记录保留在分类统计中，但不会计入可用数量。`expired_codes` 包含显式过期和已经到期的未用码。已使用和禁用码分别计入 `used_codes`、`disabled_codes`。

`total_value` 为集合内所有正值余额码的面额之和，`total_value_distributed` 仅累计其中已使用的部分。订阅天数、并发数量和负值扣减均不累加到分发金额。该金额不能当作支付实收。

## `GET /redeem-codes/export`

与列表共用 `type`、`status`、`search`、`sort_by` 和 `sort_order`。忽略 `page`、`page_size`，默认按 ID 倒序，其他排序字段并列时按 ID 同向排序。所有行来自单条查询，过期判定使用同一时刻。空集合返回表头。状态排序按页面展示状态计算。未用但已到期的记录按 `expired` 排序，列表和 CSV 使用同一时刻判断。搜索不会匹配已软删除用户的邮箱。列表和 CSV 保留原有记录范围，可能包含上述统计排除的内部记录。CSV 沿用原来的两位小数格式。

导出逐行读取并写入 `redeem_codes.csv`，慢速下载期间会占用数据库连接。写入开始前失败时返回 JSON 错误，开始后失败时中断下载。客户端应在完整接收后再保存文件，遇到流错误时丢弃残缺内容。
