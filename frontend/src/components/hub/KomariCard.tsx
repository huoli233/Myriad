import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emitBugEvent } from './bugBus';
import { type CarrierProbe, KOMARI_MOCK_DATA, type KomariData } from './data';
import './hub-stage.css';

export interface KomariCardProps {
  data?: Partial<KomariData>;
  simulateLive?: boolean;
  endpoint?: string;
}

type FetchPhase = 'loading' | 'unconfigured' | 'error' | 'live';

interface KomariApiResponse {
  configured?: unknown;
  status?: unknown;
  nodes?: unknown;
  data?: unknown;
  error?: unknown;
  message?: unknown;
}

const DEFAULT_ENDPOINT = '/api/hub/komari/status';
const POLL_INTERVAL_MS = 30_000; // 后端 15s 缓存，文档要求 30s 轮询
const BACKOFF_STEPS_MS = [30_000, 60_000, 120_000, 240_000] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeCarrier(raw: unknown, index: number): CarrierProbe | null {
  if (!isRecord(raw)) {
    return null;
  }
  const rawId = raw.id;
  const id: CarrierProbe['id'] =
    rawId === 'ct' || rawId === 'telecom'
      ? 'ct'
      : rawId === 'cu' || rawId === 'unicom'
        ? 'cu'
        : rawId === 'cm' || rawId === 'mobile'
          ? 'cm'
          : rawId === 'ct' || rawId === 'cu' || rawId === 'cm'
            ? rawId
      : index === 0
        ? 'ct'
        : index === 1
          ? 'cu'
          : 'cm';

  return {
    id,
    name: nonEmptyString(raw.name, id.toUpperCase()),
    code: nonEmptyString(raw.code, id.toUpperCase()),
    latencyMs: Math.max(0, Math.round(finiteNumber(raw.latencyMs ?? raw.latency_ms, 0))),
    packetLossPct: clamp(finiteNumber(raw.packetLossPct ?? raw.loss_percent, 0), 0, 100),
  };
}

function normalizeKomariData(raw: Partial<KomariData> | Record<string, unknown> | null | undefined): KomariData {
  const source: Record<string, unknown> = isRecord(raw) ? raw : {};
  const rawCarriers = Array.isArray(source.carriers) ? source.carriers : [];
  const carriers: CarrierProbe[] = [];

  for (let i = 0; i < rawCarriers.length; i += 1) {
    const normalized = normalizeCarrier(rawCarriers[i], i);
    if (normalized) {
      carriers.push(normalized);
    }
  }

  return {
    nodeName: nonEmptyString(source.nodeName, 'komari-node'),
    region: nonEmptyString(source.region, '--'),
    online: Boolean(source.online),
    uptime: nonEmptyString(source.uptime, '--'),
    cpuPct: clamp(finiteNumber(source.cpuPct, 0), 0, 100),
    memoryPct: clamp(finiteNumber(source.memoryPct, 0), 0, 100),
    memoryUsedGb: Math.max(0, finiteNumber(source.memoryUsedGb, 0)),
    memoryTotalGb: Math.max(0, finiteNumber(source.memoryTotalGb, 0)),
    diskPct: clamp(finiteNumber(source.diskPct, 0), 0, 100),
    diskUsedGb: Math.max(0, finiteNumber(source.diskUsedGb, 0)),
    diskTotalGb: Math.max(0, finiteNumber(source.diskTotalGb, 0)),
    trafficPct: clamp(finiteNumber(source.trafficPct, 0), 0, 100),
    trafficUsedGb: Math.max(0, finiteNumber(source.trafficUsedGb, 0)),
    trafficQuotaGb: Math.max(0, finiteNumber(source.trafficQuotaGb, 0)),
    netUpMbps: Math.max(0, finiteNumber(source.netUpMbps, 0)),
    netDownMbps: Math.max(0, finiteNumber(source.netDownMbps, 0)),
    carriers,
  };
}


const GB = 1024 ** 3;

