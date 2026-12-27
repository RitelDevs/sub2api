# API.ritel.si 界面设计

品牌套件 2027 的落地。令牌在 `src/brand/`，公共样式在 `src/style.css` 和 `src/styles/`，图形组件在 `src/components/brand/`。总览页（`src/components/user/dashboard/OverviewBoard.vue`）是范本：拿不准时先看它。

## 样子

- 底是玫瑰纸（`body` 已经铺好），卡片是 `bg-surface`，卡片里再分层用 `bg-surface-2`、`bg-surface-3`。**没有边框，没有投影**，靠色块分层。只有真正浮起来的东西（菜单、弹窗、手机底栏）用 `--ritel-lift`。
- 一页通常有一块有颜色的大卡：粉（主）、蓝、橙、紫的浅底 `card-tone-primary|blue|orange|violet`。颜色有含义或分组作用时才上，整页不超过三块。
- 橙点 `--ritel-dot` 只做图形（标记、徽标、选中点），不写小字。小字要橙色用 `--ritel-orange-deep`。
- 大圆角：卡片 36、弹窗 40、菜单 26、输入框 18。按钮、筛选是全圆的药丸，按下去收成 12。
- 形状 `BrandShape`（cookie9、clover、gem、burst……）装图标、头像、模型。同名的东西用 `markFor(name)`，所有页面得到同一个形状。
- 标题用 `AppHeading`（中文宋体 800，西文 Fraunces），大数字用 `ritel-number-display`。正文 16px，最小 13px。

## 页面

- 控制台页一律 `<AppLayout>`，标题自动从导航取，也可以传 `title`。**标题只出现一次**，不要在正文里再写一遍，也不要写标题下面那句介绍。
- 首屏先回答用户眼下要做的事。第一次用时选应用，已有密钥时接着配置，有请求后先看最近记录。读取失败要提供重试，不能当成空账号。
- 全页动作放进 `<template #actions>`，和标题同一行。针对某一项的动作跟在那一项旁边。每个任务只突出一个 `btn-primary`，其余用 `btn-secondary` 或 `btn-tonal`，行内操作用 `btn-ghost btn-sm`。
- 让按钮直接说出结果。高级选项、参数解释和历史明细按需展开，付款金额、扣费风险、不可用原因和下一步保留在操作旁边。
- 分区入口来自同一份导航数据。桌面侧栏已拆开的入口，手机按分区切换。用量、团队等需要保留筛选或身份的页面自己管理任务切换，避免再出现一排同名标签。
- 用户选过的应用、模型、分组、日期或请求，在下一步继续沿用。只传公开标识，目标页重新核对权限和可用性。无法使用时让用户重新选择。
- 卡片不套卡片。卡片里分组用间距、`segmented` 列表或 `bg-surface-2`。
- 列表用 `segmented`（行间 4px，首尾大圆角，选中变全圆）；数据表用 `DataTable`；切换用 `SegmentedControl`；开关用 `Toggle`；用量用 `QuotaBar`、`WavyProgress`、`DayBars`、`MetricTile`。
- 空状态 `EmptyState`，加载 `skeleton` 或 `LoadingSpinner`，出错说清楚哪一块坏了并给重试。
- 手机：390px 不横向滚动，触控目标 44px，表格折成行。底部有悬浮导航，页面不要再放固定在底部的条。

## 文字与图形

- 同一操作连续出现时，把含义放到组标题，行内用加号、复制、编辑等熟悉的图标。每个图标按钮都要有带操作对象的可访问名称。首次使用的关键动作、陌生图标和不可逆操作保留短标签。
- 数量放徽章，状态配文字和图形，费用与单位相邻。路径用应用图标和节点展示，避免把菜单层级连写成一句话。警告紧邻会触发后果的操作，不能只靠颜色传达含义。
- 密钥配置用 `ToolSetupSteps`，按安装、导入、启用三个动作组织。可用时优先 Magpie，其次 CC Switch，手动配置独立切换。下载地址统一从 `data/setupTools.ts` 读取。一次只展示当前方法，切换方法不得触发复制、下载或导入。

## 同一种控件改哪里

