# Ritel 设计系统：方案

[执行清单](tasks.md)。数字统计于 2026-12-23，基于 `redesign/brand-2027` 分支的 `2511e0570`。

## 目标

Ritel 控制台的前端路径以 [ritel-console/](../../../ritel-console/) 为基准。`frontend/` 是 Ranxi 上游只读镜像。

以后写任何前端页面，装上 `@ritel/design`，挑一个页面模板，填数据和文案就能完成。风格由变量、组件和自动检查保证，不靠模仿旧页面。

## 现状

- 品牌重设计、废代码清理、测试精简已在分支上提交，未推送。全量 757 个测试文件、8972 条通过。
- 主干很活跃：最近三周每周 80 到 157 个前端提交。分支改了 2702 个文件，落后主干 3 个提交时已有 3 个文件冲突。
- 旧样式：1783 处 `dark:`，约 2500 处带色阶的颜色类，1034 处 `[var(--ritel-*)]`，532 处手写圆角。
- 账号的新建、编辑、批量编辑弹窗共 8902 行。「读取」和「写入」分开的纯函数已用在十几个模块，仍有约一半字段留在弹窗里。

## 决定

### 1. 先合进主干，再继续改

后面每个阶段都会改几百个文件。分支留得越久，冲突越多。阶段 0 在现有的 `redesign/brand-2027` 上收尾并合并，之后每个阶段从最新的 `main` 开新分支，单独合并，合完再开始下一个。

### 2. 不升级 Vitest

旧计划升到 Vitest 3，是为了 Storybook 的测试插件。查证后发现该插件（10.6 全系列）要求 Vitest 4 以上，Vitest 4 又要求 Vite 6 以上，而生产构建依赖 Vite 5 的内部模块（`vite.config.ts` 的 `ritel-resumable-preload`）。升到 3 得不到好处。

改为：Storybook 锁定 10.6.x（支持 Vite 5、TypeScript 4.9 以上），story 用 `composeStories` 在现有的 Vitest 和 jsdom 里跑。Storybook 11 要求 Vite 6.3 和 TypeScript 5.9，不要装。工具链整体升级另立任务。

### 3. 颜色只有一套语义名

Tailwind 的 `theme.colors` 用覆盖，不用 `extend`。色阶删除后，旧类名不会产生样式，检查也会报错。

| 用途 | 类名 |
| --- | --- |
| 文字 | `ink`、`ink-muted` |
| 底色 | `paper`（页面）、`surface`、`surface-2`、`surface-3`、`surface-4` |
| 线 | `line` |
| 主色 | `primary`、`primary-mid`、`primary-container`、`on-primary`、`on-primary-container` |
| 危险 | `danger`、`danger-mid`、`danger-container`、`on-danger-container`、`danger-fill`、`on-danger-fill` |
| 色调 | `leaf`、`gold`、`orange`、`blue`、`sky`、`violet`、`teal`、`rose`、`indigo`、`lime`、`stone`，各带 `-deep`、`-mid`、`-container` 和 `on-*-container` |
| 新功能圆点 | `dot` |
| 保留 | `transparent`、`current`、`inherit`、`black`、`white` |

颜色统一定义成下面的形式，`bg-leaf-container/40` 这类透明度写法照常可用（已在 Tailwind 3.4.19 验证），RGB 分量变量随之删除：

```js
const color = name => `color-mix(in srgb, var(--ritel-${name}) calc(<alpha-value> * 100%), transparent)`
```

新增的变量：

| 变量 | 浅色 | 深色 | 说明 |
| --- | --- | --- | --- |
| `blue-deep` | `#244E68` | `#A4D2F2` | 其他色调都有，蓝色缺 |
| `danger-mid` | `#FFBDB5` | `#96504A` | |
| `danger-fill` | `#BA1A1A` | `#BA1A1A` | 确认弹窗里的实心删除按钮。深色下 `primary` 和 `danger` 都是浅粉，用 `danger` 做底会认不出哪个是删除 |
| `on-danger-fill` | `#FFFBFF` | `#FFFBFF` | |

同时整理旧变量：`sky`、`lime`、`stone` 的 `-on-container` 改成 `on-*-container`。删除重复定义的第一组橙色，以及 `--theme-*`、`--console-*` 旧别名。这些别名除了 6 处 `var()`，还被 `utils/chartTheme.ts` 当字符串读取，漏改时图表会悄悄退回非品牌色。

### 4. 旧类名的替换规则

带 `dark:` 的颜色类全部删除，深色由变量负责。其余按下表，约 2460 处可自动替换，54 处要人工判断。

