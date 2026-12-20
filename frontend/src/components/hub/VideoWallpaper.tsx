import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import './hub-stage.css';

/**
 * HUOLI HUB 全屏视频壁纸层。
 *
 * 配置来源优先级：
 * 1. localStorage 'hub-video-wallpaper'（支持纯 URL 字符串，或 JSON { url, poster? }）
 * 2. window.__HUB_VIDEO_WALLPAPER__（支持 string 或 { url, poster? }）
 * 3. 未配置时渲染深靛蓝渐变兜底层（.hub-video-wallpaper--fallback），保持与画布层一致的固定定位与视觉基调。
 *
 * 配置方式示例（浏览器 DevTools 控制台）：
 * - 纯视频 URL：
 *     localStorage.setItem('hub-video-wallpaper', 'https://cdn.example.com/bg.mp4')
 * - 视频 + 静态封面（移动端 / 减弱动态时自动回退展示封面）：
 *     localStorage.setItem('hub-video-wallpaper', JSON.stringify({
 *       url: 'https://cdn.example.com/bg.mp4',
 *       poster: 'https://cdn.example.com/bg-poster.webp',
 *     }))
 * - 通过 HTML / 脚本全局注入：
 *     window.__HUB_VIDEO_WALLPAPER__ = { url: '/media/bg.mp4', poster: '/media/bg.jpg' }
 * - 清除配置：
 *     localStorage.removeItem('hub-video-wallpaper')
 */

export interface VideoWallpaperConfig {
  url: string;
  poster?: string;
}

export interface VideoWallpaperProps {
  onActiveChange?: (active: boolean) => void;
  className?: string;
}

declare global {
  interface Window {
    __HUB_VIDEO_WALLPAPER__?: VideoWallpaperConfig | string;
  }
}

interface NetworkInformationLike {
  saveData?: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

const STORAGE_KEY = 'hub-video-wallpaper';

// 模块级播放状态 store，供父级通过 useVideoWallpaperActive() 联动降载 EffectsCanvas 粒子密度
let activeSnapshot = false;
const activeListeners = new Set<() => void>();

function setVideoWallpaperActive(next: boolean): void {
  if (activeSnapshot === next) {
    return;
  }
  activeSnapshot = next;
  activeListeners.forEach((listener) => {
    listener();
  });
}

function subscribeActive(listener: () => void): () => void {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
}

function getActiveSnapshot(): boolean {
  return activeSnapshot;
}

function getServerActiveSnapshot(): boolean {
  return false;
}

export function useVideoWallpaperActive(): boolean {
  return useSyncExternalStore(
    subscribeActive,
    getActiveSnapshot,
    getServerActiveSnapshot,
  );
}

function normalizeConfigInput(raw: unknown): VideoWallpaperConfig | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return null;
    }
    if (trimmed.startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        return normalizeConfigInput(parsed);
      } catch {
        return null;
      }
    }
    return { url: trimmed };
  }

  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const candidate = raw as { url?: unknown; poster?: unknown };
    const url = typeof candidate.url === 'string' ? candidate.url.trim() : '';
    if (!url) {
      return null;
    }
    const poster =
      typeof candidate.poster === 'string' && candidate.poster.trim().length > 0
        ? candidate.poster.trim()
        : undefined;
    return poster ? { url, poster } : { url };
  }

  return null;
}

function readWallpaperConfig(): VideoWallpaperConfig | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const fromStorage = normalizeConfigInput(stored);
    if (fromStorage) {
      return fromStorage;
    }
  } catch {
    // 忽略隐私模式下 localStorage 访问受限
  }

  return normalizeConfigInput(window.__HUB_VIDEO_WALLPAPER__);
}

