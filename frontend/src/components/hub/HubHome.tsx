import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { BugEasterEgg } from './BugEasterEgg';
import { PORTAL_SITES, SITE_META, SOCIAL_LINKS } from './data';
import { emitBugEvent } from './bugBus';
import { ArticlesSection, MomentsSection, VideosSection } from './HubSections';
import { StageFigure } from './StageFigure';
import { usePerfTier } from './usePerfTier';
import { useVideoWallpaperActive, VideoWallpaper } from './VideoWallpaper';
import { EffectsCanvas, type HubEffect } from './EffectsCanvas';
import { HubLoader } from './HubLoader';
import { KomariCard } from './KomariCard';
import { MusicDock } from './MusicDock';
import './hub.css';

interface TrailDot {
  id: number;
  x: number;
  y: number;
  hue: 'pink' | 'blue';
}

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  color: string;
}

const EFFECT_OPTIONS: Array<{ value: HubEffect; label: string }> = [
  { value: 'code-rain', label: '代码雨' },
  { value: 'pixels', label: '像素' },
  { value: 'sakura', label: '樱花' },
  { value: 'off', label: '关' },
];

const NAV_LINKS = [
  { href: '#hub-stage', label: '舞台' },
  { href: '#hub-portals', label: '站点' },
  { href: '#hub-articles', label: '文章' },
  { href: '#hub-videos', label: '视频' },
  { href: '#hub-monitor', label: '监控' },
  { href: '#hub-moments', label: '动态' },
];

const BURST_COLORS = ['#ff7ac8', '#5ac8fa', '#b388ff', '#ffd6ef', '#b8ebff'];

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setReduced(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  return reduced;
}

function useTypewriter(lines: readonly string[], reducedMotion: boolean): string {
  const [lineIndex, setLineIndex] = useState<number>(0);
  const [charCount, setCharCount] = useState<number>(0);
  const [deleting, setDeleting] = useState<boolean>(false);

  useEffect(() => {
    if (reducedMotion || lines.length === 0) {
      return undefined;
    }

    const currentLine = lines[lineIndex % lines.length];
    let delay = deleting ? 36 : 72;

    if (!deleting && charCount === currentLine.length) {
      delay = 1900;
    } else if (deleting && charCount === 0) {
      delay = 320;
    }

    const timer = window.setTimeout(() => {
      if (!deleting) {
        if (charCount < currentLine.length) {
          setCharCount((c) => c + 1);
        } else {
          setDeleting(true);
        }
      } else if (charCount > 0) {
        setCharCount((c) => c - 1);
      } else {
        setDeleting(false);
        setLineIndex((idx) => (idx + 1) % lines.length);
      }
    }, delay);

    return () => {
      window.clearTimeout(timer);
    };
  }, [charCount, deleting, lineIndex, lines, reducedMotion]);

  if (lines.length === 0) {
    return '';
  }
  if (reducedMotion) {
    return lines[0];
  }
  return lines[lineIndex % lines.length].slice(0, charCount);
}

function useCursorTrail(disabled: boolean): TrailDot[] {
  const [dots, setDots] = useState<TrailDot[]>([]);
  const nextIdRef = useRef<number>(1);
  const lastEmitRef = useRef<number>(0);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (disabled) {
      setDots([]);
      return undefined;
    }

    const pointerFineQuery = window.matchMedia('(pointer: fine)');

    const handleMouseMove = (event: MouseEvent) => {
      if (!pointerFineQuery.matches || window.innerWidth < 768) {
        return;
      }
      const now = performance.now();
      if (now - lastEmitRef.current < 36) {
        return;
      }
      lastEmitRef.current = now;

      const id = nextIdRef.current;
      nextIdRef.current += 1;
      const dot: TrailDot = {
        id,
        x: event.clientX,
        y: event.clientY,
        hue: id % 2 === 0 ? 'pink' : 'blue',
      };

      setDots((prev) => [...prev.slice(-14), dot]);

      const timer = window.setTimeout(() => {
        timersRef.current.delete(timer);
        setDots((prev) => prev.filter((item) => item.id !== id));
      }, 520);
      timersRef.current.add(timer);
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current.clear();
    };
  }, [disabled]);

  return dots;
}

