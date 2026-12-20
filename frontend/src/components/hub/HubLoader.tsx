import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';

export interface HubLoaderProps {
  onDone: () => void;
}

const SESSION_KEY = 'huoli_hub_loader_seen_v1';
const BRAND_TEXT = 'HUOLI HUB';
const MAX_DURATION_MS = 2200;
const FADE_DURATION_MS = 380;

function readSeenFlag(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenFlag(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, '1');
  } catch {
    // Ignore storage restriction in private contexts
  }
}

export function HubLoader({ onDone }: HubLoaderProps) {
  const [repeatVisit] = useState<boolean>(() => readSeenFlag());
  const [exiting, setExiting] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(() => (repeatVisit ? 100 : 0));
  const finishedRef = useRef<boolean>(false);
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const finishNow = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    writeSeenFlag();
    onDoneRef.current();
  }, []);

  const triggerExit = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    setProgress(100);
    setExiting(true);
    window.setTimeout(finishNow, FADE_DURATION_MS);
  }, [finishNow]);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (repeatVisit || prefersReducedMotion) {
      setExiting(true);
      const quickTimer = window.setTimeout(finishNow, repeatVisit ? 320 : 180);
      return () => {
        window.clearTimeout(quickTimer);
      };
    }

    const startTime = performance.now();
    const fillDuration = MAX_DURATION_MS - FADE_DURATION_MS - 80;
    let rafId: number | null = null;

    const updateProgress = (now: number) => {
      const ratio = Math.min(1, (now - startTime) / fillDuration);
      const eased = 1 - Math.pow(1 - ratio, 3);
      setProgress(Math.round(eased * 100));

      if (ratio < 1 && !finishedRef.current) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    rafId = window.requestAnimationFrame(updateProgress);

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, MAX_DURATION_MS - FADE_DURATION_MS);

    const hardCapTimer = window.setTimeout(finishNow, MAX_DURATION_MS);

    const handleSkipKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      triggerExit();
    };

    window.addEventListener('keydown', handleSkipKey);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.clearTimeout(exitTimer);
      window.clearTimeout(hardCapTimer);
      window.removeEventListener('keydown', handleSkipKey);
    };
  }, [finishNow, repeatVisit, triggerExit]);

  return (
    <div
      className={[
        'hub-loader',
        repeatVisit ? 'hub-loader--repeat' : '',
        exiting ? 'hub-loader--exiting' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      role="status"
      aria-live="polite"
      aria-label="正在载入 HUOLI HUB"
      onClick={triggerExit}
    >
      <div className="hub-loader-backdrop" aria-hidden="true" />

      {!repeatVisit && (
        <div className="hub-loader-content">
          <div className="hub-loader-eyebrow">INITIALIZING INDIGO ENERGY FIELD</div>

          <div className="hub-loader-title" aria-label={BRAND_TEXT}>
            {BRAND_TEXT.split('').map((char, index) => (
              <span
                key={`${char}-${index}`}
                className={char === ' ' ? 'hub-loader-char hub-loader-char--space' : 'hub-loader-char'}
                style={{ '--hub-char-index': index } as CSSProperties}
              >
                {char === ' ' ? '\u00A0' : char}
              </span>
            ))}
          </div>

          <div className="hub-loader-progress-wrap" aria-hidden="true">
            <div className="hub-loader-progress-track">
              <div
                className="hub-loader-progress-fill"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="hub-loader-progress-meta">
              <span>SYNCING MODULES</span>
              <span>{progress}%</span>
            </div>
          </div>

          <div className="hub-loader-hint">点击任意处或按任意键跳过</div>
        </div>
      )}
    </div>
  );
}

export default HubLoader;
