# Ritel 双机开发、上游同步和组合发布

两台机器共用 `RitelDevs/sub2api` 的 `main`。Windows + WSL 主责后端、上游和日常部署，Mac 主责 `ritel-console/`、交互和前端适配。双方都能改契约。一个任务一个短期分支，尽早合流。`frontend/` 原样保留 Ranxi 代码，只用于上游同步和本机对照。Ritel 的构建、品牌分发和验收始终使用自研控制台。

## 第一次接手，先保住本地工作

在原检出执行以下只读检查。旧路径下可能还有未提交的 Ritel 页面。

```sh
git status -sb
git worktree list
git remote -v
git log --oneline --branches --not --remotes=origin -15
git diff --stat
git diff --cached --stat
```

1. 有本地修改时先在原目录创建独立保全分支，按文件核对后只提交属于本次任务的内容。未跟踪文件另行检查。不要把 `.env`、用户数据或凭据加入提交。也可以原地保留全部工作，另开干净检出进行集成。
2. 取得双方确认的候选后，在干净目录基于它开短期集成分支。检查 `git log --left-right --cherry-pick --oneline HEAD...保全分支`，只搬运尚未包含的业务提交。跨越目录切换的旧 `frontend/` 改动按意图迁到 `ritel-console/`，不要把旧目录整体还原。保留原分支直到核对通过。
3. 发布准备阶段重新核对 `git ls-remote origin refs/heads/main`，确认没有遗漏另一台机器的修复。远端只能反映已推送部分。没有拿到的本地更改仍列作未整合。

## 每日检查 Ranxi

在仓根用 Python 3.9+ 和支持 `git switch`、`fetch --atomic` 的 Git。WSL 建议在 Linux 文件系统中检出。需要完整提交历史。新检出没有 `upstream` 时，先运行 `git remote add upstream https://github.com/ranxi2001/sub2api.git`。已有远端先核对，不能把 `official` 当作业务上游。

```sh
./ritel upstream check
./ritel backlog
```

`check` 检查[版本锁](../tools/ranxi.lock.json)、提交祖先、原版目录树、未提交的镜像变化和活动工作流。联网时核实锁定标签与远端一致，解析附注标签，按数字选稳定版，确认位于 `production` 历史中。仅缓存到 `refs/ritel/ranxi/`，不改工作区、分支、普通标签和 `FETCH_HEAD`。`--offline` 仅检查本地版本。命令本身不安装定时任务。

以下用 `v2.32.6` 举例，每轮先固定目标。紧急修复可单独检查具体提交，按需移植最小业务改动并记录来源。下一次正式合流时检查重复，避免提前改动镜像和版本锁。

```sh
./ritel upstream report v2.32.6
./ritel upstream report v2.32.6 --json > ../ranxi-v2.32.6.json
./ritel upstream sync v2.32.6
```

`report [BASE] TARGET` 只比较本地提交。省略 `BASE` 时从锁定版本开始。清单是审查线索，不能自动判定功能等价。对照请求、响应、权限、迁移、开关、页面入口和实际服务装配。把需保留的工作记到[适配清单](console-backlog.md)，每项写明优先级、版本、验收条件和处理结果。

`sync` 从当前干净的 HEAD 建立同级目录 `<仓名>-ranxi-<版本>` 和 `sync/ranxi-<版本>`，在新目录执行非快进、未提交的合并。省略版本时选择最新稳定版。离线演练用 `sync --offline v2.32.6`，需先在线检查过该版本。重复目标已锁定时直接结束。已有分支或目录保留现场，不强制覆盖。上游改到自研专属目录或工具时停止，单独审查范围。

### 只在新候选目录操作

- 打开命令打印的适配报告，保存在候选的 Git 管理目录。冲突时命令返回非零，查看 `git status -sb`、`git diff --name-only --diff-filter=U` 和 `git diff --cached --stat`。有合并在进行时可用 `git merge --abort` 取消本次合并，候选目录与分支仍保留。
- 按业务逐块解决。对照 `git diff <旧锁提交> HEAD -- <文件>` 和 `git diff <旧锁提交> MERGE_HEAD -- <文件>`。检查网关重试与计费、权限、分站定价、中央账号、迁移和可选服务。禁止整目录选一侧。Ent 和 Wire 解决输入后重建。新增或修改的工作流移至 `.github/workflow-archive/ranxi-<版本>/`，核对原样归档，任何活动入口都阻止合流。
- 工具只在镜像与目标完全一致时暂存新锁。提交前核对 `git diff --cached --exit-code MERGE_HEAD -- frontend`、`git diff --cached --exit-code HEAD -- ritel-console`、`git diff --cached --check` 和 `git ls-files -- .github/workflows`。确认无未解决项后，人工提交本地合并。前端适配另做提交。

