import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useState,
  type ErrorInfo,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { SITE_META } from './data';
import './hub-stage.css';

/**
 * HUOLI HUB 舞台角色容器（复用站内 MeropeWidget 2.5D / 立绘播放器）。
 *
 * Face Slot 全局单持有者说明：
 * MeropeWidget 内部通过 useMeropeWidgetFaceSlot 竞争全局唯一的立绘 / 2.5D 槽位。
 * 若经典首页小组件宫格在同一页面同时挂载了 agent-persona 小组件，本舞台角色会显示
 * MeropeWidget 自带的“槽位被占用”占位文案；HUOLI HUB 首页默认不挂载经典小组件宫格，
 * 因此 StageFigure 可独占该全局槽位并正常驱动角色动画。
 */

export interface StageFigureProps {
  onSubtitle?: (text: string) => void;
  lines?: readonly string[];
  className?: string;
}

const LazyMeropeWidget = lazy(() =>
  import('../widgets/MeropeWidget').then((mod) => ({
    default: mod.MeropeWidget,
  })),
);

const STAGE_WIDGET_CONFIG = {
  id: 'hub-stage-figure',
  type: 'agent-persona',
  size: '4x4' as const,
  position: { x: 0, y: 0 },
};

interface StageErrorBoundaryProps {
  children: ReactNode;
}

interface StageErrorBoundaryState {
  hasError: boolean;
}

class StageFigureErrorBoundary extends Component<
  StageErrorBoundaryProps,
  StageErrorBoundaryState
> {
  state: StageErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): StageErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // 懒加载或角色运行时异常时静默降级为优雅占位，不中断首页其余区域渲染
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="hub-stage-figure-fallback" role="status">
          <svg
            className="hub-stage-figure-fallback-icon"
            viewBox="0 0 80 80"
            width="64"
            height="64"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="hubStageFallbackGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ff7ac8" />
                <stop offset="100%" stopColor="#5ac8fa" />
              </linearGradient>
            </defs>
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="rgba(16, 22, 58, 0.72)"
              stroke="url(#hubStageFallbackGrad)"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <circle cx="40" cy="30" r="10" fill="none" stroke="#ff7ac8" strokeWidth="2.2" />
            <path
              d="M22 58 C24 46, 56 46, 58 58"
              fill="none"
              stroke="#5ac8fa"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <p className="hub-stage-figure-fallback-title">角色舞台待命中</p>
          <p className="hub-stage-figure-fallback-desc">
            在站点配置中上传角色立绘或 2.5D 素材后，看板角色将自动在此处显示。
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}

function StageFigureSkeleton() {
  return (
    <div
      className="hub-stage-figure-loading"
      role="status"
      aria-label="正在加载舞台角色"
    >
      <div className="hub-stage-figure-skeleton-orb" aria-hidden="true" />
      <div className="hub-stage-figure-skeleton-line" aria-hidden="true" />
      <span className="hub-stage-figure-loading-text">正在唤醒舞台角色...</span>
    </div>
  );
}

export function StageFigure({
  onSubtitle,
  lines = SITE_META.stageSubtitles,
  className,
}: StageFigureProps) {
  const [lineIndex, setLineIndex] = useState<number>(0);

  const safeLines = lines.length > 0 ? lines : SITE_META.stageSubtitles;
  const currentLine = safeLines[lineIndex % safeLines.length] ?? '';

  const rotateSubtitle = useCallback(() => {
    if (safeLines.length === 0) {
      return;
    }
    const nextIndex = (lineIndex + 1) % safeLines.length;
    const nextLine = safeLines[nextIndex] ?? '';
    setLineIndex(nextIndex);
    onSubtitle?.(nextLine);
  }, [lineIndex, onSubtitle, safeLines]);

  const handleContainerClick = useCallback(() => {
    // 故意不调用 preventDefault / stopPropagation，确保 MeropeWidget 内部触摸与重试按钮交互不受拦截
    rotateSubtitle();
  }, [rotateSubtitle]);

  const handleContainerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        if (event.key === ' ') {
          event.preventDefault();
        }
        rotateSubtitle();
      }
    },
    [rotateSubtitle],
  );

  const rootClassName = className
    ? `hub-stage-figure ${className}`
    : 'hub-stage-figure';

  return (
    <div
      className={rootClassName}
      role="button"
      tabIndex={0}
      aria-label="点击舞台切换角色台词"
      onClick={handleContainerClick}
      onKeyDown={handleContainerKeyDown}
    >
      <div className="hub-stage-figure-viewport">
        <StageFigureErrorBoundary>
          <Suspense fallback={<StageFigureSkeleton />}>
            <LazyMeropeWidget
              config={STAGE_WIDGET_CONFIG}
              isEditMode={false}
            />
          </Suspense>
        </StageFigureErrorBoundary>
      </div>

      {currentLine && (
        <div className="hub-stage-figure-line" aria-live="polite">
          <span>{currentLine}</span>
          <span className="hub-stage-figure-line-hint" aria-hidden="true">
            点击换一句
          </span>
        </div>
      )}
    </div>
  );
}

export default StageFigure;
