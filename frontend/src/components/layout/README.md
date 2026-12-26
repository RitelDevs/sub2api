# 控制台布局

`AppLayout` 在同一个导航上下文中渲染标题、分区标签、页面内容与当前设备的导航。标题默认来自当前导航项或路由。需要动态标题时传入 `title`。

```vue
<AppLayout :title="team.name">
  <template #actions>
    <button class="btn btn-primary" @click="invite">{{ t('teams.invitations.createAction') }}</button>
  </template>
  <TeamOverviewPanel />
</AppLayout>
```

- `ConsoleRail` 在桌面显示工作区、导航与账户入口。`ConsoleMobileNav` 在手机底栏放主分区，其他分区和账户放在「更多」抽屉。
- `ConsoleHeader` 放标题、当前操作、搜索与公告。`ConsoleSectionTabs` 显示当前分区可访问的页面。
- `TablePageLayout` 负责筛选、表格和分页。`open` 可使内容随文档滚动。
- `PublicHeader` 提供产品标志、语言、主题和公开导航。`AuthLayout` 用于认证、注册和账户恢复。

详见[接入说明](INTEGRATION.md)和[设计规范](../../../DESIGN.md)。
