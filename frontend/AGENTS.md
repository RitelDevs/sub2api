# 前端界面开发

改页面前阅读 [DESIGN.md](DESIGN.md) 和 [ARCHITECTURE.md](ARCHITECTURE.md)，先在 `src/components/common`、`src/components/brand`、`src/features` 和 `src/composables` 找现有实现。新建和编辑共用字段、校验和状态映射。相同交互需要第二份实现时，先确认差异能否用已有组件的参数、插槽或组合函数表达。

- 控制台使用 `AppLayout`，页面操作放 `#actions`。入口按 `src/components/layout/INTEGRATION.md` 接入，所有导航共享同一份权限过滤结果。
- 普通选择使用 `<select class="input">`，带搜索或富内容选项使用 `Select`。折叠用 `<details><summary>标题</summary>…</details>`。两者的箭头由公共 CSS 提供，禁止页面绘制箭头、三角字符和伪元素标记。
- 多选用 `<label><input type="checkbox" v-model="…">说明</label>`，列表容器 `choice-list`。不要给复选框指定尺寸、颜色或自绘勾。带标签和提示的开关用 `SwitchField`，独立开关用 `Toggle`，互斥选项用 `SegmentedControl`。每个选项有可读名称。
- 列表用 `DataTable`，表头排序和全选复用 `common/table/SortIndicator`、`SelectAll`。低频弹窗复用 `useTaskDialogs` 和 `DialogLoadError`，支持首次加载失败重试。
- 列表页用 `TablePageLayout` 加一行 `FilterBar`，刷新用 `RefreshButton`，时间用 `formatTimestamp`，滑杆用 `.range-input`。粉色标页面、酒红标视图、蓝色标筛选，「新」圆点不放页头操作区。
- 静态状态用 `StatusBadge` 或领域状态组件，`chip` 用于交互。弹窗用 `BaseDialog`，新菜单复用 `useFloatingMenu`，提示用应用消息方法。不要复制弹层或单独指定投影。
- 功能文本覆盖 `zh`、`zh-Hant-HK` 和 `en`。检查键盘、触控、长文本、深浅色、减少动态效果和错误恢复。
- 在本目录执行 `pnpm run verify:local`（包含架构和设计检查）和影响范围的 Vitest。旧文件收缩后更新 `page-debt.json` 的上限，不能扩容或新增豁免。新页面、弹窗和交互状态用 `dev/shot.mjs` 在本机模拟后端验证。修改公共组件时跑全量测试和构建。不能通过删断言、给页面加入豁免或隐藏溢出来消除失败。