function useClickPixelBurst(disabled: boolean): BurstParticle[] {
  const [particles, setParticles] = useState<BurstParticle[]>([]);
  const nextIdRef = useRef<number>(1);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (disabled) {
      setParticles([]);
      return undefined;
    }

    const handleClick = (event: MouseEvent) => {
      if (event.button !== 0) {
        return;
      }

      const count = window.innerWidth < 768 ? 6 : 10;
      const batch: BurstParticle[] = [];

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const dist = 22 + Math.random() * 34;
        const id = nextIdRef.current;
        nextIdRef.current += 1;
        batch.push({
          id,
          x: event.clientX,
          y: event.clientY,
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist),
          size: 4 + Math.floor(Math.random() * 4),
          color: BURST_COLORS[i % BURST_COLORS.length],
        });
      }

      const batchIds = new Set(batch.map((p) => p.id));
      setParticles((prev) => [...prev.slice(-24), ...batch]);

      const timer = window.setTimeout(() => {
        timersRef.current.delete(timer);
        setParticles((prev) => prev.filter((item) => !batchIds.has(item.id)));
      }, 560);
      timersRef.current.add(timer);
    };

    window.addEventListener('click', handleClick, { passive: true });

    return () => {
      window.removeEventListener('click', handleClick);
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current.clear();
    };
  }, [disabled]);

  return particles;
}

function SocialIcon({ platform }: { platform: 'github' | 'bilibili' }) {
  if (platform === 'github') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 2C6.48 2 2 6.58 2 12.24c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-1.05-.01-1.9-2.78.62-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.34 9.34 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.24C22 6.58 17.52 2 12 2z"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M7.17 4.21a1 1 0 0 1 1.41.06L10.3 6h3.4l1.72-1.73a1 1 0 1 1 1.42 1.41L16.52 6H18a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4h1.48l-.37-.38a1 1 0 0 1 .06-1.41zM6 8a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2H6zm2.5 3.25a1.25 1.25 0 0 1 1.25 1.25v1.5a1.25 1.25 0 1 1-2.5 0v-1.5a1.25 1.25 0 0 1 1.25-1.25zm7 0a1.25 1.25 0 0 1 1.25 1.25v1.5a1.25 1.25 0 1 1-2.5 0v-1.5a1.25 1.25 0 0 1 1.25-1.25z"
      />
    </svg>
  );
}

