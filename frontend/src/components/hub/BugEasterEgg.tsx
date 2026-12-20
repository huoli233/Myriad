import { useCallback, useEffect, useRef, useState, type FocusEvent } from 'react';
import {
  emitBugEvent,
  subscribeBugEvents,
  type BugEvent,
  type BugEventKind,
} from './bugBus';
import { BUG_EASTER_EGG_STATES, type BugStateItem } from './data';
import './hub-stage.css';

type RealBugKind = Exclude<BugEventKind, 'manual'>;

interface BugOverride {
  mood: BugStateItem['mood'];
  code: string;
  title: string;
  quote: string;
  sourceLabel: string;
}

interface ActiveBugView {
  mood: BugStateItem['mood'];
  code: string;
  title: string;
  quote: string;
  detail?: string;
  sourceLabel: string;
  autoDismissMs: number | null;
  triggerId: number;
}

const REAL_EVENT_AUTO_DISMISS_MS = 6000;
const ONLINE_RECOVERY_DISMISS_MS = 3500;
const THROTTLE_WINDOW_MS = 3000;
const MAX_DETAIL_LEN = 120;

const BUG_KIND_OVERRIDES: Record<RealBugKind, BugOverride> = {
  'api-error': {
    mood: 'bsod',
    code: 'ERR_API_FAULT',
    title: '接口信号异常',
    quote: '「后端接口刚刚打了个盹，稍等片刻再重试看看。」',
    sourceLabel: '接口异常',
  },
  'not-found': {
    mood: 'dizzy',
    code: 'ERR_404_LOST',
    title: '目标坐标迷路了',
    quote: '「这片星域里没找到对应资源，可能已经迁往新维度。」',
    sourceLabel: '资源缺失',
  },
  offline: {
    mood: 'sweat',
    code: 'ERR_NET_OFFLINE',
    title: '网络连接已断开',
    quote: '「与外界的通信链路暂时中断，已切入离线待机状态。」',
    sourceLabel: '网络离线',
  },
  'music-error': {
    mood: 'dizzy',
    code: 'ERR_AUDIO_STREAM',
    title: '音轨解码受阻',
    quote: '「播放器的旋律流突然卡壳了，切一首或检查音频源吧。」',
    sourceLabel: '音频异常',
  },
  'komari-offline': {
    mood: 'sweat',
    code: 'ERR_KOMARI_DOWN',
    title: 'Komari 探针失联',
    quote: '「探针节点暂时没有回音，正在按退避策略尝试重连……」',
    sourceLabel: 'Komari 探针',
  },
  build: {
    mood: 'bsod',
    code: 'ERR_RUNTIME_BUILD',
    title: '运行态异常捕获',
    quote: '「捕获到一条未预期异常，特性回路正在紧急自检中。」',
    sourceLabel: '运行态',
  },
};

const ONLINE_RECOVERY_STATE: BugOverride = {
  mood: 'feature',
  code: 'NET_RECOVERED',
  title: '连接已恢复',
  quote: '「网络链路已重新接通，各项信号恢复正常传输！」',
  sourceLabel: '网络恢复',
};

