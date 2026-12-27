# 控制台适配清单

运行 `python3 tools/ritel_upstream_report.py BASE TARGET` 后，人工挑选需要跟踪的事项。已验只覆盖记录中的检查范围。待适配包含待核对项，不代表已确认缺陷。忽略须注明理由。

| 状态 | Ranxi 版本 | 上游来源 | Ritel 处理与证据 |
| --- | --- | --- | --- |
| 已验 | v2.32.3 → v2.32.5 | `frontend/src/api/admin/settings.ts:854,1244` | 已核对 `1db2e63a5` 的 `ritel-console/src/api/admin/settings.ts:873,1283`，读取和更新类型均声明 `api_key_group_failover_enabled`。仅验类型声明。 |
| 待适配 | v2.32.3 → v2.32.5 | `backend/internal/server/router.go:167–177`、`frontend/src/router/index.ts:226` | 供应商入口已存在。待用隔离环境核对服务装配、供应商访问和普通用户拒绝行为。 |
| 忽略 | v2.32.3 → v2.32.5 | `.github/scripts/video-task-screenshots.mjs:42–50` | 仅为上游截图脚本补虚拟模块，本地控制台不移植这段模拟逻辑。 |
