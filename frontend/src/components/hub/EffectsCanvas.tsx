import { useEffect, useRef } from 'react';

export type HubEffect = 'code-rain' | 'pixels' | 'sakura' | 'off';

export interface EffectsCanvasProps {
  effect: HubEffect;
  particleScale?: number;
}

interface CodeColumn {
  x: number;
  y: number;
  speed: number;
  fontSize: number;
  hue: 'blue' | 'pink' | 'violet';
  charOffset: number;
}

interface PixelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  twinkleSpeed: number;
  color: string;
}

interface SakuraPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  alpha: number;
  tint: string;
}

const CODE_CHARS =
  '01アイウエオカキクケコサシスセソタチツテトHUOLI233<>/\\{}[]*+=~#';
const PIXEL_COLORS = ['#ff7ac8', '#5ac8fa', '#b388ff', '#8be9fd', '#ffd1eb'];
const SAKURA_TINTS = ['#ff8ed4', '#ff7ac8', '#ffb3e1', '#ffc9eb', '#e996ff'];

function isMobileViewport(width: number): boolean {
  return width < 768;
}

export function EffectsCanvas({ effect, particleScale = 1 }: EffectsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clampedScale = Math.min(
    1,
    Math.max(0.1, Number.isFinite(particleScale) ? particleScale : 1),
  );

  useEffect(() => {
    if (effect === 'off') {
      return undefined;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return undefined;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId: number | null = null;
    let width = 0;
    let height = 0;
    let lastTimestamp = 0;

    let codeColumns: CodeColumn[] = [];
    let pixelParticles: PixelParticle[] = [];
    let sakuraPetals: SakuraPetal[] = [];

    const initScene = () => {
      const mobile = isMobileViewport(width);

      if (effect === 'code-rain') {
        const fontSize = mobile ? 15 : 14;
        const step = mobile ? 34 : 20;
        const baseCount = Math.max(8, Math.floor(width / step));
        const count = Math.max(4, Math.round(baseCount * clampedScale));
        const colStep = width / count;
        codeColumns = Array.from({ length: count }, (_, idx) => {
          const palette: Array<CodeColumn['hue']> = ['blue', 'pink', 'violet'];
          return {
            x: idx * colStep + colStep * 0.35,
            y: Math.random() * height,
            speed: (mobile ? 48 : 65) + Math.random() * 85,
            fontSize,
            hue: palette[idx % palette.length],
            charOffset: Math.floor(Math.random() * CODE_CHARS.length),
          };
        });
      } else if (effect === 'pixels') {
        const count = Math.max(6, Math.round((mobile ? 26 : 64) * clampedScale));
        pixelParticles = Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 18,
          vy: -8 - Math.random() * 20,
          size: mobile ? 3 + Math.floor(Math.random() * 4) : 3 + Math.floor(Math.random() * 6),
          alpha: 0.25 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 1.2 + Math.random() * 2.2,
          color: PIXEL_COLORS[Math.floor(Math.random() * PIXEL_COLORS.length)],
        }));
      } else if (effect === 'sakura') {
        const count = Math.max(5, Math.round((mobile ? 18 : 44) * clampedScale));
        sakuraPetals = Array.from({ length: count }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 10 + Math.random() * 22,
          vy: 24 + Math.random() * 34,
          size: mobile ? 6 + Math.random() * 5 : 7 + Math.random() * 7,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 1.8,
          swayPhase: Math.random() * Math.PI * 2,
          swaySpeed: 1.2 + Math.random() * 1.6,
          swayAmp: 14 + Math.random() * 24,
          alpha: 0.35 + Math.random() * 0.5,
          tint: SAKURA_TINTS[Math.floor(Math.random() * SAKURA_TINTS.length)],
        }));
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      initScene();
    };

    const drawCodeRain = (dt: number) => {
      ctx.fillStyle = 'rgba(10, 14, 39, 0.14)';
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = 'center';

      for (let i = 0; i < codeColumns.length; i += 1) {
        const col = codeColumns[i];
        col.y += col.speed * dt;
        if (Math.random() < 0.25) {
          col.charOffset = (col.charOffset + 1 + Math.floor(Math.random() * 3)) % CODE_CHARS.length;
        }
        const ch = CODE_CHARS[col.charOffset];

        ctx.font = `600 ${col.fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

        if (col.hue === 'pink') {
          ctx.fillStyle = 'rgba(255, 122, 200, 0.78)';
        } else if (col.hue === 'violet') {
          ctx.fillStyle = 'rgba(167, 139, 250, 0.72)';
        } else {
          ctx.fillStyle = 'rgba(90, 200, 250, 0.82)';
        }

        ctx.fillText(ch, col.x, col.y);

        // Bright head highlight
        ctx.fillStyle = 'rgba(240, 248, 255, 0.92)';
        ctx.fillText(ch, col.x, col.y + col.fontSize * 0.04);

        if (col.y > height + col.fontSize * 2) {
          col.y = -Math.random() * 140;
        }
      }
    };

    const drawPixels = (dt: number, elapsedSec: number) => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < pixelParticles.length; i += 1) {
        const p = pixelParticles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.y < -p.size * 2) {
          p.y = height + p.size * 2;
          p.x = Math.random() * width;
        }
        if (p.x < -p.size * 2) {
          p.x = width + p.size;
        } else if (p.x > width + p.size * 2) {
          p.x = -p.size;
        }

        const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * p.twinkleSpeed + p.phase);
        const alpha = p.alpha * pulse;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        ctx.restore();
      }
    };

    const drawSakura = (dt: number, elapsedSec: number) => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < sakuraPetals.length; i += 1) {
        const petal = sakuraPetals[i];
        const sway = Math.sin(elapsedSec * petal.swaySpeed + petal.swayPhase) * petal.swayAmp;
        petal.x += (petal.vx + sway * 0.5) * dt;
        petal.y += petal.vy * dt;
        petal.angle += petal.spin * dt;

        if (petal.y > height + petal.size * 2) {
          petal.y = -petal.size * 2;
          petal.x = Math.random() * width;
        }
        if (petal.x > width + petal.size * 2) {
          petal.x = -petal.size * 2;
        } else if (petal.x < -petal.size * 2) {
          petal.x = width + petal.size * 2;
        }

        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.angle);
        ctx.globalAlpha = petal.alpha;

        const s = petal.size;
        const grad = ctx.createLinearGradient(-s, -s, s, s);
        grad.addColorStop(0, '#ffe4f4');
        grad.addColorStop(0.55, petal.tint);
        grad.addColorStop(1, 'rgba(255, 122, 200, 0.35)');
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.moveTo(0, -s * 0.9);
        ctx.bezierCurveTo(s * 0.95, -s * 0.8, s * 0.95, s * 0.55, 0, s);
        ctx.bezierCurveTo(-s * 0.95, s * 0.55, -s * 0.95, -s * 0.8, 0, -s * 0.9);
        ctx.closePath();
        ctx.fill();

        // Subtle petal notch highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.6);
        ctx.lineTo(0, s * 0.6);
        ctx.stroke();
        ctx.restore();
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const canRun = () => !motionQuery.matches && document.visibilityState !== 'hidden';

    const tick = (timestamp: number) => {
      if (!canRun()) {
        stopLoop();
        ctx.clearRect(0, 0, width, height);
        return;
      }

      const dt = lastTimestamp === 0 ? 0.016 : Math.min((timestamp - lastTimestamp) / 1000, 0.05);
      lastTimestamp = timestamp;
      const elapsedSec = timestamp / 1000;

      if (effect === 'code-rain') {
        drawCodeRain(dt);
      } else if (effect === 'pixels') {
        drawPixels(dt, elapsedSec);
      } else if (effect === 'sakura') {
        drawSakura(dt, elapsedSec);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!canRun()) {
        stopLoop();
        ctx.clearRect(0, 0, width, height);
        return;
      }
      if (rafId === null) {
        lastTimestamp = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleMotionChange = () => {
      if (motionQuery.matches) {
        stopLoop();
        ctx.clearRect(0, 0, width, height);
      } else {
        startLoop();
      }
    };

    resize();
    startLoop();

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [effect, clampedScale]);

  if (effect === 'off') {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="hub-effects-canvas"
      data-effect={effect}
      aria-hidden="true"
    />
  );
}

export default EffectsCanvas;
