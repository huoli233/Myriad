import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useMusicPlayer } from '../../hooks/useMusicPlayer';
import { emitBugEvent } from './bugBus';
import './hub-data.css';

export interface MusicDockProps {
  onLyricChange?: (line: string) => void;
}

const MUSIC_ERROR_MESSAGES: Record<string, string> = {
  playlistEmpty: '歌单是空的，或这个 ID 没有可用歌曲。',
  playFailed: '播放失败，请检查网络连接或歌曲是否可用',
  vipPlayFailed: 'VIP 歌曲无法播放（需会员或暂无试听）',
  loadPlaylistFailed: '加载歌单失败',
  loadSongFailed: '歌曲没能加载。',
  playlistRateLimited: '音乐源限流了，稍后再试或换 QQ 音乐。',
  playlistBlocked: '这个歌单因版权或地区限制无法播放，可换 QQ 音乐试试。',
  sourceDenied: 'QQ 音乐拒绝了匿名取链（需要登录或被风控），可以换网易云试试。',
  songUnavailable: '这首歌在音乐源没有可播放的授权（版权、VIP 或地区限制）。',
  sourceUnreachable: '音乐源暂时连不上，请稍后再试。',
};

function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00';
  }
  const clamped = Math.floor(totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function resolveMusicErrorText(errorKey: string, errorDetail: string): string {
  if (!errorKey) {
    return '';
  }
  const base = MUSIC_ERROR_MESSAGES[errorKey] ?? errorKey;
  const detail = errorDetail.trim();
  if (!detail || detail === base) {
    return base;
  }
  return `${base} · ${detail}`;
}

function getCoverFallbackLabel(songName: string | undefined): string {
  const trimmed = songName?.trim();
  if (!trimmed) {
    return '♪';
  }
  const firstChar = Array.from(trimmed)[0];
  return firstChar ? firstChar.toUpperCase() : '♪';
}

export function MusicDock({ onLyricChange }: MusicDockProps) {
  const {
    playlist,
    currentSong,
    isPlaying,
    isAudioLoading,
    currentTime,
    audioDuration,
    lyrics,
    currentLyricIndex,
    musicEnabled,
    musicErrorKey,
    musicErrorDetail,
    togglePlay,
    playNext,
    playPrevious,
    handleSeek,
    loadMusicConfig,
    setProgressUiVisible,
  } = useMusicPlayer();

  const [failedCoverSrc, setFailedCoverSrc] = useState<string>('');
  const onLyricChangeRef = useRef(onLyricChange);
  onLyricChangeRef.current = onLyricChange;
  const lastNotifiedLyricRef = useRef<string>('');
  const configLoadedRef = useRef(false);

  // useMusicPlayer 需要由挂载方触发一次配置与歌单加载（内部已做去重）
  useEffect(() => {
    if (configLoadedRef.current) {
      return;
    }
    configLoadedRef.current = true;
    void loadMusicConfig();
  }, [loadMusicConfig]);

  // 告知 useMusicPlayer 进度条当前可见，使 timeupdate 持续同步 currentTime
  useEffect(() => {
    setProgressUiVisible(true);
    return () => {
      setProgressUiVisible(false);
    };
  }, [setProgressUiVisible]);

  const effectiveDuration = useMemo(() => {
    if (audioDuration > 0 && Number.isFinite(audioDuration)) {
      return audioDuration;
    }
    if (currentSong && currentSong.duration > 0 && Number.isFinite(currentSong.duration)) {
      return currentSong.duration;
    }
    return 0;
  }, [audioDuration, currentSong]);

  const progressPct = useMemo(() => {
    if (effectiveDuration <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));
  }, [currentTime, effectiveDuration]);

  const currentLyricText = useMemo(() => {
    if (currentLyricIndex < 0 || currentLyricIndex >= lyrics.length) {
      return '';
    }
    return lyrics[currentLyricIndex]?.text?.trim() ?? '';
  }, [currentLyricIndex, lyrics]);

  // 当当前歌词行变化时通知父级（舞台字幕条）；切到无歌词曲目时通知空字符串以便父级回退默认字幕。
  useEffect(() => {
    if (currentLyricText === lastNotifiedLyricRef.current) {
      return;
    }
    lastNotifiedLyricRef.current = currentLyricText;
    onLyricChangeRef.current?.(currentLyricText);
  }, [currentLyricText]);

  // 播放错误同步到 bugBus，触发彩蛋状态图（music-error）
  const lastMusicErrorRef = useRef('');
  useEffect(() => {
    if (!musicErrorKey || musicErrorKey === lastMusicErrorRef.current) {
      return;
    }
    lastMusicErrorRef.current = musicErrorKey;
    emitBugEvent('music-error', resolveMusicErrorText(musicErrorKey, musicErrorDetail));
  }, [musicErrorDetail, musicErrorKey]);

  const isDisabled = !musicEnabled;
  const isEmptyPlaylist = musicEnabled && playlist.length === 0 && !currentSong;
  const canControl = musicEnabled && Boolean(currentSong);
  const canSwitchTrack = canControl && playlist.length > 1;

  const hasCover = Boolean(currentSong?.cover && currentSong.cover !== failedCoverSrc);
  const coverLabel = getCoverFallbackLabel(currentSong?.name);
  const errorText = resolveMusicErrorText(musicErrorKey, musicErrorDetail);

  const safeLyricIndex =
    lyrics.length > 0
      ? Math.min(lyrics.length - 1, Math.max(0, currentLyricIndex))
      : -1;
  const prevLyric = safeLyricIndex > 0 ? (lyrics[safeLyricIndex - 1]?.text ?? '') : '';
  const activeLyric = safeLyricIndex >= 0 ? (lyrics[safeLyricIndex]?.text ?? '') : '';
  const nextLyric =
    safeLyricIndex >= 0 && safeLyricIndex + 1 < lyrics.length
      ? (lyrics[safeLyricIndex + 1]?.text ?? '')
      : '';

  const artistSubtitle = currentSong
    ? [currentSong.artist, currentSong.album].filter(Boolean).join(' · ') || '未知艺术家'
    : isDisabled
      ? '播放器未启用'
      : '等待加载歌单';

  const handleTogglePlay = () => {
    if (!canControl) {
      return;
    }
    void togglePlay().catch(() => {
      // 错误已由 useMusicPlayer 的 musicErrorKey 呈现
    });
  };

  const handleProgressClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!canControl || effectiveDuration <= 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    handleSeek(ratio * effectiveDuration);
  };

  const playButtonLabel = isAudioLoading
    ? '音频加载中'
    : isPlaying
      ? '暂停播放'
      : '开始播放';

  return (
    <aside className="hub-music-dock" aria-label="底坞音乐播放器">
      {errorText && (
        <div className="hub-music-error" role="status" aria-live="polite">
          <span className="hub-music-error-badge">AUDIO</span>
          <span>{errorText}</span>
        </div>
      )}

      <div className="hub-music-inner">
        <div className="hub-music-meta">
          <div
            className={`hub-music-disc ${isPlaying ? 'hub-music-disc--playing' : ''} ${
              hasCover ? 'hub-music-disc--has-cover' : ''
            }`}
            style={
              hasCover
                ? undefined
                : {
                    backgroundImage: 'linear-gradient(135deg, #ff7ac8, #5ac8fa)',
                  }
            }
            aria-hidden="true"
          >
            {hasCover && currentSong?.cover ? (
              <img
                className="hub-music-cover-img"
                src={currentSong.cover}
                alt=""
                onError={() => setFailedCoverSrc(currentSong.cover)}
              />
            ) : (
              <span className="hub-music-disc-label">{coverLabel}</span>
            )}
            <span className="hub-music-disc-ring" />
            <span className="hub-music-disc-core" />
          </div>

          <div className="hub-music-info">
            <div className="hub-music-title-row">
              <span className="hub-music-title">
                {currentSong?.name || (isDisabled ? '音乐播放器未启用' : '未配置歌单')}
              </span>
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
            <div className="hub-music-artist">{artistSubtitle}</div>
          </div>
        </div>

        <div className="hub-music-lyrics" aria-live="polite">
          {isDisabled ? (
            <div className="hub-music-status">
              <span>音乐播放器未启用 ·</span>
              <a href="/config" className="hub-music-status-link">
                去站点配置开启
              </a>
            </div>
          ) : isEmptyPlaylist ? (
            <div className="hub-music-status">
              <span>未配置歌单 ·</span>
              <a href="/config" className="hub-music-status-link">
                去站点配置设置歌单
              </a>
            </div>
          ) : lyrics.length > 0 ? (
            <>
              {prevLyric && <span className="hub-music-lyric-side">{prevLyric}</span>}
              <span
                className="hub-music-lyric-active"
                key={`${currentSong?.id ?? 'track'}-${safeLyricIndex}`}
              >
                {activeLyric}
              </span>
              {nextLyric && <span className="hub-music-lyric-side">{nextLyric}</span>}
            </>
          ) : (
            <>
              <span className="hub-music-lyric-active">暂无歌词</span>
              {currentSong && (
                <span className="hub-music-lyric-side">{artistSubtitle}</span>
              )}
            </>
          )}
        </div>

        <div className="hub-music-controls-wrap">
          <div className="hub-music-controls">
            <button
              type="button"
              className="hub-music-btn"
              onClick={playPrevious}
              disabled={!canSwitchTrack}
              aria-label="上一首"
              title="上一首"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M6 6h2v12H6V6zm3.5 6 8.5 6V6l-8.5 6z" />
              </svg>
            </button>

            <button
              type="button"
              className={`hub-music-btn hub-music-btn--primary ${
                isAudioLoading ? 'hub-music-btn--loading' : ''
              }`}
              onClick={handleTogglePlay}
              disabled={!canControl}
              aria-label={playButtonLabel}
              aria-busy={isAudioLoading || undefined}
              title={playButtonLabel}
            >
              {isAudioLoading ? (
                <svg
                  className="hub-music-spinner"
                  viewBox="0 0 24 24"
                  width="17"
                  height="17"
                  aria-hidden="true"
                >
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    d="M12 4a8 8 0 0 1 8 8"
                  />
                </svg>
              ) : isPlaying ? (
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
              onClick={playNext}
              disabled={!canSwitchTrack}
              aria-label="下一首"
              title="下一首"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path fill="currentColor" d="M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z" />
              </svg>
            </button>
          </div>

          <div className="hub-music-progress-row">
            <span className="hub-music-time">{formatTime(currentTime)}</span>
            <button
              type="button"
              className="hub-music-progress"
              onClick={handleProgressClick}
              disabled={!canControl || effectiveDuration <= 0}
              aria-label="调整播放进度"
            >
              <span
                className="hub-music-progress-bar"
                style={{ width: `${progressPct}%` }}
              />
            </button>
            <span className="hub-music-time">{formatTime(effectiveDuration)}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default MusicDock;
