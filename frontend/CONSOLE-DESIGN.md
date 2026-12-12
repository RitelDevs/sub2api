# Ritel 控制台的材质、布局与动效

## 品牌与首屏任务

2026-12-11 · 工作台使用原版长尾 R 与 Cinzel 矢量字标。自定义站点读取配置的图标和名称。个人总览将余额、今日实扣、请求数与接入入口置于热图之前。第一次接入时从授权分组创建密钥并打开客户端配置，回访可选择已有密钥。配置结束后可核对该密钥的请求。额度告警按周期给出重置时间，最近一次失败按授权提供筛选后的错误记录。个人悬浮导航保留页面搜索，全部导航提供按角色筛选的功能和工作区切换。[品牌组件](src/design/console/RitelLockup.vue) · [接入入口](src/components/user/dashboard/PrismQuickConnect.vue) · [产品导航](src/design/console/prism/workspace/SpectrumHeader.vue)

个人总览采用光谱。第一次接入的目标是让用户发出第一笔请求。日常打开先看到可用余额和当天实扣，发现异常后可以从峰值直接追到当日请求。动效沿着同一条操作路径提供反馈。玻璃边缘回应指针，切换时间段时曲线从屏幕上的形状继续变形，浮标显示当日实扣。金额直接显示账本数值。系统偏好减少动态或工作台选用专注、静默时，可直接读到最终数据。[曲线组件](src/design/console/prism/workspace/SpectrumChart.vue) · [光学面板](src/design/console/prism/workspace/SpectrumPane.vue)

独立版用 `--spectrum` 构建，它用固定账本演示悬浮导航、接入客户端、查看回执、处理额度和请求异常。产品总览通过 `overview.ts` 从已有的 90 天用量中取 7、14、30 天实扣，图表、光场、周期选择器和用量分析由两个入口共用。三种早期布局仍可用 `--compare` 对照。[构建和操作](design-studio/README.md)

个人工作台默认走光谱，账户菜单选择经典工作台时记录本机偏好。用 `?appearance=classic` 或 `?appearance=prism` 单次指定样式，保留路径、业务筛选与锚点。管理工作区按原权限与入口呈现，已适配的管理页可用显式参数进入棱镜侧栏。`AppLayout` 和路由页面共享 `useConsoleDirection`，`PrismShell` 向传送到页面外层的对话框与选择器提供当前材质，未挂载工作台的控件可独立使用。[外观解析](src/design/console/appearance.ts) · [浮层上下文](src/design/console/overlayAppearance.ts)

## Prism Studio 工作台