function shouldDegradeVideo(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  if (window.innerWidth < 768) {
    return true;
  }
  const nav = navigator as NavigatorWithConnection;
  if (nav.connection?.saveData) {
    return true;
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  return false;
}

export function VideoWallpaper({ onActiveChange, className }: VideoWallpaperProps) {
  const [config, setConfig] = useState<VideoWallpaperConfig | null>(() =>
    readWallpaperConfig(),
  );
  const [degraded, setDegraded] = useState<boolean>(() => shouldDegradeVideo());
  const [hasError, setHasError] = useState<boolean>(false);
  const [videoReady, setVideoReady] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;
  const wasActiveRef = useRef<boolean>(false);

  // 监听 localStorage 变更，实现跨标签配置热更新
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) {
        const next = readWallpaperConfig();
        setConfig(next);
        setHasError(false);
        setVideoReady(false);
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // 监听视口尺寸与 prefers-reduced-motion 变化
  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const updateDegraded = () => {
      const nextDegraded = shouldDegradeVideo();
      setDegraded(nextDegraded);
      if (nextDegraded) {
        setVideoReady(false);
      }
    };

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    updateDegraded();
    window.addEventListener('resize', updateDegraded, { passive: true });
    motionQuery?.addEventListener('change', updateDegraded);

    return () => {
      window.removeEventListener('resize', updateDegraded);
      motionQuery?.removeEventListener('change', updateDegraded);
    };
  }, []);

  const canRenderVideo = Boolean(config && !degraded && !hasError);
  const isActive = canRenderVideo && videoReady;

  // 页面隐藏时暂停视频、恢复可见时续播
  useEffect(() => {
    if (!canRenderVideo || typeof document === 'undefined') {
      return undefined;
    }

    const syncVisibilityPlayback = () => {
      const video = videoRef.current;
      if (!video) {
        return;
      }
      if (document.hidden) {
        video.pause();
      } else {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // 浏览器自动播放策略拦截时保持静态首帧或海报，不抛未捕获异常
          });
        }
      }
    };

    syncVisibilityPlayback();
    document.addEventListener('visibilitychange', syncVisibilityPlayback);

    return () => {
      document.removeEventListener('visibilitychange', syncVisibilityPlayback);
    };
  }, [canRenderVideo, config?.url]);

  // 同步外部订阅与回调
  useEffect(() => {
    if (wasActiveRef.current === isActive) {
      return;
    }
    wasActiveRef.current = isActive;
    setVideoWallpaperActive(isActive);
    onActiveChangeRef.current?.(isActive);
  }, [isActive]);

  // 组件卸载时复位全局激活状态
  useEffect(() => {
    return () => {
      if (wasActiveRef.current) {
        wasActiveRef.current = false;
        setVideoWallpaperActive(false);
        onActiveChangeRef.current?.(false);
      }
    };
  }, []);

  const extraClass = className ? ` ${className}` : '';

  // 渲染模式 1：桌面端正常播放视频壁纸
  if (canRenderVideo && config) {
    return (
      <div
        className={`hub-video-wallpaper hub-video-wallpaper--video${extraClass}`}
        aria-hidden="true"
      >
        <video
          key={config.url}
          ref={videoRef}
          className="hub-video-wallpaper-media"
          src={config.url}
          poster={config.poster}
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          aria-hidden="true"
          onLoadedData={() => {
            setVideoReady(true);
          }}
          onPlaying={() => {
            setVideoReady(true);
          }}
          onError={() => {
            setHasError(true);
            setVideoReady(false);
          }}
        />
        <div className="hub-video-wallpaper-scrim" />
      </div>
    );
  }

  // 渲染模式 2：移动端 / 省流量 / 减弱动态且提供了 poster 时，仅显示静态海报（不加载视频）
  if (config && degraded && !hasError && config.poster) {
    return (
      <div
        className={`hub-video-wallpaper hub-video-wallpaper--poster${extraClass}`}
        aria-hidden="true"
      >
        <img
          className="hub-video-wallpaper-poster"
          src={config.poster}
          alt=""
          decoding="async"
          onError={() => {
            setHasError(true);
          }}
        />
        <div className="hub-video-wallpaper-scrim" />
      </div>
    );
  }

  // 渲染模式 3：未配置或加载失败，渲染深靛蓝渐变兜底层
  return (
    <div
      className={`hub-video-wallpaper hub-video-wallpaper--fallback${extraClass}`}
      aria-hidden="true"
    />
  );
}

export default VideoWallpaper;