| 旧写法 | 新写法 |
| --- | --- |
| `gray`、`slate`、`zinc`、`neutral`、`stone`、`dark`、`accent` 文字 700 以上 | `text-ink` |
| 同上，文字 400 到 600 | `text-ink-muted` |
| 同上，背景 50、100、200 | `bg-surface-2`、`-3`、`-4` |
| 同上，边框、分隔线、描边 400 以下 | `*-line` |
| `bg-white` | `bg-surface` |
| 旧别名 `muted`、`highlighted`、`default`、`elevated` | `ink-muted`、`ink`、`surface`、`surface-2`（`text-muted` 有 314 处） |
| 旧别名 `brand-paper`、`brand-selected`、`brand-dot` | `paper`、`primary-container`、`dot` |
| 彩色文字 500 以上 | `text-<色调>-deep`，红色用 `text-danger`，主色用 `text-primary` |
| 彩色背景 50 | `bg-<色调>-container/50`，保持大块提示区的轻淡 |
| 彩色背景 100 | `bg-<色调>-container` |
| 彩色背景 200、300，彩色边框 300 以下 | `*-<色调>-mid` |
| 彩色背景 500 到 700，彩色边框 400 以上 | `*-<色调>` |
| `text-white`、彩色文字 400 以下、其余 | 人工判断。主色底上的字用 `text-on-primary` |
| `rounded-[14/18/20/22/26/36px]` | `rounded-control`、`field`、`tile`、`panel`、`menu`、`card` |
| `rounded-lg`、`xl`、`2xl`、`3xl` | `rounded-control`、`field`、`menu`、`card` |

- 色调对应：`red`→`danger`，`green`、`emerald`→`leaf`，`amber`、`yellow`→`gold`，`cyan`→`teal`，`purple`→`violet`，`pink`、`fuchsia`→`rose`，同名的不变。
- `stone` 和 `accent` 只有带数字时才算旧中性色。
- 同一元素的平时和悬停换成了同一个名字时，工具要列出来。处理方法：次要文字悬停用 `ink`，浅色块悬停用对应的 `-mid`，彩色文字悬停加下划线。
- 变量 `--ritel-radius-code` 改名为 `--ritel-radius-panel`，22px 主要用在内嵌面板上。

外观影响：浅色下约 45% 的用法会有轻微色差，深色下变化更多，因为半透明色阶换成了品牌色块。两种主题都要逐页看。

规则和修复共用一张表：`dev/checks/legacyColors.mjs`，处理 `.vue`、`.css` 和 `.ts`（很多颜色写在 `.ts` 的映射里），也检查 `theme('colors.*')`。`run.mjs` 报错时给出应换成什么，`run.mjs --fix` 直接改写。同事和上游的新代码会不断带入旧写法，所以它是长期工具，不是一次性脚本。

### 5. 设计包

设计包计划放在 `ritel-console/packages/design`，用 pnpm workspace 接入。

```text
packages/design/
  tokens/        base、light、dark 三个 DTCG 文件，唯一来源
  css/           tokens.css（生成并提交）、derived.css（color-mix 等）、shapes.css、fonts.css、公共样式
  tailwind.preset.js
  src/           components、composables、utils、messages（三语）
  templates/     list、detail、settings、overview、auth 五个页面骨架
  dev/           变量生成、设计检查和 --fix
  .storybook/
  README.md      由 DESIGN.md 迁入
```

- Style Dictionary 5 生成 `tokens.css`。颜色写十六进制字符串，不用 2025.10 版的颜色对象，它还没完整支持。浅色和深色各构建一次，合并成 `:root` 和 `:root.dark` 两段。变量名保持不变。`check:design` 重新生成并比对，防止手改产物。
- 导入写到文件：`@ritel/design/components/BaseDialog.vue`。不做总入口，避免把虚拟滚动等依赖带进首屏。
- 包不能引用 `@/`、store、接口和路由数据，由 `architectureRules.mjs` 检查。`vue`、`vue-router`、`vue-i18n` 等声明为 peer 依赖。
- 组件文案随包提供，键名保持 `common.*`、`pagination.*`、`dates.*`，应用的语言文件展开它们，不留两份。
- 只移动通用组件。带业务的（`GroupBadge`、`GroupSelector`、`ProxySelector`、`PlatformIcon`、`VersionBadge`、`AnnouncementBell`、`NewFeatureBadge`、`Toast`、`CopyableText` 等）留在 `src/components/common`。

移入的组件：`AppHeading` `AutoRefreshButton` `BaseDialog` `ColumnDrag` `ColumnSettings` `ConfirmDialog` `ConfirmationPrompt` `ConsoleTabs` `DataTable`（含 `table/`） `DateRangePicker` `DialogLoadError` `DocumentRows` `EmptyState` `FilterBar` `HelpTooltip` `InfiniteListSentinel` `Input` `LoadingRegion` `LoadingSpinner` `MoreActions` `Pagination` `RefreshButton` `SearchInput` `Select` `Skeleton` `StatusBadge` `SwitchField` `TableSortControl` `TableToolbarTarget` `TextArea` `ThemeSwitcher` `Toggle`，以及 `components/brand/*` 和 `Icon`。

移入的组合函数：`overlayLifecycle` `useAutoRefresh` `useConfirmation` `useDelayedLoading` `useDocumentRows` `useFloatingMenu` `useInfiniteList` `useKeyedDebouncedSearch` `usePersistedPageSize` `useSwipeSelect` `useTableColumns` `useTableSelection` `useTaskDialogs` `useTheme` `useThemeChartColors`，以及 `utils/floatingPanel`、`dateRange`、`tablePreferences`。

