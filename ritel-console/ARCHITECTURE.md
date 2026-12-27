# 前端架构与新增页面

先写出用户要完成的动作和成功条件，再决定模块边界。以系统设置为例，用户需要从搜索直达某一项，修改后切换分区，再回到原处保存。由此可以确定，导航要负责定位，编辑会话要保管草稿，分区要负责自己的字段和保存规则。

## 一项改动应当落在哪里

| 改动 | 维护位置 | 可参考的实现 |
| --- | --- | --- |
| 页面入口、权限、URL 和主操作 | `src/views/` 和路由表 | `user/KeysView.vue`、`admin/RiskControlView.vue` |
| 某个任务的草稿、查询、提交及恢复 | `src/features/<领域>/` | `user-keys/keyDraft.ts`、`admin-groups/groupFormModel.ts`、`checkout/useCheckoutOrder.ts` |
| 多处界面共享的领域行为 | 现有领域模块或 `src/components/<领域>/` | `account/AccountNumberField.vue`、`account/openaiAccountSettings.ts` |
| 跨页面交互与控件 | `src/composables/` 和 `src/components/common/` | `useTaskDialogs`、`SwitchField`、`table/SelectAll`、`table/SortIndicator` |
| 令牌、布局、控件外观 | `src/brand/`、`src/styles/` | [设计规范](DESIGN.md) |

新增页面可以直接在路由文件实现一个简单任务。页面同时承担独立的查询、编辑、授权或订单流程时，按任务拆分。让每个模块只接收它需要的输入，向外暴露结果与动作。避免把所有局部变量打包成一个上下文，也避免为了缩短行数而增加只传递参数的层级。

### 列表和弹窗

- 用户正在输入的筛选条件与已提交给接口的条件分开。下一页沿用上次提交的条件。切换账号、筛选和关闭弹窗时取消旧请求，或丢弃过期回包。单关键词列表用 `useListSearch`，多字段筛选参考 `admin-users/useUserFilters.ts`。
- 表格沿用 `DataTable`。数据查询、权限和操作目标由领域持有。列偏好、排序、行选择、明细和虚拟滚动由 `common/table/` 维护。需要额外布局时复用表头排序和全选控件。浅挂载下要测试表格内容时，使用 `src/__tests__/realDataTable.ts`。
- 新建和编辑共享字段、校验、默认值和转换函数。必须区分空值、零和未修改。批量操作在确认前固定目标，范围变化使旧确认失效。
- 低频大型弹窗在用户触发后加载。`useTaskDialogs` 配合 `DialogLoadError` 提供加载失败重试。一个宿主只管理当前任务，使用稳定的任务键隔离旧操作。需要在关闭后继续的队列单独保留，参考 `admin-accounts/AccountEditorHost.vue`。

### 给系统设置增加字段

1. 先确认接口的读写类型。定位 `src/features/admin-settings/` 下的业务目录。普通字段在 `settingsSections.ts` 的所属分区 `direct` 登记。需要清洗的输入及只读状态放 `edited`，仅在对应的 `*Payload.ts` 里显式输出允许写回的值。
2. 兼容旧响应时，在 `settingsSections.ts` 的 `optionalPreferences` 登记可省略的字段，在 `hydrateSettings.ts` 区分缺失与明确的 `null`。按需在 `settingsForm.ts` 补初值，在 `hydrateSettings.ts` 处理旧响应。未加载的数据不能用本地默认值覆盖。密钥不得持久化到浏览器，空值省略，只清除已成功提交的密钥。
3. 字段放进对应面板。重复字段的标识、单位、范围和展示顺序集中定义，渲染与提交校验读取同一份定义。参考 `gateway/schedulerWeights.ts`、`features/imageLimits.ts`。
4. 需要独立接口时用 `useSettingsResources` 管理加载、只读、重试和保存基线。分区通过 `dirty`、`save()`、`discard()` 接入 `useSettingsSession`。保存中、验证失败和部分成功必须能区分。即时生效的操作要在按钮附近说明。确认提交之前不要产生无法随草稿撤销的副作用。
5. 新增可搜索分组时给标题稳定的 `settings-section-*` 锚点，更新 `src/utils/settingsSearch.ts` 和三语文案。只有新增完整分区才需要在 `settingsTabRegistry.ts` 登记异步入口。`SettingsGroup` 使用原生展开语义。搜索和跳转会自动展开父分组并把焦点移到标题。

### 需要证明的行为

- 从界面触发一次真实编辑，检查请求只包含本次操作拥有的字段。模拟失败后输入应保留，重试不重复已成功的写入。丢弃草稿不发送请求。
- 直接打开深链接，并在标签间切换。未访问的分区不加载专属资源，已访问分区保留输入。检查迟到的返回值、共享字段和权限切换。
- 在窄屏、桌面、深浅色下展开低频区域。用键盘完成选择和关闭，确认弹窗退出后焦点返回，固定工具条不遮住焦点。

## 自动检查的范围

`pnpm run check:design` 先执行 `check:architecture`，再检查 Vue 模板、CSS 和品牌变量。`verify:local` 和生产构建都会执行这些检查。`verify:local` 同时核对三语词典。行为测试独立运行。

- `dev/checks/architectureRules.mjs` 解析 Vue 和 TypeScript 导入。领域模块、组合函数不能反向导入路由页面。需要共享的逻辑放在两者都能使用的地方。
- `src/architecture/page-debt.json` 记录本仓库采用的行数上限。`*View.vue` 和普通 Vue 文件为 900 行，`*Modal.vue`、`*Dialog.vue`、`*Editor.vue`、`*Form.vue` 为 700 行，`features` 与 `composables` 的 `use*.ts` 为 900 行。行数按换行符计，只用于发现持续膨胀的文件。
- 清单里的三个旧账号表单有各自的上限和待拆职责。本地默认对照 `HEAD`，审查整个分支时用 `RITEL_REVIEW_BASE` 指定含该清单的改版基线。改小后同步收紧上限，回到正常范围后删除登记。禁止为新文件添加豁免或把大文件挪到不检查的目录。静态分析无法判定两份业务规则语义相同，评审时仍要核对是否只需改一处。

在 `ritel-console/` 内运行以下命令。双前端提交只读取 `ritel-console/` 的预算。迁移前的提交（如 `791cff1dd`）沿用当时的 `frontend/`。指定基线缺少清单时检查失败。

```sh
pnpm run verify:local
pnpm exec vitest run --maxWorkers=4 --minWorkers=1
pnpm run build
node scripts/verify-responsive-console.mjs dist
```

独立构建输出到 `ritel-console/dist/`。构建和测试时，保持根目录的 `docs/legal/`、`contracts/console.openapi.json` 和 `contracts/fixtures/` 与控制台的相对位置。

从仓库根目录运行 `make build-frontend` 可显式生成 `backend/internal/web/dist/`，随后可用 `make -C backend build-embedded` 复用这份产物。`make build` 按顺序完成两步。手动嵌入和 GoReleaser 会检查入口及共享偏好脚本。上游镜像 `frontend/` 的默认构建也会写入嵌入目录，做上游对照时须另指定 `--outDir dist`。

浏览器依赖和模拟接口见 [逐页验收](DESIGN.md#逐页验收)。
