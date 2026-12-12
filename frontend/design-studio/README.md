# Ritel Prism Studio

## 光谱工作台

在 `frontend` 运行 `node design-studio/build.mjs ../../frontend-redesign-study/spectrum-motion/index.html --spectrum`。打开生成的 `index.html` 即可进入单独的光谱总览。从当前画面切换 7、14、30 天，悬停、触摸或按方向键逐日读数，点击日期或按回车查看当天明细。选中最近一笔请求可展开示例回执。右上角星光按钮切换光效，系统开启“减少动态效果”时自动使用静态画面。单文件预览使用本地 90 天示例账本，预览专用的场景切换、横向导航和回执由 `compare/` 负责。`/dashboard?appearance=prism` 在产品中通过现有权限和用量接口提供同一套曲线与玻璃组件。

## 工作台对照稿

在 `frontend` 目录运行 `node design-studio/build.mjs ../../frontend-redesign-study/optics-compare/index.html --compare` 生成独立预览。预览使用原版 R、Cinzel 矢量字标与同一份示例请求，支持日常、首次接入、额度用尽和请求失败四种场景。键盘 `1`、`2`、`3` 或底部切换条可以对照光谱、纸墨、仪表三个总览。预览的接入操作只生成本机示例回执。将 `prism-studio-source.zip` 放在 HTML 同目录即可启用页脚下载。

## Prism 工作区

打开预览默认进入黑曜石总览。`#overview`、`#analytics`、`#records`、`#keys`、`#connection` 可直达总览、数据图表、记录、密钥与接入说明。账户数据为 90 天的本地虚构请求，支持按模型、时段与密钥下钻。普通产品路由使用服务端数据。首页的命令框支持页面搜索，桌面侧栏和手机抽屉共用可访问目的地。`?direction=liquid#keys` 等链接仍可打开之前的外观。右上「外观调校」切换样例和历史外观。侧栏「棱镜光学」设置当前工作台的配色、场景、键帽和壁纸。

上游 [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) © 2026 [RMvdesi](https://github.com/RMvdesi)，采用 `v1.0.9-beta.2` 的原版渲染器与 Home Studio 材质，许可为 GPL-3.0-only。组合分发的对应源码应包含仓库内实际工作区的改动。下列命令在仓库根目录执行，产品包与预览包分别用于重新构建 SPA 和单文件页面。发布私有预览时把 `prism-studio-source.zip` 一起放到页面所在目录。「棱镜光学」中提供完整预览对应源码和光学组件源码。

```bash
python3 frontend/design-studio/package-source.py . /tmp/prism-console-source.zip
python3 frontend/design-studio/package-source.py . /tmp/prism-studio-source.zip --studio
```

## 构建与发布

从 `frontend` 目录执行。构建输出单个离线 HTML，内含所有运行代码、字体、图形和原始字体许可，可直接打开或作为本地私有页面发布。常规构建只需仓库的 Node/pnpm 依赖。

```bash
pnpm exec vue-tsc --noEmit -p design-studio/tsconfig.json
node design-studio/build.mjs ../../frontend-redesign-study/prism-console.html
```

`brand-fonts.mjs` 从项目品牌资源读取字体栈、拉丁 WOFF2 和许可证。签名使用 Cinzel，标题使用 Cormorant Garamond 与 I.MingCP，正文使用 IBM Plex Sans 与 Noto Sans CJK HK，掩码和代码使用 IBM Plex Mono。I.MingCP 标题字面和 Noto 正文字面在此演示中采用局部嵌入，文件内部家族名为 Ritel Study Title 和 Ritel Study UI。动态输入的额外字符可以回退到系统字体。完整来源、许可证与品牌栈由正式品牌目录管理。[字体来源与原始资源](../public/brand/) · [I.MingCP 许可](../public/brand/fonts/iming/LICENSE.md)

修改示例文案或预览需要的汉字时，可在安装 `fonttools==4.60.2` 和 `Brotli==1.1.0` 的独立 Python 环境重新生成 `design-studio/fonts/`。`prepare_fonts.py` 从仓库内原始字体读取字形，并在 `manifest.json` 记录源文件及字符范围。完整原始字体可从该清单所列的 `public/brand` 路径取得。构建器随页面保留六个字族的许可证原文。

```bash
python design-studio/prepare_fonts.py
```

## 浏览器复验

验证脚本使用 Chrome 和 Playwright。三个视口宽度 1440、390、320 各覆盖四种外观，另在桌面和手机保存用量与接入说明。验证项包括原生单选框两侧命中、字形实际来源、布局回流、首条接入入口、调校、键盘/触摸工作流、降低透明度及减少动态效果。输出含 PNG 与 `verification.json`。

```bash
node design-studio/verify.mjs \
  ../../frontend-redesign-study/prism-console.html \
  ../../frontend-redesign-study/prism-full/appearance \
  /absolute/path/to/node_modules/playwright
```