export function HubHome() {
  const [loaderDone, setLoaderDone] = useState<boolean>(false);
  const [effect, setEffect] = useState<HubEffect>('sakura');
  const [subtitleIndex, setSubtitleIndex] = useState<number>(0);
  const [liveSubtitle, setLiveSubtitle] = useState<string>('');
  const [characterLines, setCharacterLines] = useState<string[]>([]);
  const perfTier = usePerfTier();
  const videoActive = useVideoWallpaperActive();
  const particleScale =
    perfTier === 'saver' ? 0.15 : perfTier === 'balanced' ? 0.5 : videoActive ? 0.35 : 1;

  // 角色台词：后端 /api/hub/subtitle/character，未配置用内置默认台词
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/hub/subtitle/character', {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { lines?: Array<{ text?: string; mood?: string }> } | null) => {
        const lines = (body?.lines ?? [])
          .map((l) => (typeof l.text === 'string' ? l.text.trim() : ''))
          .filter(Boolean);
        if (lines.length > 0) setCharacterLines(lines);
        if (body?.lines?.some((l) => l.mood === 'bug')) {
          emitBugEvent('manual', '角色台词 mood=bug');
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const typedSubtitle = useTypewriter(SITE_META.typewriterLines, reducedMotion);
  const trailDots = useCursorTrail(reducedMotion);
  const burstParticles = useClickPixelBurst(reducedMotion);

  const handleLoaderDone = useCallback(() => {
    setLoaderDone(true);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setSubtitleIndex((idx) => (idx + 1) % SITE_META.stageSubtitles.length);
    }, 5200);

    return () => {
      window.clearInterval(timer);
    };
  }, [reducedMotion]);

  useEffect(() => {
    const container = rootRef.current;
    if (!container) {
      return undefined;
    }

    const revealItems = Array.from(container.querySelectorAll<HTMLElement>('.hub-reveal'));

    if (reducedMotion || typeof window.IntersectionObserver === 'undefined') {
      revealItems.forEach((el) => el.classList.add('hub-revealed'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('hub-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -24px 0px',
      },
    );

    revealItems.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, [reducedMotion]);

  return (
    <div ref={rootRef} className="hub-root">
      {!loaderDone && <HubLoader onDone={handleLoaderDone} />}
      <VideoWallpaper />
      <EffectsCanvas
        effect={perfTier === 'saver' ? 'off' : effect}
        particleScale={particleScale}
      />

      <div className="hub-ambient-glow hub-ambient-glow--pink" aria-hidden="true" />
      <div className="hub-ambient-glow hub-ambient-glow--blue" aria-hidden="true" />

      {!reducedMotion && (
        <div className="hub-fx-overlay" aria-hidden="true">
          {trailDots.map((dot) => (
            <span
              key={dot.id}
              className={`hub-cursor-dot hub-cursor-dot--${dot.hue}`}
              style={{ left: `${dot.x}px`, top: `${dot.y}px` }}
            />
          ))}
          {burstParticles.map((p) => (
            <span
              key={p.id}
              className="hub-click-pixel"
              style={
                {
                  left: `${p.x}px`,
                  top: `${p.y}px`,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  backgroundColor: p.color,
                  '--hub-dx': `${p.dx}px`,
                  '--hub-dy': `${p.dy}px`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      <header className="hub-topbar">
        <div className="hub-topbar-inner">
          <a href="#hub-stage" className="hub-brand">
            <span className="hub-brand-dot" aria-hidden="true" />
            <span className="hub-brand-text">{SITE_META.siteName}</span>
          </a>

          <nav className="hub-nav" aria-label="主导航">
            {NAV_LINKS.map((item) => (
              <a key={item.href} href={item.href} className="hub-nav-link">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hub-topbar-actions">
            <div className="hub-effect-group" role="group" aria-label="背景特效切换">
              {EFFECT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`hub-effect-btn ${effect === option.value ? 'hub-effect-btn--active' : ''}`}
                  aria-pressed={effect === option.value}
                  onClick={() => setEffect(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <BugEasterEgg />
          </div>
        </div>
      </header>

      <div className="hub-shell">
        <section id="hub-stage" className="hub-stage hub-reveal" style={{ '--hub-stagger': 0 } as CSSProperties}>
          <div className="hub-stage-left">
            <div className="hub-stage-badge">
              <span className="hub-stage-badge-pulse" aria-hidden="true" />
              <span>ENERGY ONLINE · {SITE_META.location}</span>
            </div>

            <h1 className="hub-hero-title">{SITE_META.siteName}</h1>

            <p className="hub-typewriter-line" aria-live="polite">
              <span>{typedSubtitle}</span>
              <span className="hub-typewriter-cursor" aria-hidden="true" />
            </p>

            <p className="hub-stage-desc">{SITE_META.tagline}</p>

            <div className="hub-stage-actions">
              <a
                href="https://github.com/huoli233"
                target="_blank"
                rel="noreferrer"
                className="hub-cta hub-cta--primary"
              >
                <SocialIcon platform="github" />
                <span>GitHub @huoli233</span>
              </a>
              <a
                href="https://b23.tv/eGKCG0t"
                target="_blank"
                rel="noreferrer"
                className="hub-cta hub-cta--secondary"
              >
                <SocialIcon platform="bilibili" />
                <span>B站 @燃小银</span>
              </a>
            </div>
          </div>

          <div className="hub-stage-right">
            <StageFigure
              lines={characterLines.length > 0 ? characterLines : undefined}
              onSubtitle={setLiveSubtitle}
            />
          </div>

          <div className="hub-subtitle-bar">
            <span className="hub-subtitle-tag">SUBTITLE</span>
            <p className="hub-subtitle-text" aria-live="polite">
              {liveSubtitle || SITE_META.stageSubtitles[subtitleIndex]}
            </p>
            <button
              type="button"
              className="hub-subtitle-next"
              onClick={() => setSubtitleIndex((idx) => (idx + 1) % SITE_META.stageSubtitles.length)}
              aria-label="切换下一条舞台字幕"
            >
              换一句
            </button>
          </div>
        </section>

        <main className="hub-grid">
          {/* Left Column: Profile + Portal Sites */}
          <div className="hub-col hub-col--left">
            <section
              className="hub-card hub-profile hub-reveal"
              style={{ '--hub-stagger': 1 } as CSSProperties}
              aria-label="站长名片"
            >
              <div className="hub-profile-top">
                <div className="hub-avatar" aria-hidden="true">
                  <svg viewBox="0 0 80 80" width="64" height="64">
                    <defs>
                      <linearGradient id="hubAvatarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ff7ac8" />
                        <stop offset="100%" stopColor="#5ac8fa" />
                      </linearGradient>
                    </defs>
                    <circle cx="40" cy="40" r="36" fill="#11173b" stroke="url(#hubAvatarGrad)" strokeWidth="2.5" />
                    <circle cx="40" cy="31" r="11" fill="url(#hubAvatarGrad)" opacity="0.88" />
                    <path
                      d="M20 62 C23 48 31 44 40 44 C49 44 57 48 60 62"
                      fill="url(#hubAvatarGrad)"
                      opacity="0.72"
                    />
                  </svg>
                  <span className="hub-avatar-badge">{SITE_META.avatarLabel}</span>
                </div>

                <div>
                  <span className="hub-eyebrow">CREATOR PROFILE</span>
                  <h2 className="hub-card-title">{SITE_META.ownerName}</h2>
                </div>
              </div>

              <p className="hub-profile-bio">{SITE_META.bio}</p>

              <div className="hub-social-list">
                {SOCIAL_LINKS.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className={`hub-social-link hub-social-link--${link.platform}`}
                  >
                    <span className="hub-social-icon">
                      <SocialIcon platform={link.platform} />
                    </span>
                    <span className="hub-social-info">
                      <strong>
                        {link.label} · {link.handle}
                      </strong>
                      <small>{link.description}</small>
                    </span>
                    <span className="hub-arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                ))}
              </div>
            </section>

            <section
              id="hub-portals"
              className="hub-card hub-portals hub-reveal"
              style={{ '--hub-stagger': 2 } as CSSProperties}
              aria-label="跳转站点导航"
            >
              <div className="hub-card-header">
                <div>
                  <span className="hub-eyebrow">WARP PORTALS</span>
                  <h2 className="hub-card-title">站点传送门</h2>
                </div>
                <span className="hub-pill">{PORTAL_SITES.length} 占位</span>
              </div>

              <div className="hub-portal-list">
                {PORTAL_SITES.map((site) => (
                  <a key={site.id} href={site.url} className="hub-portal-item">
                    <div className="hub-portal-head">
                      <span className="hub-portal-name">{site.name}</span>
                      <span className={`hub-portal-tag hub-portal-tag--${site.status}`}>
                        {site.tag}
                      </span>
                    </div>
                    <p className="hub-portal-desc">{site.description}</p>
                  </a>
                ))}
              </div>
            </section>
          </div>

          {/* Center Column: Articles + Videos（真实数据） */}
          <div className="hub-col hub-col--center">
            <ArticlesSection stagger={3} />
            <VideosSection stagger={4} />
          </div>

          {/* Right Column: KomariCard + Moments */}
          <div className="hub-col hub-col--right">
            <div className="hub-reveal" style={{ '--hub-stagger': 5 } as CSSProperties}>
              <KomariCard />
            </div>

            <MomentsSection stagger={6} />
          </div>
        </main>

        <footer className="hub-footer">
          <div className="hub-footer-inner">
            <span className="hub-footer-brand">{SITE_META.siteName}</span>
            <span className="hub-footer-sep" aria-hidden="true">
              /
            </span>
            <span>Built with Indigo Glass &amp; Neon Energy</span>
            <span className="hub-footer-sep" aria-hidden="true">
              /
            </span>
            <a href="https://github.com/huoli233" target="_blank" rel="noreferrer">
              GitHub: huoli233
            </a>
            <span className="hub-footer-sep" aria-hidden="true">
              ·
            </span>
            <a href="https://b23.tv/eGKCG0t" target="_blank" rel="noreferrer">
              B站: 燃小银
            </a>
          </div>
        </footer>
      </div>

      <MusicDock onLyricChange={setLiveSubtitle} />
    </div>
  );
}

export default HubHome;
