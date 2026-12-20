export interface SocialLink {
  id: string;
  label: string;
  handle: string;
  url: string;
  platform: 'github' | 'bilibili';
  description: string;
}

export interface PortalSite {
  id: string;
  name: string;
  url: string;
  description: string;
  tag: string;
  status: 'online' | 'wip' | 'placeholder';
}

export interface ArticleItem {
  id: string;
  title: string;
  summary: string;
  date: string;
  category: string;
  readTime: string;
  tags: string[];
  url: string;
}

export interface VideoItem {
  id: string;
  title: string;
  platform: string;
  duration: string;
  views: string;
  publishedAt: string;
  badge: string;
  accent: 'pink' | 'blue' | 'mixed';
  url: string;
}

export interface MomentItem {
  id: string;
  content: string;
  timestamp: string;
  mood: string;
  tag: string;
}

export interface CarrierProbe {
  id: 'ct' | 'cu' | 'cm';
  name: string;
  code: string;
  latencyMs: number;
  packetLossPct: number;
}

export interface KomariData {
  nodeName: string;
  region: string;
  online: boolean;
  uptime: string;
  cpuPct: number;
  memoryPct: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  diskPct: number;
  diskUsedGb: number;
  diskTotalGb: number;
  trafficPct: number;
  trafficUsedGb: number;
  trafficQuotaGb: number;
  netUpMbps: number;
  netDownMbps: number;
  carriers: CarrierProbe[];
}

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  coverLabel: string;
  accentFrom: string;
  accentTo: string;
  lyrics: string[];
}

export interface BugStateItem {
  id: string;
  mood: 'dizzy' | 'bsod' | 'sweat' | 'feature';
  code: string;
  title: string;
  quote: string;
}

export const SITE_META = {
  siteName: 'HUOLI HUB',
  ownerName: 'huoli233 / 燃小银',
  tagline: '个人数字枢纽 · 代码、创作与像素星海',
  bio: '在深靛蓝夜色里折腾前端、动画、服务监控与二次元灵感的个人聚合空间。',
  avatarLabel: 'HL',
  location: 'CYBER / EARTH',
  typewriterLines: [
    'Code Rain · Pixel Drift · Sakura Night',
    '前端实验场 × 个人聚合站 × 创意工坊',
    '正在构建 Live2D / 2.5D 角色舞台中...',
    'GitHub @huoli233 · B站 @燃小银',
  ],
  stageSubtitles: [
    '「欢迎来到 HUOLI HUB，今晚的能量回路运行稳定。」',
    '「右上角可以随时切换代码雨、像素漂移或夜樱特效。」',
    '「角色舞台已预留 Live2D / 2.5D 接口，敬请期待实体降临。」',
    '「底坞播放器正在循环网易云歌单占位曲目，祝你浏览愉快。」',
  ],
} as const;

export const SOCIAL_LINKS: SocialLink[] = [
  {
    id: 'github',
    label: 'GitHub',
    handle: 'huoli233',
    url: 'https://github.com/huoli233',
    platform: 'github',
    description: '开源项目、实验代码与提交记录',
  },
  {
    id: 'bilibili',
    label: '哔哩哔哩',
    handle: '燃小银',
    url: 'https://b23.tv/eGKCG0t',
    platform: 'bilibili',
    description: '视频投稿、日常整活与动态分享',
  },
];

export const PORTAL_SITES: PortalSite[] = [
  {
    id: 'portal-blog',
    name: '星轨手记 · Blog',
    url: '#hub-articles',
    description: '技术笔记、折腾记录与图文长篇占位入口',
    tag: 'BLOG',
    status: 'placeholder',
  },
  {
    id: 'portal-lab',
    name: '前端实验室 · Lab',
    url: '#hub-stage',
    description: 'Canvas 动效、着色器与交互小玩具集合',
    tag: 'LAB',
    status: 'wip',
  },
  {
    id: 'portal-status',
    name: 'Komari 探针面板',
    url: '#hub-monitor',
    description: '节点负载、三网延迟与实时运行状态监测',
    tag: 'STATUS',
    status: 'online',
  },
  {
    id: 'portal-gallery',
    name: '像素收藏夹 · Vault',
    url: '#hub-videos',
    description: '二创切片、灵感冒泡与收藏书签占位站',
    tag: 'VAULT',
    status: 'placeholder',
  },
];