| 场景 | 调用方式 | 实现位置 |
| --- | --- | --- |
| 原生下拉、折叠 | `select.input`、`details > summary` | `styles/native-select.css`、`styles/disclosure.css` 共用箭头图形，尾部留出标记宽度。保留键盘、原生列表框与多选语义。 |
| 搜索或富内容选项 | `Select` | `components/common/Select.vue` 管理搜索、滚动、键盘及浮层 |
| 复选、半选 | `label` 包含 `input[type=checkbox]`，全选绑定 `:indeterminate` | `styles/selection.css` 绘制方框、选中和半选。用原生输入保留数组绑定、表单提交、禁用和读屏状态。仅选择头像等有等价反馈的控件使用 `sr-only`。 |
| 开关、互斥分段 | 带标签或提示的开关用 `SwitchField`，独立开关用 `Toggle`，互斥选项用 `SegmentedControl` | `components/common/Toggle.vue`、`components/brand/SegmentedControl.vue`。有 `true-value`、`false-value` 的原生表单开关可保留 `input[role=switch]`，共用同一轨道。 |
| 表头排序、全选 | `DataTable`、`TableSortControl` | `components/common/table/SortIndicator.vue` 和 `SelectAll.vue`。排序状态使用线形图标，半选交给原生输入。 |
| 列表中的状态 | `StatusBadge` 或 `OrderStatusBadge`、`TicketStatusBadge` | 领域组件持有状态到语义色、翻译的映射。标签本身只显示信息。`chip` 保留给可点击的筛选项。 |
| 浮层 | `useFloatingMenu`、`BaseDialog`、`appStore.showError()` 等 | `overlayLifecycle` 处理弹层归属与焦点。投影使用 `--ritel-lift`，滚动放在内容区或视口边缘，避免沿浮层的外框裁切。 |
| 新建和编辑 | 业务编辑组件、共享规范化函数 | 参考 `ModelAllowlistEditor` 和 `SchedulingThresholdFields`。页面保留请求、授权和提交时机，字段与校验只定义一次。 |

| 列表页 | `TablePageLayout` 的 `filters`、`table`、`pagination` | 筛选只有一行 `FilterBar`：搜索用 `filter-bar-search`，少用的条件放 `#more`，列设置和刷新放 `#tools`。`FilterBar` 会自动收纳 `DataTable` 的列设置。 |
| 刷新 | `RefreshButton` | 一律是中性图标钮，传 `spinning` 和 `label`。重试写「重试」，用文字按钮。 |
| 滑杆 | `input.range-input` | 轨道和滑块在 `style.css`，用 `--range` 传进度。 |
| 时间 | `formatTimestamp`（`utils/consoleDisplay.ts`） | 全站 `YYYY-MM-DD HH:mm`，不用 `toLocaleString()`。 |

