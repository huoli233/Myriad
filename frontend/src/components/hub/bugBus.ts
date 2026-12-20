/**
 * HUOLI HUB 全局异常 / 彩蛋事件总线。
 *
 * 各 BugEventKind 含义与典型发射方：
 * - 'api-error'      : 通用后端接口请求失败（5xx / 业务错误），由页面或数据请求层发射
 * - 'not-found'      : 目标资源或页面不存在（404），由路由或资源加载逻辑发射
 * - 'offline'        : 浏览器断网（window offline 事件），由 BugEasterEgg 监听或网络层发射
 * - 'music-error'    : 播放器音频加载/解码失败，由底坞音乐播放器发射
 * - 'komari-offline' : Komari 节点探针接口连接中断，由 KomariCard 在首次进入 error 态时发射
 * - 'build'          : 运行态/构建态未预期异常，由全局 ErrorBoundary 或异常捕获器发射
 * - 'manual'         : 用户主动点击彩蛋按钮或“再抖一次”触发的演示事件
 */

export type BugEventKind =
  | 'api-error'
  | 'not-found'
  | 'offline'
  | 'music-error'
  | 'komari-offline'
  | 'build'
  | 'manual';

export interface BugEvent {
  kind: BugEventKind;
  detail?: string;
  at: number;
}

export type BugEventHandler = (event: BugEvent) => void;

const listeners = new Set<BugEventHandler>();

const KNOWN_KINDS: ReadonlySet<string> = new Set<BugEventKind>([
  'api-error',
  'not-found',
  'offline',
  'music-error',
  'komari-offline',
  'build',
  'manual',
]);

/**
 * 发射事件。kind 按约定传 BugEventKind；为兼容动态字符串调用方也接受 string，
 * 未知 kind 归一化为 'api-error' 并把原 kind 前置进 detail，不丢信息。
 */
export function emitBugEvent(
  kind: BugEventKind | (string & {}),
  detail?: string,
): void {
  const known = KNOWN_KINDS.has(kind);
  const normalizedKind = (known ? kind : 'api-error') as BugEventKind;
  const normalizedDetail = known
    ? detail
    : detail
      ? `[${kind}] ${detail}`
      : `[${kind}]`;
  const event: BugEvent =
    normalizedDetail !== undefined
      ? { kind: normalizedKind, detail: normalizedDetail, at: Date.now() }
      : { kind: normalizedKind, at: Date.now() };

  const snapshot = Array.from(listeners);
  for (let i = 0; i < snapshot.length; i += 1) {
    try {
      snapshot[i](event);
    } catch (error) {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('[hub/bugBus] subscriber threw an error:', error);
      }
    }
  }
}

export function subscribeBugEvents(handler: BugEventHandler): () => void {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}
