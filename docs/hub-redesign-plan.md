# Hub 聚合站深度魔改计划（hub-redesign 分支）

基线：preview `b1dc679`，Fork `huoli233/Myriad`。参考 Yuimi Lab 的 Kisara 深靛蓝+粉蓝能量舞台与 Kagari 手账排布，只借结构与效果，不复用其角色/媒体素材。

## 现有结构地图（审计要点）

- 入口：`frontend/index.html`（含 `#page-loader` 开场占位）→ `frontend/src/main.tsx` → `frontend/src/App.tsx`（react-router，`/` 为 Home，另有 /library、/config、/agent/settings、/tapp/*、/embed/*）。
- 首页：`frontend/src/views/Home.tsx` 原为小组件宫格（标准布局桌面 16×4 / 自由布局 16×8，见 `CONTEXT.md`「首页布局」），组件注册表在 `frontend/src/components/widgets/builtinWidgets.ts` + `builtinWidgetMeta.ts`（welcome、agent-persona、music-player、report-bilibili/github/netease…、github-repos、friend-links 等）。
- 布局壳：`frontend/src/layouts/AppLayout.tsx` 已有壁纸层（`#bg-container > #wallpaper`，`hooks/useWallpaper.ts` 805 行、`useEvocativeWallpaper.ts` 1294 行，壁纸取色写 `--color-*`）、NavigationIsland、SiteFooter。
- 主题：Tailwind v4（`styles/tailwind.css` 用 `@config` 引用 `tailwind.config.mjs`）+ CSS 变量（`styles/theme.css` 1052 行，含 `.glass`/`.glass-surface`/`.glass-liquid` 毛玻璃体系、`html[data-surface]` 表面主题、`--music-*` 封面取色）。性能分级在 `styles/performance.css` + `hooks/useAnimationLevel.ts` / `usePerformanceProfile.ts`，动画协调器在 `hooks/animation/`。
- 音乐：`hooks/useMusicPlayer.tsx` + `hooks/musicPlayer/`（useLyrics 歌词、useCoverColors 封面取色）、`components/widgets/MusicPlayerWidget.tsx`（1211 行）。平台聚合：report 卡体系 `components/widgets/reportCard/`（含 `platforms/netease.tsx`），后端平台凭据/启用两层见 `CONTEXT.md`「外部平台」。
- 2.5D 角色：`figure/` 子模块（myriad-figure）+ `frontend/packages/figure-interface/` 契约，首页角色小组件 `components/widgets/MeropeWidget.tsx`。子模块需 `git submodule update --init` 后才能构建（core/figure/tapp）。
- 构建：pnpm workspace（`frontend/pnpm-workspace.yaml`：`.`、`../figure`、`packages/figure-interface`、`../tapp/runtime`），`pnpm build` = vite build；另有首页首屏预算脚本 `scripts/home-budget.mjs`。

## 第一批已落地（本分支）

新目录 `frontend/src/components/hub/`（前端代码由 Antigravity Gemini 4 Neon 生成，人工审查整合）：

- `HubHome.tsx`：聚合站首页——顶栏（渐变站名/导航/效果切换）、舞台区（动态渐变大标题、打字机副标题、Live2D/2.5D 角色位占位、字幕条）、三列主区（左个人卡：GitHub huoli233、B站燃小银、跳转站点；中文章+视频卡；右 Komari 监控卡+动态卡）、底坞、页脚；卡片入场错落 + IntersectionObserver 滚动显现；光标轨迹光点 + 点击像素爆开。`views/Home.tsx` 默认渲染 HubHome，`?classic=1` 回到原小组件宫格（ClassicHome 未改动）。
- `EffectsCanvas.tsx`：效果管理器，同一时间一个 Canvas，代码雨/像素点漂移/樱花飘落/关，移动端减粒子，`prefers-reduced-motion` 与页面隐藏时停。
- `HubLoader.tsx`：开场光幕 + HUOLI HUB 逐字亮起 + 进度条，可跳过，sessionStorage 标记再次访问只淡入，最长 2.2s。
- `MusicDock.tsx`：网易云底坞占位——封面旋转、均衡器、切歌、歌词字幕逐行高亮（模拟进度）。
- `KomariCard.tsx`：CPU/内存/磁盘/流量 + 电信/联通/移动延迟丢包条，模拟数据每 3s 抖动，props 可传真实数据。
- `BugEasterEgg.tsx`：Bug 彩蛋按钮，故障抖动 + RGB 分离 + SVG 状态图/台词轮换。
- `data.ts` / `hub.css`：占位数据与全套样式（深靛蓝 `#0a0e27` + 粉 `#ff7ac8`/蓝 `#5ac8fa` 渐变、毛玻璃卡、悬停发光倾斜、渐变流动标题、骨架 shimmer、移动端单列，类名 `hub-` 前缀不污染全局）。

## 下一批待做

1. Komari 真实数据：自部署 Komari 后，后端加只读代理接口（密钥不进前端，遵守 AGENTS.md「密钥不进沙箱」），KomariCard 改 props 注入真实三网探测数据。
2. 网易云真实接口：复用现有平台凭据与 `useMusicPlayer`/`useLyrics`，MusicDock 接真实歌单/播放/歌词；私人歌单与 VIP 需登录 Cookie，部分歌曲版权受限。
3. Live2D/2.5D 角色：接入 `figure/` 渲染层（MeropeWidget 现有链路）或 Cubism 模型，角色待机/眨眼/口型 + 台词字幕与音乐坞联动；素材待用户提供。
4. 动态视频壁纸：AppLayout 壁纸层扩展 video 源（现为图片取色），与 EffectsCanvas 互斥降级（移动端静态图）。
5. 文章/视频/动态真实数据：接博客（/blog Hugo 导出）与 B站动态接口，替换 data.ts 占位。
6. 骨架屏与页面过渡：Hub 卡片数据加载骨架、路由过渡动画与现有 `styles/page-transitions.css` 对齐。

## 性能降级策略

- 单 Canvas + 粒子数按视口/DPR 缩放；页面隐藏停帧；`prefers-reduced-motion` 全关（效果/轨迹/爆开/入场动画）。
- HubHome 懒加载（lazy chunk），不进首页首屏静态依赖；后续跑 `pnpm test:home-budget` 校验预算。
- 毛玻璃 blur 移动端降低半径（hub.css 断点内），与现有 `data-perf-mode='exlight'` 分级后续打通。

## 待用户确认

- 主色调：暂定深靛蓝 + 粉蓝（Kisara 风），可改。
- 角色素材（立绘/Live2D 模型）、跳转站点清单、域名、动态壁纸视频素材。
- 参考站 Yuimi Lab 克隆截至本批仍未完成（无提交），仅按已知结构借鉴，未读其源码。
