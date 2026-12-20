import { useEffect, useRef, useState } from 'react';
import { BUG_EASTER_EGG_STATES, type BugStateItem } from './data';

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

export function BugEasterEgg() {
  const [open, setOpen] = useState<boolean>(false);
  const [stateIndex, setStateIndex] = useState<number>(0);
  const [glitching, setGlitching] = useState<boolean>(false);
  const [triggerCount, setTriggerCount] = useState<number>(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerBug = () => {
    setOpen(true);
    setTriggerCount((c) => c + 1);

    setStateIndex((prev) => {
      if (BUG_EASTER_EGG_STATES.length <= 1) {
        return 0;
      }
      let next = Math.floor(Math.random() * BUG_EASTER_EGG_STATES.length);
      if (next === prev) {
        next = (prev + 1) % BUG_EASTER_EGG_STATES.length;
      }
      return next;
    });

    setGlitching(false);
    window.requestAnimationFrame(() => {
      setGlitching(true);
    });

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setGlitching(false);
    }, 680);
  };

  const current = BUG_EASTER_EGG_STATES[stateIndex];

  return (
    <div className="hub-bug-root">
      <button
        type="button"
        className={`hub-bug-trigger ${glitching ? 'hub-glitch-active' : ''}`}
        onClick={triggerBug}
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
        >
          <div className="hub-bug-panel-head">
            <span className="hub-bug-code" data-text={current.code}>
              {current.code}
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
                <BugFaceSvg mood={current.mood} />
              </div>
              <div className="hub-bug-avatar-layer hub-bug-avatar-layer--b" aria-hidden="true">
                <BugFaceSvg mood={current.mood} />
              </div>
              <div className="hub-bug-avatar-layer hub-bug-avatar-layer--main">
                <BugFaceSvg mood={current.mood} />
              </div>
            </div>

            <div className="hub-bug-copy">
              <div className="hub-bug-title" data-text={current.title}>
                {current.title}
              </div>
              <p className="hub-bug-quote">{current.quote}</p>
            </div>
          </div>

          <div className="hub-bug-footer">
            <span className="hub-bug-counter">触发次数 #{triggerCount}</span>
            <button type="button" className="hub-bug-reroll" onClick={triggerBug}>
              再抖一次
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BugEasterEgg;
