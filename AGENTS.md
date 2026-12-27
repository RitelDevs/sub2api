# Ritel.SI 维护入口

这是 `RitelDevs/sub2api`。进入工作区先看 `git status -sb`、`git worktree list`、[本地验证](TESTING.md)和[双机协作与合流](docs/RITEL_MERGE.md)。从两台电脑都能取得的 `origin/main` 开短期分支。保留未推送提交及未提交的工作，不对现有工作区执行覆盖式同步。

| 目录 | 日常维护 | 修改原则 |
| --- | --- | --- |
| `backend/`、`ops/`、`deploy/` | Windows + WSL 主责 | 吸收 Ranxi 业务能力，保留 Ritel 修复。部署需要单独确认。 |
| `frontend/` | 上游原版镜像 | 仅由 Ranxi 同步更新。不要修文件、格式化、分发品牌资产或用来构建 Ritel。 |
| `ritel-console/` | Mac 主责 | 唯一的 Ritel 控制台。先读 [AGENTS.md](ritel-console/AGENTS.md)。按产品需求适配上游功能，沿用 Ritel 布局、组件和三语。 |
| `contracts/` | 双方 | 先核对 [OpenAPI 和行为契约](contracts/README.md)。修改生成源并重新生成类型。兼容性变更附实际请求和回读验证。 |

- 业务上游 `upstream` 固定为 `ranxi2001/sub2api` 的 `production`。`official` 和 Go 模块名里的 `Wei-Shaw` 仅表示原项目来源。每日检查 `./ritel upstream check`，优先正式版。合并、推送、部署分别处理。保持 `.github/workflows/` 无活动入口，仅本机验收。
- 按影响运行 `./ritel verify backend`、`./ritel verify console`、`./ritel verify compatibility`。发布时用 `./ritel build` 或复用已验收的 `./ritel build --console DIR`。记录两个提交和制品摘要，不把已有 `dist/` 当作验收证据。新能力默认关闭或按能力显示。计费、权限、已有功能和接口兼容性问题阻止放行。更新[适配清单](docs/console-backlog.md)。
- 接入、定价和代理术语见[词汇表](GLOSSARY.md)。主题和语言偏好由同级仓 `site-navigation/shared/preferences.js` 分发，各站保留独立副本。保留网关续接、部分输出保护、计费及分站边界、中央账号、统计和蓝绿排空。核实可选依赖的实际装配。Ent 和 Wire 从源码生成，已执行的历史迁移不重写。
- 两个旧关联工作树保留导出统计与退订页原始实现。未经确认不要移除，退订只取已指定的独立提交，不合入原分支历史。