export const ARTICLE_PLACEHOLDERS: ArticleItem[] = [
  {
    id: 'art-1',
    title: '深靛蓝毛玻璃视觉语言：在低饱和夜色中平衡霓虹光感',
    summary: '记录 HUOLI HUB 配色系统、半透明渐变边框与动效降级策略的设计笔记（占位文章）。',
    date: '2026-12-18',
    category: '设计手记',
    readTime: '6 min',
    tags: ['CSS', 'Glassmorphism', 'UI'],
    url: '#hub-articles',
  },
  {
    id: 'art-2',
    title: 'Canvas 2D 多场景调度：代码雨、像素漂移与樱花飘落的性能实践',
    summary: '单 Canvas 生命周期复用、DPR 适配、移动端粒子折减与可见性暂停机制拆解（占位文章）。',
    date: '2026-12-12',
    category: '前端工程',
    readTime: '8 min',
    tags: ['Canvas', 'React 19', 'Perf'],
    url: '#hub-articles',
  },
  {
    id: 'art-3',
    title: '为个人主页接入 Komari 探针与三网延迟可视化卡片',
    summary: '如何设计轻量服务器状态卡，让 CPU/内存/磁盘/流量与三网丢包一眼可读（占位文章）。',
    date: '2026-12-05',
    category: '自托管',
    readTime: '5 min',
    tags: ['Komari', 'Monitor', 'Ops'],
    url: '#hub-articles',
  },
];

export const VIDEO_PLACEHOLDERS: VideoItem[] = [
  {
    id: 'vid-1',
    title: '【占位视频】从零搭建深靛蓝二次元风个人聚合站全记录',
    platform: 'Bilibili · 燃小银',
    duration: '12:48',
    views: '占位播放 · 4.2k',
    publishedAt: '3 天前',
    badge: 'DEVLOG',
    accent: 'pink',
    url: 'https://b23.tv/eGKCG0t',
  },
  {
    id: 'vid-2',
    title: '【占位视频】Canvas 夜樱与代码雨特效对比演示 + 帧率实测',
    platform: 'Bilibili · 燃小银',
    duration: '07:15',
    views: '占位播放 · 2.8k',
    publishedAt: '1 周前',
    badge: 'DEMO',
    accent: 'blue',
    url: 'https://b23.tv/eGKCG0t',
  },
];

export const MOMENT_PLACEHOLDERS: MomentItem[] = [
  {
    id: 'mom-1',
    content: '把 HUOLI HUB 的舞台区留给未来的 Live2D / 2.5D 看板角色，先上深靛蓝光幕与粉蓝渐变能量光预热。',
    timestamp: '刚刚',
    mood: '✨ 能量满格',
    tag: '#建站日常',
  },
  {
    id: 'mom-2',
    content: '测试了三套环境背景特效，切到樱花飘落配底坞音乐居然意外地很适合深夜写代码。',
    timestamp: '2 小时前',
    mood: '🌸 深夜摸鱼',
    tag: '#动效实验',
  },
  {
    id: 'mom-3',
    content: 'Komari 探针模拟数据先接上，等后端接口准备好就可以直接通过 props 喂真实节点状态了。',
    timestamp: '昨天 23:14',
    mood: '🛰️ 运维中',
    tag: '#自托管',
  },
];

