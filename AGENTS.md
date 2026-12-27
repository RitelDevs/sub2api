# Ritel.SI 维护入口

- 这是 `RitelDevs/sub2api`。主干 `origin/main`，业务上游 `upstream` 为 `ranxi2001/sub2api` 的 `production`。`official` 和 Go 模块名里的 `Wei-Shaw` 仅表示原项目来源。合并前核对 URL、标签指向的提交和共同祖先。
- 先看 [TESTING.md](TESTING.md) 与[上游合并步骤](docs/RITEL_MERGE.md)。接入、定价和代理术语见[词汇表](GLOSSARY.md)。使用本机验证，保持 `.github/workflows/` 无活动入口。不要把合流、推送和部署连成一次操作。
- 修改控制台要读 [frontend/AGENTS.md](frontend/AGENTS.md)。共享偏好源文件在同级仓 `site-navigation/shared/preferences.js`，控制台副本运行时独立可用。
- 保留 Ritel 网关续接与部分输出保护、计费及分站边界、中央账号、统计和蓝绿排空。检查供应商等可选依赖的实际装配，避免只验证路由源码。Ent 和 Wire 从源码再生成，已执行的历史迁移不重写。
- 当前两个关联工作树用于保留导出统计与退订页原始实现。确认前不要移除或把退订分支的历史合入主干。
