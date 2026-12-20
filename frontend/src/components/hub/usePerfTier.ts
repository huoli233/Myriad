import { useSyncExternalStore } from 'react';

/**
 * HUOLI HUB 性能档位检测 Hook。
 *
 * 各档位建议用法：
 * - 'full'     : 全量视觉体验——开启全量 Canvas 粒子（particleScale = 1）并允许加载视频壁纸。
 * - 'balanced' : 均衡模式——Canvas 粒子密度减半（particleScale = 0.5），视频壁纸可按需启用或降级静态海报。
 * - 'saver'    : 省电 / 降级模式——关闭 Canvas 动效与视频壁纸，仅保留深靛蓝静态渐变背景。
 *
 * 手动覆盖方式（浏览器控制台）：
 * - 强制切换：localStorage.setItem('hub-perf-tier', 'saver') // 'full' | 'balanced' | 'saver'
 * - 恢复自动：localStorage.removeItem('hub-perf-tier')
 */

export type PerfTier = 'full' | 'balanced' | 'saver';

const STORAGE_KEY = 'hub-perf-tier';

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithPerfHints extends Navigator {
  deviceMemory?: number;
  connection?: NetworkInformationLike;
}

const storeListeners = new Set<() => void>();

function notifyListeners(): void {
  storeListeners.forEach((listener) => {
    listener();
  });
}

function isPerfTier(value: unknown): value is PerfTier {
  return value === 'full' || value === 'balanced' || value === 'saver';
}

function readOverride(): PerfTier | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isPerfTier(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function detectPerfTier(): PerfTier {
  if (typeof window === 'undefined') {
    return 'balanced';
  }

  const override = readOverride();
  if (override) {
    return override;
  }

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nav = navigator as NavigatorWithPerfHints;
  const saveData = Boolean(nav.connection?.saveData);
  const effectiveType = (nav.connection?.effectiveType ?? '').toLowerCase();
  const constrainedNetwork = saveData || /(^|-)2g$/.test(effectiveType);

  if (prefersReducedMotion || constrainedNetwork) {
    return 'saver';
  }

  const cores =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;
  const memory =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  if ((memory !== null && memory <= 2) || (cores !== null && cores <= 2)) {
    return 'saver';
  }

  const isNarrowViewport = window.innerWidth < 768;
  const isCoarseSmallScreen =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    window.innerWidth < 1024;

  if (
    isNarrowViewport ||
    isCoarseSmallScreen ||
    (cores !== null && cores <= 4) ||
    (memory !== null && memory <= 4)
  ) {
    return 'balanced';
  }

  return 'full';
}

export function setPerfTierOverride(tier: PerfTier | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (tier === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else if (isPerfTier(tier)) {
      window.localStorage.setItem(STORAGE_KEY, tier);
    }
  } catch {
    // 忽略隐私模式或存储配额导致的 localStorage 异常
  }
  notifyListeners();
}

function subscribe(listener: () => void): () => void {
  storeListeners.add(listener);

  if (typeof window === 'undefined') {
    return () => {
      storeListeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      listener();
    }
  };

  const handleEnvironmentChange = () => {
    listener();
  };

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  window.addEventListener('storage', handleStorage);
  window.addEventListener('resize', handleEnvironmentChange, { passive: true });
  motionQuery?.addEventListener('change', handleEnvironmentChange);

  return () => {
    storeListeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('resize', handleEnvironmentChange);
    motionQuery?.removeEventListener('change', handleEnvironmentChange);
  };
}

function getServerSnapshot(): PerfTier {
  return 'balanced';
}

export function usePerfTier(): PerfTier {
  return useSyncExternalStore(subscribe, detectPerfTier, getServerSnapshot);
}

export default usePerfTier;
