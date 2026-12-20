import { type MouseEvent, useEffect, useMemo, useState } from 'react';
import { NETEASE_PLAYLIST, type TrackItem } from './data';

export interface MusicDockProps {
  tracks?: TrackItem[];
}

function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MusicDock({ tracks = NETEASE_PLAYLIST }: MusicDockProps) {
  const safeTracks = tracks.length > 0 ? tracks : NETEASE_PLAYLIST;
  const [trackIndex, setTrackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [elapsedSec, setElapsedSec] = useState<number>(28);

  const currentTrack = safeTracks[trackIndex % safeTracks.length];

  useEffect(() => {
    if (!isPlaying) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isPlaying]);

  useEffect(() => {
    if (elapsedSec >= currentTrack.durationSec) {
      setTrackIndex((idx) => (idx + 1) % safeTracks.length);
      setElapsedSec(0);
    }
  }, [currentTrack.durationSec, elapsedSec, safeTracks.length]);

  const progressPct = useMemo(() => {
    if (currentTrack.durationSec <= 0) {
      return 0;
    }
    return Math.min(100, (elapsedSec / currentTrack.durationSec) * 100);
  }, [currentTrack.durationSec, elapsedSec]);

  const activeLyricIndex = useMemo(() => {
    const count = currentTrack.lyrics.length;
    if (count === 0) {
      return 0;
    }
    const idx = Math.floor((elapsedSec / Math.max(1, currentTrack.durationSec)) * count);
    return Math.min(count - 1, Math.max(0, idx));
  }, [currentTrack.durationSec, currentTrack.lyrics.length, elapsedSec]);

  const prevLyric = activeLyricIndex > 0 ? currentTrack.lyrics[activeLyricIndex - 1] : '';
  const activeLyric = currentTrack.lyrics[activeLyricIndex] ?? '';
  const nextLyric =
    activeLyricIndex + 1 < currentTrack.lyrics.length
      ? currentTrack.lyrics[activeLyricIndex + 1]
      : currentTrack.lyrics[0] ?? '';

  const handlePrev = () => {
    setTrackIndex((idx) => (idx - 1 + safeTracks.length) % safeTracks.length);
    setElapsedSec(0);
    setIsPlaying(true);
  };

  const handleNext = () => {
    setTrackIndex((idx) => (idx + 1) % safeTracks.length);
    setElapsedSec(0);
    setIsPlaying(true);
  };

  const handleTogglePlay = () => {
    setIsPlaying((prev) => !prev);
  };

  const handleSeek = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setElapsedSec(Math.floor(ratio * currentTrack.durationSec));
  };

  return (
    <aside className="hub-music-dock" aria-label="底坞音乐播放器">
      <div className="hub-music-inner">
        <div className="hub-music-meta">
          <div
            className={`hub-music-disc ${isPlaying ? 'hub-music-disc--playing' : ''}`}
            style={{
              backgroundImage: `linear-gradient(135deg, ${currentTrack.accentFrom}, ${currentTrack.accentTo})`,
            }}
            aria-hidden="true"
          >
            <span className="hub-music-disc-ring" />
            <span className="hub-music-disc-label">{currentTrack.coverLabel}</span>
            <span className="hub-music-disc-core" />
          </div>

          <div className="hub-music-info">
            <div className="hub-music-title-row">
              <span className="hub-music-title">{currentTrack.title}</span>
              <div
                className={`hub-eq ${isPlaying ? 'hub-eq--playing' : ''}`}
                aria-hidden="true"
              >
                <span className="hub-eq-bar" />
                <span className="hub-eq-bar" />
                <span className="hub-eq-bar" />
                <span className="hub-eq-bar" />
              </div>
            </div>
            <div className="hub-music-artist">
              {currentTrack.artist} · {currentTrack.album}
            </div>
          </div>
        </div>

        <div className="hub-music-lyrics" aria-live="polite">
          {prevLyric && <span className="hub-music-lyric-side">{prevLyric}</span>}
          <span className="hub-music-lyric-active" key={`${currentTrack.id}-${activeLyricIndex}`}>
            {activeLyric}
          </span>
          {nextLyric && <span className="hub-music-lyric-side">{nextLyric}</span>}
        </div>

        <div className="hub-music-controls-wrap">
          <div className="hub-music-controls">
            <button
              type="button"
              className="hub-music-btn"
              onClick={handlePrev}
              aria-label="上一首"
              title="上一首"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M6 6h2v12H6V6zm3.5 6 8.5 6V6l-8.5 6z" />
              </svg>
            </button>

            <button
              type="button"
              className="hub-music-btn hub-music-btn--primary"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? '暂停播放' : '开始播放'}
              title={isPlaying ? '暂停' : '播放'}
            >
              {isPlaying ? (
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                  <path fill="currentColor" d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                  <path fill="currentColor" d="M8 5v14l11-7L8 5z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="hub-music-btn"
              onClick={handleNext}
              aria-label="下一首"
              title="下一首"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z" />
              </svg>
            </button>
          </div>

          <div className="hub-music-progress-row">
            <span className="hub-music-time">{formatTime(elapsedSec)}</span>
            <button
              type="button"
              className="hub-music-progress"
              onClick={handleSeek}
              aria-label="调整模拟播放进度"
            >
              <span
                className="hub-music-progress-bar"
                style={{ width: `${progressPct}%` }}
              />
            </button>
            <span className="hub-music-time">{formatTime(currentTrack.durationSec)}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default MusicDock;
