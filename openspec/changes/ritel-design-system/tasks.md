# Ritel 设计系统：执行清单

原因和规则见 [design.md](design.md)。做完一项勾一项，和代码一起提交。

## 每个阶段都这样做

1. 阶段 0 在 `redesign/brand-2027` 上做，从阶段 1 起每次从最新的 `main` 开分支。一件事一个提交，机械改写和手工修改分开。
2. 从仓库根目录进入 `ritel-console/` 依次执行以下检查，任何一项失败都先修好。`frontend/` 是上游只读镜像。

   ```bash
   cd ritel-console
   pnpm run verify:local
   pnpm exec vitest run
   pnpm build
   node scripts/verify-responsive-console.mjs dist
   ```

   最后一条和 `dev/shot.mjs` 需要 Playwright。把环境变量 `PLAYWRIGHT_MODULE` 指向本机已有的 playwright 模块，不要加进 `package.json`。
3. 涉及外观时，改之前和改之后各跑一次全页面截图（宽 1440 和 390，浅色和深色），逐页对比。用法见 [ritel-console/DESIGN.md](../../../ritel-console/DESIGN.md#逐页验收)。
4. 不删断言、不加豁免、不放宽 `page-debt.json` 来换取通过。类名改名后，把测试里的旧类名换成新类名，这不算删断言。
5. 批量改写用脚本完成，不要派子代理逐个文件改。
6. 推送、开 PR 和合并由仓库所有者决定。

## 本轮验收门禁

GitHub Actions 只保留为历史资料，不作为当前候选的通过依据。发布前必须在本机完成前端类型检查、ESLint、架构与设计检查、全量 Vitest、生产构建、三语响应式检查、Go 测试、-race、go vet、go build ./cmd/server、嵌入前端构建和真实浏览器联调。

响应式检查使用 `pnpm build` 默认生成的 `ritel-console/dist/`。验证 Go 嵌入时，回到仓库根目录运行 `make build-frontend` 写入 `backend/internal/web/dist/`，再运行 `make -C backend build-embedded`。制品复用和验收流程见 [Ritel 合并与验收](../../../docs/RITEL_MERGE.md)。

## 阶段 0：收口并合进主干

- [x] 0.1 `CNProviderQuotaCell.spec.ts` 补一条：额度查询请求被拒绝时显示错误信息，保留已有数据，可以再次查询。这是测试精简后唯一值得补回的缺口。
- [x] 0.2 给真实的 `isTotp2FARequired` 补一条「需要两步验证」的测试，现有测试都把它模拟掉了。
- [x] 0.3 清理对已删测试的引用：`docs/OKX_UID_PAYMENT.md` 第 67 行。删除 `.github/scripts/` 里已停用的 `pr1050-acceptance.py`、`upstream-v0222-acceptance.py` 和同名 `.json`。`docs/verification/` 和 `retired-workflows-*.json` 是历史记录，不动。
- [x] 0.4 将 `origin/main` 整合到改版分支，基线为 `3b5bf7db6`。保留主干新增功能，界面使用改版分支的结构。
- [x] 0.5 核对 Codex 窗口参考价、周用量估算编辑、用量账单及其他主干新增界面。已在桌面和手机模拟环境检查简中、繁中及英文交互。
- [x] 0.6 本地验收通过。前端检查、784 个测试文件（9,412 条通过，34 条跳过）、生产构建、三语响应式验证、122 个场景的 488 组前后截图对比、Go 嵌入构建与网页测试、工单服务及接口测试均已完成。浏览器使用本地模拟数据。
- [x] 0.7 所有者已确认推送改版分支并向 `main` 开 PR，在 PR 内提醒协作者重新对齐前端分支。本机验收通过并经确认后合并，再从更新后的 `main` 开始下一阶段。

完成标准：`main` 上就是新界面，之后的阶段都从 `main` 开始。

## 阶段 1：颜色和圆角只用语义名

- [ ] 1.1 截图留底。
- [ ] 1.2 整理 `tokens.css`：统一命名，按 design.md 的表补四个颜色变量和 `radius-panel`，删重复的橙色和旧别名。删别名前搜索 `--theme-` 和 `--console-` 的所有出现，包括 `utils/chartTheme.ts` 里的字符串，它要改读 `--ritel-text-muted`、`--ritel-line`、`--ritel-surface-2`、`--ritel-text`。
- [ ] 1.3 新增 `dev/checks/legacyColors.mjs`（一张映射表，外加「找出」和「改写」两个函数），接入 `run.mjs` 和 `--fix`。扫描范围是 `.vue`、`.css`、`.ts`，排除测试和 `__fixtures__`。测试写进 `designContracts.spec.ts`：每条映射一行，加上变体前缀、透明度、绑定类名、`.ts` 映射、`@apply`、悬停撞名的例子。
- [ ] 1.4 Tailwind 先同时提供新旧两套名字，运行 `--fix`。同一提交里更新 7 个测试文件的旧类名，包括「不应包含某类名」的断言，否则它们会永远通过。
- [ ] 1.5 人工处理剩下的约 54 处和悬停撞名。集中在 `UpstreamBillingRateCell.vue`、`utils/platformColors.ts`、`MonitorPrimaryModelCell.vue`、`monitorV3.ts`、`latencyHealth.ts`。`bg-X-container text-X-deep` 成对出现时换成 `badge-*` 或 `StatusBadge`。
- [ ] 1.6 换掉其余旧写法：
  - `[var(--ritel-*)]` 和手写圆角，换成语义类名。
  - `theme('colors.*')` 共 13 行，在 `NavigationProgress.vue`、`MonitorTimeline.vue`、`channel-monitor-v2/health.css`，不换会让构建失败。
  - `rgb(var(--ritel-red-*))`，在 `style.css`、`Toast.vue`、`LotteryView.vue`、`RedeemView.vue`。实心删除按钮用 `danger-fill`，其余用 `danger-*`。
- [ ] 1.7 删除 Tailwind 的全部色阶和 RGB 变量，把旧颜色类、旧别名、`dark:` 颜色类和可替换的手写圆角设为检查错误。
- [ ] 1.8 对比截图，浅色和深色同样仔细。重点看徽章、提示块、图表、悬停状态和确认删除弹窗。

完成标准：`dark:` 颜色类和色阶类为 0，检查能拦住新写的旧类名。

> 审美检查点：把有差异的页面截图交给所有者或更强的模型看一遍再合并。

## 阶段 2：`@ritel/design`

- [ ] 2.1 建 workspace 和空包，同步这些地方：
  - `Dockerfile`、`deploy/Dockerfile` 在安装依赖前复制 `ritel-console/pnpm-workspace.yaml` 和 `ritel-console/packages/`。`.dockerignore` 加 `**/node_modules/`。
  - `vitest.config.ts` 的测试和覆盖率范围、Tailwind 的 `content`、`tsconfig`、ESLint 范围。
  - `run.mjs`、`check-css-vars.mjs`、`architecture.mjs` 的扫描目录。
  - 根 `.gitignore` 会忽略 `scripts/`、`tests/`、`build/` 目录和 `AGENTS.md`、`vite.config.js`，包里不用这些名字。提交前看一眼 `git status --ignored`。
- [ ] 2.2 变量写成 DTCG，用 Style Dictionary 5 生成 `tokens.css`。首次生成必须和现有变量逐个相等。
- [ ] 2.3 移动样式、字体、形状和 Tailwind 预设。同时改 `vite.config.ts` 的 `brandStylesheet()`，它写死了 `src/brand` 和三个文件名，要加上 `derived.css`。构建后确认输出的品牌样式里有 `--ritel-primary-hover` 和 `--ritel-spring-fast`。
- [ ] 2.4 按 design.md 的表断开三处应用依赖，单独提交。
- [ ] 2.5 用 `git mv` 移动组件、组合函数和它们的测试，用脚本改写全部导入和 `vi.mock` 路径（约 2000 处导入，757 个文件）。只改路径，不夹带其他修改。同步 `design.mjs` 里写死的组件路径、`architectureRules.mjs` 的路径规则、`Makefile` 的测试清单。移动前后测试文件数和用例数必须相同。移动前确认没有大的前端 PR 正在进行。
- [ ] 2.6 移动组件文案，应用语言文件改为展开包里的文案。
- [ ] 2.7 加上「包不能引用应用代码」的检查。
- [ ] 2.8 对比构建产物：首屏 JS 和 CSS 不变大。

完成标准：应用只从包里取通用组件，外观和体积不变。

## 阶段 3：Storybook 和页面模板

- [ ] 3.1 在 `ritel-console/` 安装 `storybook`、`@storybook/vue3-vite`、`@storybook/addon-docs`、`@storybook/addon-a11y`，版本 `~10.6.11`。使用独立的 Vite 配置，不要复用应用的 `vite.config.ts`。工具栏可切换深浅色和三种语言，并注册一个空路由。安装后在本机用[依赖检查脚本](../../../tools/check_pnpm_audit_exceptions.py)核对控制台的 `pnpm audit` 结果与[例外清单](../../../.github/audit-exceptions.yml)。
- [ ] 3.2 基础页：颜色、字体、圆角、间距、动效、形状，直接从变量文件生成，不手抄。
- [ ] 3.3 每个组件一个 story 文件，覆盖默认、禁用、加载、错误、空、长文本。一个测试文件用 `composeStories` 遍历所有 story，确认都能渲染且没有报错。
- [ ] 3.4 五个页面模板：列表、详情、设置、总览、登录。每个都有加载、空、出错、手机状态。
- [ ] 3.5 将 [ritel-console/DESIGN.md](../../../ritel-console/DESIGN.md) 迁入包的 `README.md`，先写「新页面怎么做」五步，再写规则。更新 [ritel-console/AGENTS.md](../../../ritel-console/AGENTS.md) 中的链接。
- [ ] 3.6 验证：用列表模板重写 `views/admin/RequestCaptureView.vue`（240 行，目前没用统一的列表布局）。功能和测试不变，页面里不出现自定义颜色和样式块。写的过程中缺什么，就补进模板或组件。
- [ ] 3.7 本机检查增加 Storybook 构建。

完成标准：3.6 的页面只有数据、列定义和文案。

> 审美检查点：五个模板的截图。

## 阶段 4：拆账号弹窗

`EditAccountModal.vue` 最近三周被改了 31 次，所以每一小步单独合并，不攒大分支。动手前通读 design.md 的「必须保持的行为」。

- [ ] 4.1 安全网：新增 `accountPayloads.spec.ts`，在旧代码上记录完整请求体，之后每一步都不能改预期值。
  - 新建：每个平台和类型的最少输入，加上每条授权和导入路径。
  - 编辑：每个平台和类型「打开后直接保存」和「改一个字段后保存」，加上观察员、影子账号、切换平台、被 403 停用的 BPS。
  - 批量：每个可勾选字段的开和关。
  - 「必须保持的行为」每条至少对应一行。
- [ ] 4.2 新建：先移出「建账号并绑定渠道」的公共函数，再移出 `GeminiHelpDialog`、授权步骤界面和五个供应商的授权逻辑。
- [ ] 4.3 编辑：移出 OpenCode 用量、Grok 诊断、Grok 媒体资格三块独立面板。
- [ ] 4.4 按主题抽取 `draft/`，一个主题一个提交，按 design.md 的适用范围表替换。顺序：`cost`、`scheduling`、`autoReset`、`upstreamBilling`、`vertex`、`antigravity`、`grokRuntime`、`multiProtocol`、`openaiRuntime`、`excelBPS`。
- [ ] 4.5 抽出 `buildCreateRequest` 和 `buildUpdateRequest`，弹窗里的 `handleSubmit` 只剩校验提示和发请求。
- [ ] 4.6 模板按供应商拆成面板，新建和编辑共用。
- [ ] 4.7 批量：勾选状态、重置和 `buildUpdatePayload` 移到 `features/account-form/`，模板按字段组拆成面板。
- [ ] 4.8 把只检查请求体的弹窗测试改成针对纯函数的表格，弹窗测试只留真实交互：填写、提交、失败重试、换账号、关闭。
- [ ] 4.9 三个弹窗都低于 700 行，删除 `page-debt.json` 里的三条登记。

完成标准：加一个账号字段只改一个 `draft` 文件和一个面板。