产品首页为 `/dashboard`。`/usage?view=analysis` 展示趋势，`/usage?view=records` 打开请求记录。账户由现有认证、角色和 API 提供。总览与请求列表共用账单回执，使用服务端实扣与计费快照，缺少可信分项时显示“—”。开发用 Studio 独立使用固定 90 天的虚构账本。[固定上游](https://github.com/RMvdesi/obsidian-prism/tree/bf64fdc9ced2e485b60816e334601a565e1e144b) · [预览构建](design-studio/README.md)

| 交互 | 实现与数据边界 |
| --- | --- |
| 首页 | 悬浮导航、光谱图表、接入、最近请求与剩余额度。热图可选 7、30、90 天，可用日期打开当天记录。最多三把密钥切换 5 小时、7 天和总额度。额度显示受限额与复位窗口控制。[总览组件](src/design/console/prism/workspace/PrismOverview.vue) |
| 数据图表 | Token、请求、实扣三种指标与 24 小时、7 天、30 天时间窗共用服务端趋势。侧边列出模型占比。指针或键盘可检视某个时段，下钻后延续筛选。数据缺失、时区边界、零请求、单接口失败独立处理。[趋势与排行](src/design/console/prism/workspace/PrismAnalytics.vue) |
| 侧栏与搜索 | 桌面可收侧栏或用 ⌘/Ctrl K 搜索，手机使用导航抽屉。配色、光效场景与壁纸由棱镜设置控制。管理工作区使用现有权限和导航来源。旧版独立展台保留带像素伙伴的首页输入框。[共享外壳](src/design/console/prism/workspace/PrismShell.vue) · [命令框](src/design/console/prism/workspace/PrismCommandDock.vue) |
| 上游视觉 | 直接复用作者的 WebGL 字形波场、天空光晕、像素伙伴、光学面板和轨道几何。组件仅挂在当前 Vue 工作区，以 DOM/Canvas 后端处理输入。码流与波光有省电、减少动态与无 WebGL 的回退。宿主对话、后台会话和聊天命令留在单独的原作展台。[光学模块源码与署名](src/design/console/prism/upstream/) |

当前个人页面还包括 API 密钥和真实接入弹窗。管理员总览、使用记录与上游账号可进入同一侧栏。支付、公开首页、认证以及其他管理表单保持各自原有页面。完整组合源码与单文件 Studio 源码可分别构建。[打包方法](design-studio/README.md)

日后微调时，四套配色与交互偏好在 `prism/preferences.ts`，上游材质与光效在 `prism/upstream/`。工作台宽度、字号与侧栏密度在 `workspace/shell.css`，趋势与热图各有独立的组件和数据计算。页面层负责鉴权后的请求、失败恢复和 URL 筛选条件。Studio 用同一批展示组件读合成账本，适合先试验布局和选中态，再回到产品路由核验数据与权限。[工作台实现](src/design/console/prism/workspace/) · [Studio 数据](design-studio/usage-fixtures.ts)

## 上一轮的棱镜外观与原作展台

这次采用 RMvdesi 为 Google Antigravity 设计的 `v1.0.9-beta.2`（`bf64fdc`）。作者展台有六个入口。前五个运行光学工作台、Code / Chat Studio、二维模型周期表、三维机械键盘和像素选角酒馆，第六个展示作者发布的四幅原图。页面的「署名与源码」提供作者署名、GPL-3.0-only、第三方声明与可重建展台的对应源码。会话、时间序列、模型回复和权限动作使用本地夹具。真实宿主文件、遥测和后台模型调用需要 Antigravity 的服务。[固定版本](https://github.com/RMvdesi/obsidian-prism/tree/bf64fdc9ced2e485b60816e334601a565e1e144b) · [六项展台](http://127.0.0.1:3425/a/x76ppnaqdnjvtnikz5lmvzzrfm/) · [上游逐项核对与截图](../../frontend-redesign-study/obsidian-prism-evidence/README.md)

Ritel 产品沿用 Vue 3、现有权限与计费链路，增加可选的 `?appearance=prism`。密钥页和管理员账号页沿用第一款的悬浮顶栏和目录／详情布局。暖色系默认随已有的深浅色设置切换暖白石和暖炭。选日光水晶或黑曜石可切换到冷色系。右上「棱镜光学」的三个场景分别提供完整互动、静态晶面与静默省电。配色、场景与键帽偏好在可用的浏览器存储中保留，本地图片／视频壁纸限定此次工作区。手机先显示凭证和接入操作，随后显示仪表。[交互预览](http://127.0.0.1:3425/a/xx7tfc5gls7f6vqbvb4jgx4vam/)

| 调整对象 | 数值与状态由谁提供 | 修改位置 |
| --- | --- | --- |
| 四种材质与场景 | `useTheme` 提供系统或手动深浅色。`usePrismPreferences` 决定色系与场景，同一份属性进工作区、原生设置对话框和 Vue 传送浮层 | [材质变量](src/design/console/prism/material.css) · [外观偏好](src/design/console/prism/preferences.ts) |
| 晶面、字形涟漪与像素伙伴 | Gemini 猫、Claude 蟹、GPT 白龙、DeepSeek 蓝鲸和 Grok 机器人常驻路由外，视口达到 900px 时加入三只迷你蟹。角色随机换位、接续跳转、拖叠和打盹。专注、静默省电和系统减少动态会收起伙伴。新组件可用 `data-companion-ledge` 声明可站立的上沿，需在上方留出 44px 净空 | [舞台](src/design/console/prism/workspace/CompanionWorld.vue) · [落点](src/design/console/prism/workspace/companionSurfaces.ts) · [运动](src/design/console/prism/workspace/companionTravel.ts) |
| 额度试管 | `KeysView` 传所选密钥的 `quota_used` 和 `quota`，单位 USD。零上限显示无限额，缺值显示待定。比例超过 100% 时数字保留实际值，液面停在满刻度。点击仪表查看精确的已用、总额与剩余 | [额度组件](src/design/console/prism/PrismOptics.vue) · [密钥工作台](src/components/keys/KeyWorkbench.vue) |
| 模型键帽与推理档位 | 接入弹窗把当前密钥及客户端可用的模型 ID 传给选择器。Codex 的星光滑杆取模型清单声明与组上限的交集。选中档位写入配置，回到「自动」恢复该客户端原有默认值。提供自定义行内配置的管理员模板沿用模板选择 | [模型键帽](src/design/console/prism/PrismModelPicker.vue) · [档位滑杆](src/design/console/prism/PrismEffortSlider.vue) · [档位过滤](src/utils/ccsModelSelection.ts) |

Ritel 的共同组件在产品仓库内独立实现。选角酒馆、完整机械键盘转台、首页热图、流式对话和双域导航可到作者展台操作。上游其余选项逐项记入研究清单，实际产品路由使用密钥、额度和模型这些已有业务概念。[原作范围与默认值](../../frontend-redesign-study/obsidian-prism-evidence/README.md) · [产品路由验证](../../frontend-redesign-study/prism-routes/verification.json) · [已发布预览验证](../../frontend-redesign-study/prism-ritel-views/verification.json)

## 历史方案与品牌试验

| 方向 | 空间与材质 | 适合的任务与代价 |
| --- | --- | --- |
| 液态 · 本轮主方向 | 顶部的一片透光材质承载品牌、导航、活动与工具。正文用暖纸底和墨色。左侧是可比较的目录，右侧是选中对象。密钥用带原版 R 字印纹的凭证，账号用可读的状态明细 | 从一把密钥接入客户端，或从一个上游账号排查容量与运行状态。管理菜单变长时通过全部导航和搜索到达低频入口 |
| 雾面 | 雾绿、冷灰、低透面板，桌面左侧导航，紧凑目录与对象摘要并排。窄屏导航回到横向 | 长时间比较账号、分组和状态时，入口位置和行对齐更容易记住。左栏占用部分桌面表格宽度 |
| 夜岛 | 深靛色背景，青色高亮，底部浮动 Dock。所选密钥的上下文置顶，活动岛可展开、查询状态或执行与状态相关的动作 | 值班监控和手机端可以把注意力留给当前对象。底部需要为 Dock 和安全区域预留空间，避免挡住最后一行操作 |

主方向从 `--ritel-bg`（浅色 `#f5f3ee`）、`--ritel-fg`（`#27251f`）与 `--ritel-border`（`#d6d1c5`）派生。Cinzel 用于字标，Cormorant Garamond 和 I.MingCP 用于标题，IBM Plex Sans 和 Noto Sans CJK HK 用于工作文字，IBM Plex Mono 用于凭据与代码。独立预览也嵌入实际品牌字形。苹果材质对这套设计的影响集中在悬浮导航的透光和叠层、当前目的地的移动指示以及状态岛的展开。[仓库品牌变量](public/brand/brand.css) · [Apple Materials](https://developer.apple.com/design/human-interface-guidelines/materials)

第一轮预览直接用了系统字体回退、蓝紫光带、独立试验工具栏和两块同规格面板。第二轮用浏览器核对每种文字实际使用的字体，把样式试验入口收进“外观调校”，把纸面留给数据比较。实体凭证压印和活动发生时的强调是本轮的实现选择。用这版观察个人用户选中密钥、配置客户端、核对请求，以及管理员筛选对象、查看明细、返回原选区的全过程。

## 一项设计决定由哪一层拥有

| 要调什么 | 去哪里改 | 影响范围 |
| --- | --- | --- |
| 明暗色、透光、对比度、圆角、间距、时长与缓动 | [materials.css](src/design/console/materials.css) | 三种外壳、活动岛、工作台和取得同一上下文的浮层。`--console-panel-solid` 是底材，`--console-chrome` 用于前景导航，`--console-text`、`--console-muted` 与 `--console-accent-ink` 定义文字层级 |
| 某种方向用横向导航、侧栏还是底部 Dock | [ConsoleFrame](src/design/console/ConsoleFrame.vue) 与 [materials.css](src/design/console/materials.css) | 视口和样式决定同一组导航元素的位置。移动指示跟随已选项目的实际边界，兼容译名、缩放和字体变化 |
| 不同页面的标题、摘要、主操作如何对齐 | [WorkbenchHeading](src/design/console/WorkbenchHeading.vue) | 密钥页与管理账号页共用品牌字形、行距和响应式布局。调用方给出标题，并按需填摘要和操作插槽 |
| 岛屿的展开、收起与反馈 | [ActivityIsland](src/design/console/ActivityIsland.vue) | 组件接收 `label`、`detail`、`kind` 和动作插槽。页面决定是否正在加载或需要重试，组件处理焦点、Escape、关闭后焦点回归及浮层定位 |
| 方向定义、地址和浮层继承 | [appearance.ts](src/design/console/appearance.ts) 与 [AppLayout](src/components/layout/AppLayout.vue) | `liquid`、`frost`、`island` 由同一处校验。换外观只改 `appearance` 查询参数。Vue 注入保存当前工作区外观，传送到 `body` 的弹窗／选择列表可继续使用同一套变量 |
| 真实导航、账户与权限 | [MaterialConsoleLayout](src/components/layout/MaterialConsoleLayout.vue)、[原导航来源](src/navigation/useConsoleNavSource.ts)、[ConsoleUtilities](src/components/layout/ConsoleUtilities.vue) | 展示组件接收已经过滤的目的地。经典外壳和新外壳共用搜索、主题、语言、公告、余额与退出逻辑，已有会话确认与路由守卫继续执行 |
| 哪些字段并排、谁可以执行动作 | [KeyWorkbench](src/components/keys/KeyWorkbench.vue)、[展示数据类型](src/components/keys/keyWorkbenchTypes.ts)、[KeysView](src/views/user/KeysView.vue) | 工作台接收脱敏行和状态，只发出对象 ID 和操作意图。页面接原有列表、连接、编辑、批处理和确认流程。演示数据只在 `design-studio` 的适配层中 |
| 管理员如何排查单个账号 | [账号目录](src/components/admin/account/AccountDirectory.vue)、[筛选](src/components/admin/account/AccountTableFilters.vue) 与[账号页](src/views/admin/AccountsView.vue) | 目录使用账号 ID、名称、平台、分组、参与调度开关与优先级。运行状态和容量直接复用原业务组件。编辑和统计通过 ID 交给页面。完整管理与目录共享服务端结果、筛选及批量选区 |

在预览右上打开“外观调校”，拖动**玻璃模糊**和**动效时长**，可以用同一组值切换三种布局。`--console-blur-radius` 默认 18 px。`--console-motion-scale` 默认 100%，同时控制触按反馈和导航指示器到位时间。滑块只覆盖当前预览树。要调整产品默认值，在材质定义里改一次即可。正式业务界面的外观切换和经典入口在头像菜单里。

## 动效如何帮助用户辨认状态

- **选择导航项**。指示器按照目标链接的宽高与位置移动，连续切换时从当前呈现位置继续。目标、角色和页面名称同步更新，内容无需等动画结束才可操作。
- **展开活动岛**。指示点、状态文字和控件构成一个可以展开的对象。读取中、成功和警告配合文字、图形一起表达。重复按键、点击外部或 Escape 都能收回，关闭内容退出焦点序列。
- **切换工作台**。保持同一组 Vue 实例和业务对象，布局通过 CSS grid 与容器宽度变化。密钥列表搜索和频繁录入立即响应。页面上的静态背景和数据行不做无休止的装饰动画。
- **浏览器偏好**。不支持背景模糊或选择降低透明度时使用实底。减少动态效果优先于预览滑块，强制颜色模式保留系统焦点与边界。品牌、告警和数据正文仍需要在实际内容下核对对比度。[背景取样](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) · [降低透明度偏好](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-transparency)

## Mnemo 的原图与交互参考

本次取样来自 Mnemo 展示站 `8138286`、Windows v0.1.0 的公开发行源码，以及该版本示例记录所指向的作者原帖。站内画廊和 Agent 协作是编排好的演示，页末的配置生成、展开预览和复制是可操作的网页表单。发行包提供产品与源码，团队另行整理的研究素材库未给出公开入口。[展示站与素材说明](https://github.com/h42sr92nk8-cmyk/mnemo-design-vault-site/blob/8138286672ad4e562c04c2e315a15d0cb0cce02b/README.md) · [v0.1.0 发行页](https://github.com/h42sr92nk8-cmyk/mnemo-design-vault-site/releases/tag/v0.1.0)

| 参考 | 看原作时留意 | 在 Ritel 试什么 |
| --- | --- | --- |
| 拱廊研究 | 一组重复的拱口用暖灰和同方向的侧光拉开距离，亮面留有大块空白 | 保留纸面、目录与凭证三者的层次。顶栏下缘一层暖阴影，凭证保留墨底与原版 R 标，列表每行靠位置和细线对齐。[原图](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/assets/architecture.webp) |
| 折射曲面与捕获玻璃球 | 折射曲面的亮线只在弯折处变强。演示球跨在红海报和白资料面之间，两侧颜色仍可辨认，确认回执落在素材将要进入的位置 | 中性玻璃集中在悬浮导航和活动岛。一次性的创建成功可以有一段实体动效。后端返回新密钥后，凭证缩入目录中新出现的行，右侧保留同名凭证和“接入应用”。目标行在视口外或用户选择减少动态效果时，直接高亮并读出名称。金额和日常列表保持稳定。[材质原图](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/assets/violet.webp) · [捕获分镜](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/#capture) |
| SIGNAL 海报 | 特大字、编号、小标注与细横线共用边线。上方标题和下方标尺建立了阅读次序 | 适合发布公告或接入指南的封面。控制台沿用 Ritel 字体，可取标题与凭证编号的尺度差。[SIGNAL 原图](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/assets/signal.webp) |
| Ayush Soni 的《visualizing agentic memory retrieval》 | 第一张《Research》用四层椭圆沿同一条轴叠放。当前层以亮色标识，灰线保留其余层的标签与位置 | 在接入流程中固定凭证名、客户端和请求结果的位置。用墨色和当前步骤文字强调正在操作的一层。四张原作均为静帧。[作者原帖](https://x.com/ayushsoni_io/status/2127373839197954364) · [Research 原图](https://pbs.twimg.com/media/HYXy8pxa0AAtgb7.jpg) |

**最值得先试的是实际的「接入应用」弹窗。** Ritel 已经提供客户端切换、模型能力检查和逐文件复制。将密钥名称与脱敏尾号保留在配置旁，主操作写明对象，例如“复制 Codex 配置”。高级覆盖项和长配置可展开。Mnemo 的预览与复制由同一个函数生成，我们在 390 像素宽度模拟剪贴板不可用时，原站会打开预览、聚焦并选中全文供手动复制，修改输入后会清掉旧反馈。这套恢复路径适合 Ritel 的完整配置按钮。[Mnemo 表单](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/#agent-setup) · [预览与复制实现](https://github.com/h42sr92nk8-cmyk/mnemo-design-vault-site/blob/8138286672ad4e562c04c2e315a15d0cb0cce02b/agent-setup.js#L89-L135) · [Ritel 接入弹窗](src/components/keys/UseKeyModal.vue#L104)

**接入结束后，让结果仍归属于同一把密钥。** Mnemo 的海报贯穿来源、画廊、详情和交接窗口。Ritel 已有按 `api_key_id` 查看记录的入口，可以把“查看这把密钥的请求”放进接入弹窗。复制成功给就地回执，记录未到时允许重新查询。对“本次客户端已接通”的判断，还需能把请求与本次测试关联。其他客户端共用这把密钥时，即使出现一条较新的成功请求，页面也只应陈述“这把密钥有新请求”。管理员的账号测试同样可以把返回的耗时或失败原因显示在对应账号下。该模式在 Mnemo 桌面发行源码的 `crates/mnemo-ui/src/app.rs` 中按 provider ID 保存与呈现。[Mnemo 交接演示](https://h42sr92nk8-cmyk.github.io/mnemo-design-vault-site/#collaborate) · [桌面发行源码](https://github.com/h42sr92nk8-cmyk/mnemo-design-vault-site/releases/tag/v0.1.0) · [Ritel 请求记录入口](src/views/user/KeysView.vue#L1837)

## 后续页面迁移

1. 确定用户最常读的对象、主动作和需要持久保留的状态。沿用现有 API、Pinia 和权限来源，定义只包含显示所需数据的类型与带对象 ID 的事件。
2. 在该页面的 `AppLayout` 提供已校验的外观，按需填 `activity`、页面操作和既有数据区。共享控件从材质变量读取数值。需要传送到 `body` 的交互组件复用上下文绑定，并沿用现有的焦点与层级管理。
3. 将同一组件放入预览并提供合成数据。检查长名称、禁用对象、首次无数据、筛选无结果、读取失败和重试。再用完整应用路由测试真实组件、接口适配与角色。试点链接为 `/keys?appearance=liquid`、`/admin/accounts?appearance=liquid`，移除该参数即可回到经典界面。
4. 密钥到请求记录的流程已覆盖 `/keys` → `/usage?appearance=prism&view=records&api_key_id=…`，可按时间、模型和金额核对一条请求，再返回原密钥。模型广场可用以下任务检验其迁移效果：用键盘展开两种模型的价格，比较单位，单独复制一个模型 ID，再收起明细，焦点回到原按钮。
5. 接着迁移账号详情与设置。管理员从账号筛选结果进入详情再返回，应恢复筛选与列表位置，批处理部分失败时可以定位受影响的记录。设置以“修改 A 分区 → 保存 B 分区 → 返回 A 核对草稿”检验状态归属和保存边界。公开首页与认证另做构图。全站路由、角色和发布方案见[初轮研究](UI-UX-REDESIGN.zh-CN.md)。

## 首轮品牌试点的历史验收

- 实际业务试点涵盖密钥目录与当前凭证、管理员账号目录与详情、搜索筛选及完整管理切换。独立预览的接入说明和用量视图使用合成数据。生产用量页、登录、设置和其他长表单仍在后续迁移范围。
- 独立预览与本地生产构建分别复验。构建使用普通用户和管理员的合成接口响应，在 Chromium 的 1440、390、320 像素宽度检查两条实际路由和三种外观。核对了选中对象、打开实际编辑弹窗、筛选恢复、返回原对象与保留地址参数。在 390 × 844 的真实密钥页，第一把密钥的“接入应用”出现在 y≈410 CSS px。发布后的预览还在 Playwright WebKit 26.5 的相同三种宽度上测过切换密钥、外观调校和切换 Python 接入示例。[预览构建、调校与复验](design-studio/README.md)
- 扩大到 26 个相关测试文件后，510 项中 500 项通过。Select 宽度、账号列表统计、New API 配置与香港繁体字形的 10 项失败均可在初始提交复现。New API 测试中的 3 个 Pinia 异常同样可复现。真机辅助技术、真实用户完成任务的时间及生产服务仍待验证。