/** 后端 /api/hub/komari/status 的 nodes[0] → KomariData（见 docs/hub-backend-api.md）。 */
function komariNodeToData(raw: unknown): KomariData | null {
  if (!isRecord(raw)) return null;
  const cpu = isRecord(raw.cpu) ? raw.cpu : {};
  const memory = isRecord(raw.memory) ? raw.memory : {};
  const disk = isRecord(raw.disk) ? raw.disk : {};
  const network = isRecord(raw.network) ? raw.network : {};
  const uptimeSec = finiteNumber(raw.uptime_seconds, 0);
  const uptime =
    uptimeSec > 0
      ? `${Math.floor(uptimeSec / 86400)}天 ${Math.floor((uptimeSec % 86400) / 3600)}时`
      : '--';
  const trafficUsedGb =
    (finiteNumber(network.total_up_bytes, 0) + finiteNumber(network.total_down_bytes, 0)) / GB;
  return normalizeKomariData({
    nodeName: nonEmptyString(raw.name, 'komari-node'),
    region: nonEmptyString(raw.region, '--'),
    online: Boolean(raw.online),
    uptime,
    cpuPct: finiteNumber(cpu.usage_percent, 0),
    memoryPct: finiteNumber(memory.usage_percent, 0),
    memoryUsedGb: finiteNumber(memory.used_bytes, 0) / GB,
    memoryTotalGb: finiteNumber(memory.total_bytes, 0) / GB,
    diskPct: finiteNumber(disk.usage_percent, 0),
    diskUsedGb: finiteNumber(disk.used_bytes, 0) / GB,
    diskTotalGb: finiteNumber(disk.total_bytes, 0) / GB,
    trafficPct: 0,
    trafficUsedGb,
    trafficQuotaGb: 0,
    netUpMbps: 0,
    netDownMbps: 0,
    carriers: Array.isArray(raw.carriers) ? raw.carriers : [],
  });
}

function jitter(base: number, delta: number, min: number, max: number): number {
  const offset = (Math.random() * 2 - 1) * delta;
  return round1(clamp(base + offset, min, max));
}

function getLatencyTone(latencyMs: number): 'good' | 'warn' | 'bad' {
  if (latencyMs <= 65) {
    return 'good';
  }
  if (latencyMs <= 120) {
    return 'warn';
  }
  return 'bad';
}

