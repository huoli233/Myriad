import { useEffect, useMemo, useState } from 'react';
import { type CarrierProbe, KOMARI_MOCK_DATA, type KomariData } from './data';

export interface KomariCardProps {
  data?: Partial<KomariData>;
  simulateLive?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function jitter(base: number, delta: number, min: number, max: number): number {
  const offset = (Math.random() * 2 - 1) * delta;
  return round1(clamp(base + offset, min, max));
}

function mergeBaseData(override?: Partial<KomariData>): KomariData {
  if (!override) {
    return KOMARI_MOCK_DATA;
  }
  return {
    ...KOMARI_MOCK_DATA,
    ...override,
    carriers:
      override.carriers && override.carriers.length > 0
        ? override.carriers
        : KOMARI_MOCK_DATA.carriers,
  };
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

export function KomariCard({ data, simulateLive = true }: KomariCardProps) {
  const baseData = useMemo(() => mergeBaseData(data), [data]);
  const [liveData, setLiveData] = useState<KomariData>(baseData);

  useEffect(() => {
    setLiveData(baseData);
  }, [baseData]);

  useEffect(() => {
    if (!simulateLive || !baseData.online) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setLiveData(() => {
        const cpuPct = jitter(baseData.cpuPct, 4.5, 4, 98);
        const memoryPct = jitter(baseData.memoryPct, 2.2, 10, 96);
        const memoryUsedGb = round1((memoryPct / 100) * baseData.memoryTotalGb);
        const diskPct = jitter(baseData.diskPct, 0.3, 5, 99);
        const diskUsedGb = round1((diskPct / 100) * baseData.diskTotalGb);
        const trafficPct = jitter(baseData.trafficPct, 0.4, 1, 100);
        const trafficUsedGb = Math.round((trafficPct / 100) * baseData.trafficQuotaGb);
        const netUpMbps = jitter(baseData.netUpMbps, 4.2, 0.4, 500);
        const netDownMbps = jitter(baseData.netDownMbps, 8.5, 0.8, 1000);

        const carriers: CarrierProbe[] = baseData.carriers.map((carrier) => {
          const latencyMs = Math.round(jitter(carrier.latencyMs, 6, 8, 280));
          const packetLossPct = jitter(carrier.packetLossPct, 0.35, 0, 12);
          return {
            ...carrier,
            latencyMs,
            packetLossPct,
          };
        });

        return {
          ...baseData,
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
  }, [baseData, simulateLive]);

  const metrics = [
    {
      id: 'cpu',
      label: 'CPU',
      pct: liveData.cpuPct,
      detail: `${liveData.cpuPct.toFixed(1)}%`,
      tone: 'pink' as const,
    },
    {
      id: 'mem',
      label: '内存',
      pct: liveData.memoryPct,
      detail: `${liveData.memoryUsedGb.toFixed(2)} / ${liveData.memoryTotalGb.toFixed(1)} GB`,
      tone: 'blue' as const,
    },
    {
      id: 'disk',
      label: '磁盘',
      pct: liveData.diskPct,
      detail: `${liveData.diskUsedGb.toFixed(1)} / ${liveData.diskTotalGb.toFixed(0)} GB`,
      tone: 'violet' as const,
    },
    {
      id: 'traffic',
      label: '流量',
      pct: liveData.trafficPct,
      detail: `${liveData.trafficUsedGb} / ${liveData.trafficQuotaGb} GB`,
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
          <h2 className="hub-card-title">{liveData.nodeName}</h2>
        </div>

        <div className="hub-komari-status">
          <span
            className={`hub-status-dot ${liveData.online ? 'hub-status-dot--online' : 'hub-status-dot--offline'}`}
            aria-hidden="true"
          />
          <span>{liveData.online ? '在线' : '离线'}</span>
        </div>
      </div>

      <div className="hub-komari-submeta">
        <span>{liveData.region}</span>
        <span>UP {liveData.uptime}</span>
        <span>
          ↑{liveData.netUpMbps.toFixed(1)} / ↓{liveData.netDownMbps.toFixed(1)} Mbps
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
        <div className="hub-carrier-list">
          {liveData.carriers.map((carrier) => {
            const latencyBarPct = clamp((carrier.latencyMs / 160) * 100, 6, 100);
            const lossBarPct = clamp(carrier.packetLossPct * 12, 0, 100);
            const tone = getLatencyTone(carrier.latencyMs);

            return (
              <div key={carrier.id} className="hub-carrier-item">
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
                  <div className="hub-carrier-bar-track hub-carrier-bar-track--loss" title={`丢包 ${carrier.packetLossPct.toFixed(1)}%`}>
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
      </div>
    </section>
  );
}

export default KomariCard;