function truncateDetail(detail?: string): string | undefined {
  if (!detail) {
    return undefined;
  }
  const normalized = detail.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.length <= MAX_DETAIL_LEN) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_DETAIL_LEN - 1)}…`;
}

function BugFaceSvg({ mood }: { mood: BugStateItem['mood'] }) {
  return (
    <svg
      className="hub-bug-svg"
      viewBox="0 0 96 96"
      width="76"
      height="76"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hubBugBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1b2254" />
          <stop offset="100%" stopColor="#0d1233" />
        </linearGradient>
        <linearGradient id="hubBugStroke" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ff7ac8" />
          <stop offset="100%" stopColor="#5ac8fa" />
        </linearGradient>
      </defs>

      <rect
        x="8"
        y="12"
        width="80"
        height="72"
        rx="18"
        fill="url(#hubBugBg)"
        stroke="url(#hubBugStroke)"
        strokeWidth="2.5"
      />
      <path d="M30 12 L24 4 M66 12 L72 4" stroke="#5ac8fa" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="24" cy="4" r="2.5" fill="#ff7ac8" />
      <circle cx="72" cy="4" r="2.5" fill="#5ac8fa" />

      {mood === 'feature' && (
        <>
          <rect x="20" y="34" width="23" height="12" rx="4" fill="#090d24" stroke="#5ac8fa" strokeWidth="2" />
          <rect x="53" y="34" width="23" height="12" rx="4" fill="#090d24" stroke="#ff7ac8" strokeWidth="2" />
          <line x1="43" y1="40" x2="53" y2="40" stroke="#e2e8ff" strokeWidth="2" />
          <line x1="25" y1="38" x2="36" y2="38" stroke="#5ac8fa" strokeWidth="1.6" />
          <line x1="58" y1="38" x2="69" y2="38" stroke="#ff7ac8" strokeWidth="1.6" />
          <path d="M35 61 Q48 70 61 59" fill="none" stroke="#ff7ac8" strokeWidth="3" strokeLinecap="round" />
        </>
      )}

      {mood === 'dizzy' && (
        <>
          <path d="M27 35 L39 47 M39 35 L27 47" stroke="#ff7ac8" strokeWidth="3" strokeLinecap="round" />
          <path d="M57 35 L69 47 M69 35 L57 47" stroke="#5ac8fa" strokeWidth="3" strokeLinecap="round" />
          <path
            d="M32 62 Q38 56 44 62 T56 62 T64 62"
            fill="none"
            stroke="#e2e8ff"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </>
      )}

      {mood === 'bsod' && (
        <>
          <rect x="20" y="28" width="56" height="40" rx="8" fill="#13337a" stroke="#5ac8fa" strokeWidth="1.8" />
          <text x="29" y="53" fill="#ffffff" fontSize="18" fontFamily="monospace" fontWeight="700">
            :(
          </text>
          <line x1="50" y1="42" x2="68" y2="42" stroke="#5ac8fa" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="50" y1="50" x2="64" y2="50" stroke="#ff7ac8" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="50" y1="58" x2="61" y2="58" stroke="#9ec5ff" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {mood === 'sweat' && (
        <>
          <circle cx="34" cy="42" r="4.5" fill="#5ac8fa" />
          <circle cx="62" cy="42" r="4.5" fill="#5ac8fa" />
          <path d="M72 24 C76 30 76 34 72 34 C68 34 68 30 72 24 Z" fill="#5ac8fa" />
          <ellipse cx="48" cy="61" rx="9" ry="5" fill="none" stroke="#ff7ac8" strokeWidth="2.6" />
        </>
      )}
    </svg>
  );
}

const INITIAL_STATE = BUG_EASTER_EGG_STATES[0];

export function BugEasterEgg() {
  const [open, setOpen] = useState<boolean>(false);
  const [glitching, setGlitching] = useState<boolean>(false);
  const [triggerCount, setTriggerCount] = useState<number>(0);
  const [panelPaused, setPanelPaused] = useState<boolean>(false);
  const [activeView, setActiveView] = useState<ActiveBugView>(() => ({
    mood: INITIAL_STATE.mood,
    code: INITIAL_STATE.code,
    title: INITIAL_STATE.title,
    quote: INITIAL_STATE.quote,
    sourceLabel: '手动演示',
    autoDismissMs: null,
    triggerId: 0,
  }));

  const manualIndexRef = useRef<number>(0);
  const triggerIdRef = useRef<number>(0);
  const glitchTimerRef = useRef<number | null>(null);
  const glitchRafRef = useRef<number | null>(null);
  const lastKindTriggerRef = useRef<Partial<Record<BugEventKind, number>>>({});
  const hoveringRef = useRef<boolean>(false);
  const focusedRef = useRef<boolean>(false);

  const playGlitch = useCallback(() => {
    setGlitching(false);
    if (glitchRafRef.current !== null) {
      window.cancelAnimationFrame(glitchRafRef.current);
    }
    glitchRafRef.current = window.requestAnimationFrame(() => {
      glitchRafRef.current = null;
      setGlitching(true);
    });

    if (glitchTimerRef.current !== null) {
      window.clearTimeout(glitchTimerRef.current);
    }
    glitchTimerRef.current = window.setTimeout(() => {
      glitchTimerRef.current = null;
      setGlitching(false);
    }, 680);
  }, []);

  const presentView = useCallback(
    (view: Omit<ActiveBugView, 'triggerId'>, countTrigger: boolean) => {
      triggerIdRef.current += 1;
      setActiveView({
        ...view,
        triggerId: triggerIdRef.current,
      });
      setOpen(true);
      if (countTrigger) {
        setTriggerCount((c) => c + 1);
      }
      playGlitch();
    },
    [playGlitch],
  );

  // 清理故障抖动定时器
  useEffect(() => {
    return () => {
      if (glitchTimerRef.current !== null) {
        window.clearTimeout(glitchTimerRef.current);
      }
      if (glitchRafRef.current !== null) {
        window.cancelAnimationFrame(glitchRafRef.current);
      }
    };
  }, []);

  // 面板关闭时重置 hover/focus 暂停标记
  useEffect(() => {
    if (!open) {
      hoveringRef.current = false;
      focusedRef.current = false;
      setPanelPaused(false);
    }
  }, [open]);

  // 真实事件自动关闭计时器（鼠标悬停或键盘聚焦面板时暂停）
  useEffect(() => {
    if (!open || activeView.autoDismissMs === null || panelPaused) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setOpen(false);
    }, activeView.autoDismissMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [open, activeView.autoDismissMs, activeView.triggerId, panelPaused]);

  // 订阅全局 bugBus 事件
  useEffect(() => {
    const handleEvent = (event: BugEvent) => {
      if (event.kind === 'manual') {
        if (BUG_EASTER_EGG_STATES.length > 1) {
          let next = Math.floor(Math.random() * BUG_EASTER_EGG_STATES.length);
          if (next === manualIndexRef.current) {
            next = (manualIndexRef.current + 1) % BUG_EASTER_EGG_STATES.length;
          }
          manualIndexRef.current = next;
        } else {
          manualIndexRef.current = 0;
        }

        const picked = BUG_EASTER_EGG_STATES[manualIndexRef.current] ?? INITIAL_STATE;
        const detail = truncateDetail(event.detail);
        presentView(
          {
            mood: picked.mood,
            code: picked.code,
            title: picked.title,
            quote: picked.quote,
            ...(detail ? { detail } : {}),
            sourceLabel: '手动演示',
            autoDismissMs: null,
          },
          true,
        );
        return;
      }

      // 同类真实事件在 3s 窗口内节流合并，避免轮询或连续报错刷屏
      const now = event.at || Date.now();
      const lastAt = lastKindTriggerRef.current[event.kind];
      if (lastAt !== undefined && now - lastAt < THROTTLE_WINDOW_MS) {
        return;
      }
      lastKindTriggerRef.current[event.kind] = now;

      const mapped = BUG_KIND_OVERRIDES[event.kind];
      const detail = truncateDetail(event.detail);
      presentView(
        {
          mood: mapped.mood,
          code: mapped.code,
          title: mapped.title,
          quote: mapped.quote,
          ...(detail ? { detail } : {}),
          sourceLabel: mapped.sourceLabel,
          autoDismissMs: REAL_EVENT_AUTO_DISMISS_MS,
        },
        true,
      );
    };

    return subscribeBugEvents(handleEvent);
  }, [presentView]);

  // 监听浏览器 online / offline 状态变化
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleOffline = () => {
      emitBugEvent('offline', '浏览器检测到网络连接已断开');
    };

    const handleOnline = () => {
      presentView(
        {
          mood: ONLINE_RECOVERY_STATE.mood,
          code: ONLINE_RECOVERY_STATE.code,
          title: ONLINE_RECOVERY_STATE.title,
          quote: ONLINE_RECOVERY_STATE.quote,
          sourceLabel: ONLINE_RECOVERY_STATE.sourceLabel,
          autoDismissMs: ONLINE_RECOVERY_DISMISS_MS,
        },
        false,
      );
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [presentView]);

  const triggerManualBug = useCallback(() => {
    emitBugEvent('manual');
  }, []);

  const syncPaused = useCallback(() => {
    setPanelPaused(hoveringRef.current || focusedRef.current);
  }, []);

  const handlePanelMouseEnter = useCallback(() => {
    hoveringRef.current = true;
    syncPaused();
  }, [syncPaused]);

  const handlePanelMouseLeave = useCallback(() => {
    hoveringRef.current = false;
    syncPaused();
  }, [syncPaused]);

  const handlePanelFocus = useCallback(() => {
    focusedRef.current = true;
    syncPaused();
  }, [syncPaused]);

  const handlePanelBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const nextTarget = event.relatedTarget;
      if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
        focusedRef.current = false;
        syncPaused();
      }
    },
    [syncPaused],
  );

  return (
    <div className="hub-bug-root">
      <button
        type="button"
        className={`hub-bug-trigger ${glitching ? 'hub-glitch-active' : ''}`}
        onClick={triggerManualBug}
        data-text="遇到Bug了？"
        aria-expanded={open}
      >
        <span className="hub-bug-trigger-icon" aria-hidden="true">
          ⚡
        </span>
        <span>遇到Bug了？</span>
      </button>

      {open && (
        <div
          className={`hub-bug-panel hub-card ${glitching ? 'hub-glitch-active' : ''}`}
          role="dialog"
          aria-label="Bug 彩蛋状态"
          onMouseEnter={handlePanelMouseEnter}
          onMouseLeave={handlePanelMouseLeave}
          onFocus={handlePanelFocus}
          onBlur={handlePanelBlur}
        >
          <div className="hub-bug-panel-head">
            <span className="hub-bug-code" data-text={activeView.code}>
              {activeView.code}
            </span>
            <button
              type="button"
              className="hub-bug-close"
              onClick={() => setOpen(false)}
              aria-label="关闭 Bug 彩蛋面板"
            >
              ×
            </button>
          </div>

          <div className="hub-bug-body">
            <div className="hub-bug-avatar-wrap">
              <div className="hub-bug-avatar-layer hub-bug-avatar-layer--r" aria-hidden="true">
                <BugFaceSvg mood={activeView.mood} />
              </div>
              <div className="hub-bug-avatar-layer hub-bug-avatar-layer--b" aria-hidden="true">
                <BugFaceSvg mood={activeView.mood} />
              </div>
              <div className="hub-bug-avatar-layer hub-bug-avatar-layer--main">
                <BugFaceSvg mood={activeView.mood} />
              </div>
            </div>

            <div className="hub-bug-copy">
              <div className="hub-bug-title" data-text={activeView.title}>
                {activeView.title}
              </div>
              <p className="hub-bug-quote">{activeView.quote}</p>
              {activeView.detail && (
                <p className="hub-bug-detail" title={activeView.detail}>
                  {activeView.detail}
                </p>
              )}
            </div>
          </div>

          <div className="hub-bug-footer">
            <span className="hub-bug-counter">
              触发次数 #{triggerCount}
              <span className="hub-bug-source"> · {activeView.sourceLabel}</span>
            </span>
            <button type="button" className="hub-bug-reroll" onClick={triggerManualBug}>
              再抖一次
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BugEasterEgg;