export const KOMARI_MOCK_DATA: KomariData = {
  nodeName: 'komari-edge-01',
  region: 'Tokyo · JP',
  online: true,
  uptime: '42d 16h 08m',
  cpuPct: 34.6,
  memoryPct: 58.2,
  memoryUsedGb: 4.66,
  memoryTotalGb: 8.0,
  diskPct: 46.5,
  diskUsedGb: 74.4,
  diskTotalGb: 160.0,
  trafficPct: 31.8,
  trafficUsedGb: 636,
  trafficQuotaGb: 2000,
  netUpMbps: 18.4,
  netDownMbps: 42.9,
  carriers: [
    {
      id: 'ct',
      name: '电信',
      code: 'CT',
      latencyMs: 56,
      packetLossPct: 0.2,
    },
    {
      id: 'cu',
      name: '联通',
      code: 'CU',
      latencyMs: 48,
      packetLossPct: 0.0,
    },
    {
      id: 'cm',
      name: '移动',
      code: 'CM',
      latencyMs: 64,
      packetLossPct: 0.6,
    },
  ],
};

export const NETEASE_PLAYLIST: TrackItem[] = [
  {
    id: 'track-1',
    title: '夜航星尘 (Night Indigo Mix)',
    artist: '燃小银 · 网易云歌单占位',
    album: 'HUOLI HUB OST Vol.01',
    durationSec: 214,
    coverLabel: '01',
    accentFrom: '#ff7ac8',
    accentTo: '#5ac8fa',
    lyrics: [
      '深靛蓝的夜幕缓缓落下来',
      '光标在像素星海里轻轻点亮',
      '风穿过代码雨织成的霓虹窗',
      '把未完成的灵感折成纸飞机',
      '听见粉色与青蓝交汇的节拍',
      '屏幕微光照亮此刻的静谧港湾',
      '下一段旋律正在云端悄悄加载',
      '直到清晨到来前都保持在线',
    ],
  },
  {
    id: 'track-2',
    title: '樱色回路 (Sakura Circuit)',
    artist: 'Cyber Lo-Fi · 网易云歌单占位',
    album: 'Neon Petals EP',
    durationSec: 188,
    coverLabel: '02',
    accentFrom: '#ff8fd2',
    accentTo: '#9b7bff',
    lyrics: [
      '花瓣沿着帧率曲线缓缓飘落',
      '键盘敲击声与合成器轻轻合拍',
      '玻璃卡片映出远方节点的微光',
      '每一次刷新都是一场温柔重逢',
      '把心跳写成 60fps 的小小诗行',
      '在半透明边界之外自由游荡',
    ],
  },
  {
    id: 'track-3',
    title: '零点编译 (Compile at 00:00)',
    artist: 'huoli233 Radio · 网易云歌单占位',
    album: 'Strict Mode Sessions',
    durationSec: 236,
    coverLabel: '03',
    accentFrom: '#5ac8fa',
    accentTo: '#62f5c6',
    lyrics: [
      '零点钟声响起，类型检查全部通过',
      '三网延迟平稳得像湖面没有波澜',
      '耳机里循环着最熟悉的副歌段落',
      '像素火花在指尖点击处轻轻绽放',
      '把今晚的小小奇迹存进本地宇宙',
      '明天醒来再继续下一章冒险',
    ],
  },
];

export const BUG_EASTER_EGG_STATES: BugStateItem[] = [
  {
    id: 'bug-feature',
    mood: 'feature',
    code: 'ERR_NOT_A_BUG',
    title: '特性确认中...',
    quote: '「这不是 Bug，这是我们精心调教的隐藏量子特性！」',
  },
  {
    id: 'bug-dizzy',
    mood: 'dizzy',
    code: 'WARN_PIXEL_DRIFT',
    title: '信号轻微串台',
    quote: '「呜哇！像素通道刚刚打了个喷嚏，画面抖一下就好了。」',
  },
  {
    id: 'bug-bsod',
    mood: 'bsod',
    code: '0x233_COFFEE_LOW',
    title: '咖啡因不足警告',
    quote: '「检测到程序员咖啡因余量低于 5%，建议立即投喂奶茶。」',
  },
  {
    id: 'bug-sweat',
    mood: 'sweat',
    code: 'WORKS_ON_MY_NODE',
    title: '本地明明好好的',
    quote: '「奇怪，刚才在我这台机器上跑得比樱花还丝滑来着……」',
  },
];