上述路径相对 `src/`。复选框参考 [Material Web 官方令牌](https://github.com/material-components/material-web/blob/main/tokens/versions/v0_192/_md-comp-checkbox.scss)，可见框 18px、轮廓 2px、圆角 2px，悬停和焦点状态层 40px，常规标签行目标高度 48px。品牌配色由 `brand/tokens.css` 提供。高对比度下优先使用系统控件。

## 颜色分工和信息顺序

- 粉色是「在哪一页」（侧栏、分区标签），酒红是「这一页的哪个视图」（`SegmentedControl`），蓝色是「筛了什么」（`chip` 的 `data-on`）。同一屏不要用两排酒红。
- 橙色圆点只表示「新」。整页的新功能提示由导航显示，页头 `#actions` 里不放，正文里标在对应的内容旁边。
- 危险按钮平时是红字，确认弹窗里才是红底。样式只写在 `style.css`。
- 先放数据和操作，再放说明。口径、公式、规则收进数据后面的 `details`，配置单独做一个视图或弹窗，不占列表页首屏。
- 表格一格最多两行：主信息加一行 `.cell-note`。其余字段设 `primary: false`，放进展开区。
- 手机卡片由 `DataTable` 排版（`.table-record-field` 是两列网格）。页面要改成上下排列时改 `grid-template-columns`，不要写 `flex-direction`。
- 图表的图例、坐标和列名都走翻译，公共名称在 `common.chartSeries`。

## 架构与扩展

页面结构规则写在 [ARCHITECTURE.md](ARCHITECTURE.md)。简单页面直接表达任务，复杂页面按用户动作拆分。相同字段、校验、状态映射和保存 payload 只能有一个领域实现。

## 扩展与检查

1. `pnpm run check:design` 解析所有生产 Vue 模板和样式。`lint:check`、`verify:local` 和生产构建都会执行它。规则源为 `dev/checks/design.mjs`，反例测试在 `src/styles/__tests__/designContracts.spec.ts`。
2. `dev/shot.mjs` 在实际页面上运行 `dev/checks/rendered.mjs`，检查可见下拉框、展开标记、复选框、标签对齐和通知容器。页面异常、指定的 `--click` 操作失败、整页溢出、损坏图片或控件不合规会返回失败状态。初始截图只覆盖当前显示的控件，弹层、切换项需要用 `--click` 或交互测试再打开。
3. 静态检查无法判断所有运行时绑定、服务端 HTML 或业务差异。发现新问题时，先补能暴露它的最小用例，修复共享实现，再用两个不同调用场景验证。不要给每个页面写一份补丁。

## 文字

- 只写用户要用的：名称、数值、状态、操作、后果。删掉功能介绍、重复标题的说明、内部实现、口号和「小贴士」。
- 中文界面用「你」，不用「您」。按钮写动作：「创建密钥」「删除分组」。危险操作写清后果。
- 三种语言（`en`、`zh`、`zh-Hant-HK`）的键必须一致。删掉文案时三个文件一起删，并确认没有别处在用。
- 产品名照规矩写：API、Visora、Store；`ritel.si` 全小写。标志是图形，用 `BrandLogo`，不用字体打。

## 不要写

`border border-gray-*`、`shadow-*`、`rounded-lg` 的灰盒子、渐变、发光、十六进制颜色、`dark:` 手调颜色（用令牌，深色自动跟着变）、写死的 z-index 大数、`transition: all`。动效用 `--ritel-move-fast|def|slow`，并尊重 `prefers-reduced-motion`。

## 逐页验收

在 `frontend/` 目录下运行。模拟后端和 Vite 分别开在两个终端，均仅监听本机。预览用 Node 22、Playwright 和已安装的 Chrome。如果 Playwright 安装在其他目录，设置 `PLAYWRIGHT_MODULE` 为模块绝对路径。模拟后端提供虚构账户和业务数据，改动被其他路由导入的公共数据后要重启模拟后端。

```bash
node dev/mock/server.mjs 8911
VITE_DISABLE_CHECKER=1 VITE_DEV_PROXY_TARGET=http://127.0.0.1:8911 node_modules/.bin/vite --port 3100 --host 127.0.0.1 --strictPort
```

`all` 从路由定义读取页面，自动选择访客、用户、供应商或管理员，动态路由由本地样例填充。供应商四个入口会核对实际落点，防止把跳回的仪表盘当成供应商页面。截图写到指定目录。逐行 JSON 记录实际落点、标题、主题、图片加载、溢出和运行时错误。检查 `keys` 时要区分未翻译的键、域名和代码示例。回调页缺少真实授权或订单时显示恢复流程。

```bash
node dev/shot.mjs /tmp/ritel-pages all --width=1440,390 --theme=light,dark > /tmp/ritel-pages.jsonl
node dev/shot.mjs /tmp/ritel-en all --width=320 --theme=dark --locale=en
node dev/shot.mjs /tmp/ritel-hk all --width=1024 --locale=zh-Hant-HK
node dev/shot.mjs /tmp/ritel-keys /keys --click='[data-testid="keys-create-btn"]' --width=390
```

构建后可独立验证表单反馈、抽屉焦点、长用户名、设置保存提示、账务和收入图表。这个脚本直接载入构建文件并拦截请求，不需要启动服务。若没有 Playwright 对应版本的浏览器，用 `BROWSER_EXECUTABLE` 指向 Chrome 可执行文件。

```bash
node_modules/.bin/vue-tsc -b && node_modules/.bin/vite build
node scripts/verify-responsive-console.mjs ../backend/internal/web/dist
```

模拟接口位于 `dev/mock/routes/`。`http://127.0.0.1:8911/__missing` 列出尚未模拟的请求。提交前用 `node scripts/check-css-vars.mjs` 检查未定义的 CSS 变量。