function isDemoUrl(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

function formatUpdatedAt(timestamp: number): string {
  const date = new Date(timestamp);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function KomariCard({
  data,
  simulateLive = true,
  endpoint = DEFAULT_ENDPOINT,
}: KomariCardProps) {
  const hasPropData = data !== undefined;
  const demoMode = !hasPropData && isDemoUrl();

  const propNormalizedData = useMemo(
    () => (hasPropData ? normalizeKomariData(data) : null),
    [hasPropData, data],
  );

  const [demoData, setDemoData] = useState<KomariData>(KOMARI_MOCK_DATA);
  const [phase, setPhase] = useState<FetchPhase>('loading');
  const [fetchedData, setFetchedData] = useState<KomariData | null>(null);
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [retrying, setRetrying] = useState<boolean>(false);

  const phaseRef = useRef<FetchPhase>('loading');
  const failureCountRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const triggerFetchRef = useRef<(() => void) | null>(null);

  // Demo 模式抖动（仅 URL ?demo=1 且未传 data prop 时启用）
  useEffect(() => {
    if (!demoMode) {
      return undefined;
    }

    setDemoData(KOMARI_MOCK_DATA);
    if (!simulateLive || !KOMARI_MOCK_DATA.online) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      setDemoData(() => {
        const cpuPct = jitter(KOMARI_MOCK_DATA.cpuPct, 4.5, 4, 98);
        const memoryPct = jitter(KOMARI_MOCK_DATA.memoryPct, 2.2, 10, 96);
        const memoryUsedGb = round1((memoryPct / 100) * KOMARI_MOCK_DATA.memoryTotalGb);
        const diskPct = jitter(KOMARI_MOCK_DATA.diskPct, 0.3, 5, 99);
        const diskUsedGb = round1((diskPct / 100) * KOMARI_MOCK_DATA.diskTotalGb);
        const trafficPct = jitter(KOMARI_MOCK_DATA.trafficPct, 0.4, 1, 100);
        const trafficUsedGb = Math.round((trafficPct / 100) * KOMARI_MOCK_DATA.trafficQuotaGb);
        const netUpMbps = jitter(KOMARI_MOCK_DATA.netUpMbps, 4.2, 0.4, 500);
        const netDownMbps = jitter(KOMARI_MOCK_DATA.netDownMbps, 8.5, 0.8, 1000);

        const carriers: CarrierProbe[] = KOMARI_MOCK_DATA.carriers.map((carrier) => ({
          ...carrier,
          latencyMs: Math.round(jitter(carrier.latencyMs, 6, 8, 280)),
          packetLossPct: jitter(carrier.packetLossPct, 0.35, 0, 12),
        }));

        return {
          ...KOMARI_MOCK_DATA,
          cpuPct,
          memoryPct,
          memoryUsedGb,
          diskPct,
          diskUsedGb,
          trafficPct,
          trafficUsedGb,
          netUpMbps,
          netDownMbps,
          carriers,
        };
      });
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [demoMode, simulateLive]);

  // 真实接口轮询：15s 正常周期，错误指数退避 15s→30s→60s→120s，hidden 暂停、恢复立即拉取
  useEffect(() => {
    if (hasPropData || demoMode) {
      return undefined;
    }

    let disposed = false;
    failureCountRef.current = 0;
    phaseRef.current = 'loading';
    setPhase('loading');
    setFetchedData(null);
    setLastUpdatedAt(null);
    setErrorDetail('');

    const clearScheduledTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const abortInFlight = () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };

    const scheduleNext = (delayMs: number) => {
      if (disposed || document.hidden) {
        return;
      }
      clearScheduledTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void runFetch();
      }, delayMs);
    };

    const enterError = (detail: string) => {
      const wasError = phaseRef.current === 'error';
      phaseRef.current = 'error';
      setPhase('error');
      setErrorDetail(detail);

      if (!wasError) {
        emitBugEvent('komari-offline', detail);
      }

      const backoffIndex = Math.min(failureCountRef.current, BACKOFF_STEPS_MS.length - 1);
      const nextDelay = BACKOFF_STEPS_MS[backoffIndex];
      failureCountRef.current += 1;
      scheduleNext(nextDelay);
    };

    const runFetch = async () => {
      if (disposed) {
        return;
      }

      clearScheduledTimer();
      abortInFlight();

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch(endpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (disposed || controller.signal.aborted) {
          return;
        }

        if (response.status === 404 || response.status === 501) {
          failureCountRef.current = 0;
          phaseRef.current = 'unconfigured';
          setPhase('unconfigured');
          setErrorDetail('');
          scheduleNext(POLL_INTERVAL_MS);
          return;
        }

        if (!response.ok) {
          enterError(`HTTP ${response.status}`);
          return;
        }

        let payload: KomariApiResponse;
        try {
          const parsed: unknown = await response.json();
          if (!isRecord(parsed)) {
            enterError('探针响应格式无效');
            return;
          }
          payload = parsed;
        } catch {
          enterError('探针响应 JSON 解析失败');
          return;
        }

        if (disposed || controller.signal.aborted) {
          return;
        }

        if (payload.configured === false) {
          failureCountRef.current = 0;
          phaseRef.current = 'unconfigured';
          setPhase('unconfigured');
          setErrorDetail('');
          scheduleNext(POLL_INTERVAL_MS);
          return;
        }

        const nodes = Array.isArray(payload.nodes) ? payload.nodes : [];
        const nodeData = nodes.length > 0 ? komariNodeToData(nodes[0]) : null;
        const legacyData = isRecord(payload.data) ? normalizeKomariData(payload.data) : null;
        if (payload.configured !== true || (!nodeData && !legacyData)) {
          const detail =
            typeof payload.message === 'string' && payload.message.trim().length > 0
              ? payload.message.trim()
              : typeof payload.error === 'string' && payload.error.trim().length > 0
                ? payload.error.trim()
                : '探针返回数据缺失';
          enterError(detail);
          return;
        }

        failureCountRef.current = 0;
        phaseRef.current = 'live';
        setFetchedData(nodeData ?? legacyData);
        setLastUpdatedAt(Date.now());
        setPhase('live');
        setErrorDetail('');
        scheduleNext(POLL_INTERVAL_MS);
      } catch (err) {
        if (disposed || controller.signal.aborted) {
          return;
        }
        const detail =
          err instanceof Error && err.message ? err.message : '网络请求失败';
        enterError(detail);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (!disposed) {
          setRetrying(false);
        }
      }
    };

    triggerFetchRef.current = () => {
      setRetrying(true);
      void runFetch();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearScheduledTimer();
        abortInFlight();
      } else {
        void runFetch();
      }
    };

    if (!document.hidden) {
      void runFetch();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      triggerFetchRef.current = null;
      clearScheduledTimer();
      abortInFlight();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasPropData, demoMode, endpoint]);

  const handleRetry = useCallback(() => {
    triggerFetchRef.current?.();
  }, []);

  const displayData: KomariData | null = hasPropData
    ? propNormalizedData
    : demoMode
      ? demoData
      : fetchedData;

  const isLiveRemote = !hasPropData && !demoMode && phase === 'live';
  const isStaleError = !hasPropData && !demoMode && phase === 'error' && fetchedData !== null;
  const showStateCard = !hasPropData && !demoMode && (
    phase === 'loading' ||
    phase === 'unconfigured' ||
    (phase === 'error' && fetchedData === null)
  );

  if (showStateCard || !displayData) {
    return (
      <section
        id="hub-monitor"
        className="hub-card hub-komari"
        aria-label="Komari 服务器状态监控"
      >
        <div className="hub-card-header">
          <div>
            <span className="hub-eyebrow">KOMARI PROBE</span>
            <h2 className="hub-card-title">Komari 节点监控</h2>
          </div>

          <div className="hub-komari-status">
            <span
              className="hub-status-dot hub-status-dot--offline"
              aria-hidden="true"
            />
            <span>
              {phase === 'loading'
                ? '连接中'
                : phase === 'unconfigured'
                  ? '未配置'
                  : '异常'}
            </span>
          </div>
        </div>

        {phase === 'loading' && (
          <div
            className="hub-komari-state hub-komari-state--loading"
            role="status"
            aria-live="polite"
          >
            <div className="hub-komari-skeleton" aria-hidden="true">
              <span className="hub-komari-skeleton-bar" style={{ width: '72%' }} />
              <span className="hub-komari-skeleton-bar" style={{ width: '100%' }} />
              <span className="hub-komari-skeleton-bar" style={{ width: '86%' }} />
            </div>
            <p className="hub-komari-state-desc">正在拉取 Komari 节点实时状态...</p>
          </div>
        )}

        {phase === 'unconfigured' && (
          <div
            className="hub-komari-state hub-komari-state--unconfigured"
            role="status"
          >
            <p className="hub-komari-state-title">Komari 未部署 / 未配置</p>
            <p className="hub-komari-state-desc">
              部署 Komari 并在后端完成探针接口配置后，此处将自动展示真实节点负载与三网延迟。
            </p>
          </div>
        )}

        {phase === 'error' && (
          <div
            className="hub-komari-state hub-komari-state--error"
            role="alert"
          >
            <p className="hub-komari-state-title">探针连接失败</p>
            <p className="hub-komari-state-desc">
              {errorDetail ? `无法获取节点状态（${errorDetail}）` : '无法连接到 Komari 探针接口。'}
            </p>
            <button
              type="button"
              className="hub-komari-retry"
              onClick={handleRetry}
              disabled={retrying}
            >
              {retrying ? '重试中...' : '立即重试'}
            </button>
          </div>
        )}
      </section>
    );
  }

  const metrics = [
    {
      id: 'cpu',
      label: 'CPU',
      pct: displayData.cpuPct,
      detail: `${displayData.cpuPct.toFixed(1)}%`,
      tone: 'pink' as const,
    },
    {
      id: 'mem',
      label: '内存',
      pct: displayData.memoryPct,
      detail: `${displayData.memoryUsedGb.toFixed(2)} / ${displayData.memoryTotalGb.toFixed(1)} GB`,
      tone: 'blue' as const,
    },
    {
      id: 'disk',
      label: '磁盘',
      pct: displayData.diskPct,
      detail: `${displayData.diskUsedGb.toFixed(1)} / ${displayData.diskTotalGb.toFixed(0)} GB`,
      tone: 'violet' as const,
    },
    {
      id: 'traffic',
      label: '流量',
      pct: displayData.trafficPct,
      detail: `${Math.round(displayData.trafficUsedGb)} / ${Math.round(displayData.trafficQuotaGb)} GB`,
      tone: 'mixed' as const,
    },
  ];

  return (
    <section
      id="hub-monitor"
      className="hub-card hub-komari"
      aria-label="Komari 服务器状态监控"
    >
      <div className="hub-card-header">
        <div>
          <span className="hub-eyebrow">KOMARI PROBE</span>
          <h2 className="hub-card-title">{displayData.nodeName}</h2>
        </div>

        <div className="hub-komari-header-meta">
          {demoMode && (
            <span className="hub-komari-demo-badge" role="status">
              演示数据
            </span>
          )}
          <div className="hub-komari-status">
            <span
              className={`hub-status-dot ${displayData.online && !isStaleError ? 'hub-status-dot--online' : 'hub-status-dot--offline'}`}
              aria-hidden="true"
            />
            <span>{isStaleError ? '重连中' : displayData.online ? '在线' : '离线'}</span>
          </div>
        </div>
      </div>

      {isStaleError && (
        <div className="hub-komari-stale-banner" role="status">
          <span>
            连接中断，显示上次数据{errorDetail ? `（${errorDetail}）` : ''}
          </span>
          <button
            type="button"
            className="hub-komari-retry"
            onClick={handleRetry}
            disabled={retrying}
          >
            {retrying ? '重试中...' : '重试'}
          </button>
        </div>
      )}

      <div className="hub-komari-submeta">
        <span>{displayData.region}</span>
        <span>UP {displayData.uptime}</span>
        <span>
          ↑{displayData.netUpMbps.toFixed(1)} / ↓{displayData.netDownMbps.toFixed(1)} Mbps
        </span>
      </div>

      <div className="hub-komari-metrics">
        {metrics.map((metric) => (
          <div key={metric.id} className="hub-meter-row">
            <div className="hub-meter-head">
              <span className="hub-meter-label">{metric.label}</span>
              <span className="hub-meter-value">{metric.detail}</span>
            </div>
            <div
              className="hub-meter-track"
              role="progressbar"
              aria-label={metric.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(metric.pct)}
            >
              <div
                className={`hub-meter-fill hub-meter-fill--${metric.tone}`}
                style={{ width: `${clamp(metric.pct, 0, 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="hub-komari-carriers">
        <div className="hub-section-mini-title">三网延迟与丢包</div>
        {displayData.carriers.length === 0 ? (
          <p className="hub-komari-carriers-empty">暂无三网探针数据</p>
        ) : (
          <div className="hub-carrier-list">
            {displayData.carriers.map((carrier, idx) => {
              const latencyBarPct = clamp((carrier.latencyMs / 160) * 100, 6, 100);
              const lossBarPct = clamp(carrier.packetLossPct * 12, 0, 100);
              const tone = getLatencyTone(carrier.latencyMs);

              return (
                <div key={`${carrier.id}-${idx}`} className="hub-carrier-item">
                  <div className="hub-carrier-top">
                    <span className="hub-carrier-name">
                      <span className="hub-carrier-code">{carrier.code}</span>
                      {carrier.name}
                    </span>
                    <span className="hub-carrier-stats">
                      <strong className={`hub-latency hub-latency--${tone}`}>
                        {carrier.latencyMs} ms
                      </strong>
                      <span className="hub-loss">丢包 {carrier.packetLossPct.toFixed(1)}%</span>
                    </span>
                  </div>

                  <div className="hub-carrier-bars" aria-hidden="true">
                    <div className="hub-carrier-bar-track" title={`延迟 ${carrier.latencyMs}ms`}>
                      <span
                        className={`hub-carrier-bar-latency hub-carrier-bar-latency--${tone}`}
                        style={{ width: `${latencyBarPct}%` }}
                      />
                    </div>
                    <div
                      className="hub-carrier-bar-track hub-carrier-bar-track--loss"
                      title={`丢包 ${carrier.packetLossPct.toFixed(1)}%`}
                    >
                      <span
                        className="hub-carrier-bar-loss"
                        style={{ width: `${lossBarPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(isLiveRemote || isStaleError) && lastUpdatedAt !== null && (
        <div className="hub-komari-updated">
          最后更新 {formatUpdatedAt(lastUpdatedAt)}
        </div>
      )}
    </section>
  );
}

export default KomariCard;
