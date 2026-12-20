# Hub 后端接口约定（聚合站魔改）

前端（Gemini 4 Neon）按本文对接；后端实现：`backend/src/api/hub.rs`（gpt-6.3-astra 生成初稿，Muse 审查整合），路由挂在 `backend/src/router/authenticated.rs` 音乐代理同级，均为访客可读。

## 环境变量（部署时配置，不进代码仓库）

| 变量 | 必填 | 说明 |
|---|---|---|
| `KOMARI_BASE_URL` | 否 | Komari 面板地址，如 `https://komari.example.com`。未配置时监控接口返回 `not_configured`，前端显示「未配置」占位，不要显示假数据 |
| `KOMARI_API_TOKEN` | 否 | Komari API Token，只在后端出站请求中使用，永不返回前端。配置 Token 时 `KOMARI_BASE_URL` 必须 HTTPS（本机回环除外），否则返回 `komari_insecure_url` |
| `KOMARI_NODE_UUID` | 否 | 只展示该节点；不填展示全部节点 |
| `NETEASE_COOKIE` / `MUSIC_U` | 否 | 网易云登录 Cookie。公开歌单免登录；私人歌单、VIP 歌曲需要。只报「是否已配置」，不回显 |
| `HUB_CHARACTER_LINES_JSON` | 否 | 角色台词数组 JSON：`[{"text":"...","mood":"normal|happy|bug|...","duration_ms":3000}]`，`mood` 供角色/Bug 彩蛋切图 |

## 接口清单

### GET /api/hub/status
配置状态与接口清单。`configured.komari` / `configured.netease_cookie` 为布尔；`endpoints` 为各接口路径；`server_time` 为 RFC3339。

### GET /api/hub/komari/status
Komari 监控统一 JSON，前端监控卡直接消费：

- 未配置：`200 {configured:false, status:"not_configured", message, nodes:[]}`
- 成功：`200 {configured:true, status:"ok", stale:false, fetched_at, nodes:[...]}`，15 秒进程内缓存（命中时多 `cached:true`）
- 上游失败：有旧缓存返回旧数据加 `stale:true`；无缓存 `502 {configured:true, status:"upstream_error", code:"komari_upstream_error", nodes:[]}`
- 节点结构：`{uuid, name, online, region, os, uptime_seconds, cpu:{usage_percent}, memory:{used_bytes,total_bytes,usage_percent}, disk:{...}, network:{total_up_bytes,total_down_bytes}, carriers:[{id:"telecom|unicom|mobile", name:"电信|联通|移动", latency_ms, loss_percent}]}`
- 取不到的字段为 `null`，前端显示 `—`；`carriers` 恒为三项，延迟/丢包为 `null` 时显示「暂无数据」
- 上游取数：`{KOMARI_BASE_URL}/api/nodes` + `/api/task/ping`，容错解析多种结构。注意（uncertain）：不同 Komari 版本的实时状态/Ping 记录接口可能不同，部署 Komari 后需按实际版本校准字段映射；当前实现按任务名（电信/联通/移动或 telecom/unicom/mobile、ct/cu/cm 词元）归类三网

### 网易云（复用已有代理，不新增）
- 歌单：`GET /api/proxy/music/netease/playlist/{id}`（播放器瘦队列，公开歌单免登录）
- 歌曲详情：`GET /api/proxy/music/netease/song/{id}`
- 播放链：`GET /api/proxy/music/netease/play-url/{id}`（默认 302 到 CDN，`?format=json` 返回 `{url}`；版权/VIP 不可播时上游无可用 URL，前端应提示「该歌曲暂不可播」并自动下一首）
- 原始歌词：`GET /api/proxy/music/netease/lyrics/{id}`；逐字歌词：`.../lyrics-verbatim/{id}`

### GET /api/hub/subtitle/lyrics/{id}
歌词字幕时间轴（后端已解析 LRC，前端字幕条按播放进度匹配 `start_ms <= t < end_ms` 高亮）：
`200 {song_id, source:"netease", cues:[{start_ms, end_ms|null, text, translation|null, kind:"lyric"}]}`；无歌词 `200 {code:"no_lyrics", cues:[]}`；上游失败 `502 {code:"lyrics_fetch_failed"}`；id 非法 `400 {code:"invalid_song_id"}`。

### GET /api/hub/subtitle/character
角色台词字幕：`200 {configured:bool, lines:[{text, mood, duration_ms}]}`。未配置 `configured:false, lines:[]`，前端用内置默认台词。`mood:"bug"` 时前端切 Bug 故障图 + 抖动动画。

## 前端对接要点
1. 首页加载先调 `/api/hub/status`，按 `configured` 决定监控卡/音乐坞显示真实数据还是占位。
2. 监控卡每 30 秒轮询 `/api/hub/komari/status`（后端已有 15 秒缓存，不要更高频）。
3. 音乐坞：歌单 → 播放链（json 格式）→ 字幕时间轴，三者并行取；不可播歌曲跳过并提示。
4. 字幕条两种来源共用 `SubtitleCue` 结构：歌词 `kind:"lyric"`，角色台词前端本地组装 `kind:"character"`。

## 待确认
- Komari 实际部署地址与版本（校准 `/api/nodes`、Ping 记录字段）
- 网易云歌单 ID、是否提供登录 Cookie（私人歌单/VIP）
- 角色台词清单与 mood 切图素材
