import type { CSSProperties } from 'react';
import { fetchArticles, fetchMoments, fetchVideos } from './hubApi';
import { type HubSectionStatus, useHubSection } from './useHubData';
import './hub-data.css';

export interface HubSectionProps {
  stagger?: number;
}

const SOURCE_LABELS: Record<string, string> = {
  rss: 'RSS',
  search: '站内搜索',
  activities: '实时动态',
  'activities+search': '实时动态 · 搜索',
};

function formatPillLabel(status: HubSectionStatus, source: string, fallback: string): string {
  if (status === 'loading') {
    return '加载中';
  }
  if (status === 'error') {
    return '加载失败';
  }
  return SOURCE_LABELS[source] ?? (source || fallback);
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function ArticlesSection({ stagger = 3 }: HubSectionProps) {
  const { items, source, status, error, retry } = useHubSection(fetchArticles, {
    bugKind: 'api-error', bugLabel: 'hub-articles',
  });

  const pillLabel = formatPillLabel(status, source, '博客');

  return (
    <section
      id="hub-articles"
      className="hub-card hub-articles hub-reveal"
      style={{ '--hub-stagger': stagger } as CSSProperties}
      aria-label="文章列表"
    >
      <div className="hub-card-header">
        <div>
          <span className="hub-eyebrow">FEATURED NOTES</span>
          <h2 className="hub-card-title">最新文章</h2>
        </div>
        <span className="hub-pill">{pillLabel}</span>
      </div>

      {status === 'loading' && (
        <div className="hub-skeleton-list" aria-busy="true" aria-label="正在加载最新文章">
          {[0, 1, 2].map((index) => (
            <div key={index} className="hub-skeleton hub-skeleton--article">
              <span className="hub-skeleton-line hub-skeleton-line--short" />
              <span className="hub-skeleton-line hub-skeleton-line--title" />
              <span className="hub-skeleton-line" />
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="hub-data-error" role="alert">
          <p className="hub-data-error-title">文章加载失败</p>
          {error?.message && <p className="hub-data-error-msg">{error.message}</p>}
          <button type="button" className="hub-data-retry" onClick={retry}>
            重试加载
          </button>
        </div>
      )}

      {status === 'empty' && (
        <div className="hub-data-empty">
          <p>暂无已发布的博客文章。</p>
        </div>
      )}

      {status === 'success' && (
        <div className="hub-article-list">
          {items.map((article) => {
            const external = isExternalUrl(article.url);
            return (
              <article key={article.id} className="hub-article-item">
                <div className="hub-article-meta">
                  <span className="hub-article-cat">{article.category}</span>
                  <span>{article.date}</span>
                  <span>· {article.readTime}</span>
                </div>
                <h3 className="hub-article-title">
                  <a
                    href={article.url}
                    target={external ? '_blank' : undefined}
                    rel={external ? 'noreferrer' : undefined}
                  >
                    {article.title}
                  </a>
                </h3>
                <p className="hub-article-summary">{article.summary}</p>
                {article.tags.length > 0 && (
                  <div className="hub-tag-row">
                    {article.tags.map((tag) => (
                      <span key={tag} className="hub-tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function VideosSection({ stagger = 4 }: HubSectionProps) {
  const { items, status, error, retry } = useHubSection(fetchVideos, {
    bugKind: 'api-error', bugLabel: 'hub-videos',
  });

  return (
    <section
      id="hub-videos"
      className="hub-card hub-videos hub-reveal"
      style={{ '--hub-stagger': stagger } as CSSProperties}
      aria-label="视频精选"
    >
      <div className="hub-card-header">
        <div>
          <span className="hub-eyebrow">BILIBILI FEED</span>
          <h2 className="hub-card-title">视频精选</h2>
        </div>
        <a
          href="https://b23.tv/eGKCG0t"
          target="_blank"
          rel="noreferrer"
          className="hub-link-more"
        >
          前往 B站 ↗
        </a>
      </div>

      {status === 'loading' && (
        <div
          className="hub-video-grid hub-skeleton-grid"
          aria-busy="true"
          aria-label="正在加载视频精选"
        >
          {[0, 1, 2].map((index) => (
            <div key={index} className="hub-skeleton hub-skeleton--video">
              <div className="hub-skeleton-cover" />
              <span className="hub-skeleton-line hub-skeleton-line--title" />
              <span className="hub-skeleton-line hub-skeleton-line--short" />
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="hub-data-error" role="alert">
          <p className="hub-data-error-title">视频动态加载失败</p>
          {error?.message && <p className="hub-data-error-msg">{error.message}</p>}
          <button type="button" className="hub-data-retry" onClick={retry}>
            重试加载
          </button>
        </div>
      )}

      {status === 'empty' && (
        <div className="hub-data-empty">
          <p>暂无视频动态或视频资料记录。</p>
        </div>
      )}

      {status === 'success' && (
        <div className="hub-video-grid">
          {items.map((video) => {
            const external = isExternalUrl(video.url);
            return (
              <a
                key={video.id}
                href={video.url}
                target={external ? '_blank' : undefined}
                rel={external ? 'noreferrer' : undefined}
                className="hub-video-item"
              >
                <div className={`hub-video-cover hub-video-cover--${video.accent}`}>
                  <div className="hub-shimmer" aria-hidden="true" />
                  <span className="hub-video-badge">{video.badge}</span>
                  <span className="hub-video-play" aria-hidden="true">
                    ▶
                  </span>
                  <span className="hub-video-duration">{video.duration}</span>
                </div>
                <div className="hub-video-body">
                  <h3 className="hub-video-title">{video.title}</h3>
                  <div className="hub-video-meta">
                    <span>{video.platform}</span>
                    <span>
                      {video.views} · {video.publishedAt}
                    </span>
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function MomentsSection({ stagger = 6 }: HubSectionProps) {
  const { items, source, status, error, retry } = useHubSection(fetchMoments, {
    bugKind: 'api-error', bugLabel: 'hub-moments',
  });

  const pillLabel = formatPillLabel(status, source, '实时动态');

  return (
    <section
      id="hub-moments"
      className="hub-card hub-moments hub-reveal"
      style={{ '--hub-stagger': stagger } as CSSProperties}
      aria-label="最新动态"
    >
      <div className="hub-card-header">
        <div>
          <span className="hub-eyebrow">PULSE LOG</span>
          <h2 className="hub-card-title">碎碎念动态</h2>
        </div>
        <span className="hub-pill">{pillLabel}</span>
      </div>

      {status === 'loading' && (
        <div className="hub-skeleton-list" aria-busy="true" aria-label="正在加载碎碎念动态">
          {[0, 1, 2].map((index) => (
            <div key={index} className="hub-skeleton hub-skeleton--moment">
              <span className="hub-skeleton-line hub-skeleton-line--short" />
              <span className="hub-skeleton-line" />
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="hub-data-error" role="alert">
          <p className="hub-data-error-title">动态加载失败</p>
          {error?.message && <p className="hub-data-error-msg">{error.message}</p>}
          <button type="button" className="hub-data-retry" onClick={retry}>
            重试加载
          </button>
        </div>
      )}

      {status === 'empty' && (
        <div className="hub-data-empty">
          <p>暂无最新动态记录。</p>
        </div>
      )}

      {status === 'success' && (
        <div className="hub-moment-list">
          {items.map((moment) => (
            <article key={moment.id} className="hub-moment-item">
              <div className="hub-moment-head">
                <span className="hub-moment-mood">{moment.mood}</span>
                <span className="hub-moment-time">{moment.timestamp}</span>
              </div>
              <p className="hub-moment-content">{moment.content}</p>
              <span className="hub-moment-tag">{moment.tag}</span>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default {
  ArticlesSection,
  VideosSection,
  MomentsSection,
};