```sh
./ritel upstream audit HEAD^1 --verbose
./ritel upstream check --offline
./ritel verify backend
./ritel verify compatibility
```

`audit` 读取已提交的合并。参数为合并前的 Ritel 提交和可选的合并结果，若已有后续提交，显式传入两个 SHA。`lost-*`、活动工作流、镜像错位和自研目录变化会失败。逐项检查 `both-*`，文件级比较无法证明局部逻辑完整。确认没有未提交内容后再运行 `make -C backend verify-generated`。完整步骤见 [TESTING.md](../TESTING.md)。

### 原版仅在本机对照

需要对照时使用独立检出，按 `frontend/package.json` 与锁文件准备原版依赖。`./ritel upstream preview` 仅监听 `127.0.0.1:3011`，代理本机 `127.0.0.1:8080`，只接隔离数据。原版静态构建必须显式使用 `pnpm --dir frontend run build --outDir dist`，上游默认输出可能覆盖 Go 嵌入目录。原版不开放线上入口。

## 前端制品交接与回滚

控制台变化走 [Ritel 设计规范](../ritel-console/DESIGN.md)。使用 `site-navigation/tools/sync-design.mjs --check` 验证共享偏好，生成[契约类型](../contracts/README.md)并检查行为。后端先兼容旧客户端，前端再按能力开启新入口。删除字段前先覆盖旧制品并验证迁移。缺失、`null`、`0` 和 `false` 按各字段协议处理。

**Mac** 在干净检出执行。以下版本号取当前源码提交，输出应选尚不存在的目录。依赖已就绪时可加 `--offline`。

```sh
./ritel verify console
./ritel verify compatibility
F="F-$(git rev-parse --short=9 HEAD)"
./ritel build --console-only --version "$F" --output "$HOME/ritel-artifacts/$F"
tar -C "$HOME/ritel-artifacts/$F" -czf "$HOME/ritel-artifacts/$F.tar.gz" console.json dist
```

同时交付压缩包和来自可信渠道的 `console.json` SHA-256。验收保留来源提交、浏览器结果和版本。只传静态文件不足以复用。摘要用于发现损坏，不能证明作者身份。不要把制品、私有运行配置或凭据提交到 Git。

**Windows + WSL** 在干净的后端目标提交解包。用实际收到的版本替换示例值，先将 `sha256sum` 结果与发送端回执核对。可在没有前端源码、Node 和 pnpm 的检出里复用制品。保留 `backend/`、`contracts/`、`tools/`、`deploy/` 及根文件。

```sh
F=F-3d3b85036  # 示例，替换为收到的制品版本
DIR="$HOME/ritel-artifacts/$F"
mkdir -p "$HOME/ritel-artifacts" && mkdir "$DIR" && tar -xzf "$DIR.tar.gz" -C "$DIR"
sha256sum "$DIR/console.json"
./ritel verify compatibility --console "$DIR"
./ritel build --console "$DIR" --offline --arch amd64
```

组合构建会替换本检出的 `backend/internal/web/dist`，在宿主机测试嵌入层，生成选定架构的 Linux 程序、资源和 `manifest.json`。保持统一账号和 Dash 域名一致。契约摘要采用严格相等，连兼容新增或文档改动也需重新出前端制品。目前只覆盖已登记的接口，还要对高风险路径做实际联调。更多参数见[构建手册](../deploy/BUILDING.md)。

**放行**  现有登录、结算、权限或核心流程异常时停止。未适配的新能力可关闭后独立发布后端。首批按 `sub2api → site-navigation → ritel-account` 逐站核对。发布前单独确认，保留已验证的上一套程序、资源、清单与数据库恢复方案。需要快速恢复时优先回退到上一个已验证的整体包。只回退一端的源码版本时，选定另一端制品重新配对、测试并编译。数据库迁移单独评估可逆性。当前仍由 Go 嵌入前端，切换静态资源免重启属于后续阶段。

## 历史基线

迁移前的合流仅用历史命令 `python3 tools/audit_upstream_merge.py 600b449d3 v2.32.5 fbee83acc --frontend 791cff1dd --ports tools/ranxi-v2.32.5-ports.json` 复查。旧迁移表不能用于双目录提交。原工作树中的统计导出取自 `3b2600b77`、`04a9f7ae5`，退订只取 `fb705c113`。不要再次合入旧分支历史。