需要先断开的应用依赖：

| 模块 | 处理 |
| --- | --- |
| `tablePreferences`、`usePersistedPageSize` | 不再读 `window.__APP_CONFIG__`，由应用启动时传入页长配置 |
| `InfiniteListSentinel` | 不再引用 `@/i18n/consoleCopy`，文案放进包的 `messages` |
| `ColumnDrag` | `isChunkLoadFailure` 和 `InvalidModuleError` 移到包的 `utils/chunkLoad.ts`，应用反过来引用它 |

### 6. 账号弹窗

新模块放 `src/features/account-form/`，延续读取和写入分开的纯函数，写法以 `accountUpstreamFields.ts` 的 `readHeaders`、`writeHeaders` 为准。不引入新的表单框架，也不做包住全部字段的大上下文。

- `draft/<主题>.ts`：不引用 Vue、store 和接口。每个主题提供空值、读取、校验、写入。
- `buildCreateRequest(draft, context)`、`buildUpdateRequest(source, account, draft, context)`：返回请求体或错误文案键。`source` 是打开时的账号，`account` 是切换平台后的账号，`context` 带 `isObserver` 和可选分组。弹窗负责显示错误和发请求。
- `authorization/use<供应商>Authorization.ts`：新建弹窗第二步的授权和导入，共用同一个「建账号并绑定渠道」函数。

主题和适用范围。不给原来没有该字段的弹窗加字段。

| 主题 | 新建 | 编辑 | 批量 |
| --- | --- | --- | --- |
| `cost` 倍率 | 有 | 有，另有采购价和探测罚金 | 有 |
| `upstreamBilling` 探测、分组同步、倍率同步 | 有 | 有 | 只有探测开关 |
| `excelBPS` | 只有授权时的模型列表 | 有 | 有 |
| `openaiRuntime` Prism、SIWC、代理列表、Codex 图片工具、订阅档位、RPM、映射模式 | 已有的部分 | 有 | 已有的部分 |
| `scheduling` 停调阈值、白名单同步、国内线路自动调度、请求 ID 头 | 已有的部分 | 有 | 已有的部分 |
| `vertex`、`antigravity`、`multiProtocol`（国产供应商、OpenCode、Ollama、智谱团队） | 有 | 有 | 无 |
| `autoReset` 自动暂停和重置额度、`grokRuntime` | 无 | 有 | 无 |

#### 必须保持的行为

三种写入方式不同，不能合成一种：

- 新建从空对象开始。
- 编辑提交完整的 `extra` 和 `credentials`，以账号当前值为底。关闭等于删键，不认识的键原样保留。
- 批量是合并补丁，只含勾选的键。关闭要写明确的 `false`、`null`、`{}` 或 0，删键等于不更新。

编辑：

- 只有这六个键可以在未改动时省略，后端会用最新值补回：`cost_multiplier`、`cost_multiplier_auto_sync`、`image_purchase_prices`、`probe_penalty`、`model_whitelist_auto_sync`、`token_procurement_basis`（最后一个永远不写）。上游请求 ID 头不在其中，未改动也要留在 `extra` 里。
- `proxy_id`、`load_factor`、`expires_at` 为空时发送 0。只用于编辑和勾选了该项的批量。新建时 `proxy_id` 保持 `null`，导入路径不发送空的 `load_factor`。
- 观察员先删掉 `proxy_id`，再做空值转 0，顺序反了会清掉代理。
- 影子账号的凭据只发送模型映射。网关账号只发送白名单内的凭据。
- API Key 账号没改名称和备注时不发送它们，开启倍率同步时不发送 `rate_multiplier`。OpenAI OAuth 的状态没改时不发送 `status`。`platform` 只在切换时发送。
- 密钥留空表示不变，是否已有密钥看 `credentials_status`。
- 被 403 停用的 BPS 账号保留隐藏的路由选项。`codex_auto_reset_credit_state` 不写回。
- 回填期间（`syncingForm`）不触发模式和协议联动。OpenAI 设置在地址稳定后再读取。
- 保存成功后，Grok 媒体资格和自动 BPS 规则失败只提示警告。

新建：

- 账号建好后，同步模型和探测倍率失败只提示警告，不能报「创建失败」，否则用户会重复创建。
- 渠道绑定失败后重试，不再重复建账号（`pendingChannelCreations`）。
- 批量导入部分成功时通知列表刷新，弹窗保持打开并逐行显示错误，名称加 `#n`。
- 自动 BPS 规则只加给这次新建的账号，PAT 和 Agent Identity 导入跳过。
- 两步验证进行中不能关闭弹窗。授权期间代理变了，丢弃这次授权。

三个弹窗都要：换账号或关闭后，迟到的响应不改界面。

## 不做

升级 Vite、Vitest 或 TypeScript。引入上游 v0.2.31、v0.2.32。改动后端。把包发布给其他仓库（等第一个外部项目要用时再定渠道）。
