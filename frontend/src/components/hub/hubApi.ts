import { API_URL } from '../../config';
import {
  searchSite,
  type SiteSearchLibraryItem,
  type SiteSearchPost,
  type SiteSearchResults,
} from '../../services/siteSearchApi';
import type { ArticleItem, MomentItem, VideoItem } from './data';

export interface ActivityChange {
  kind: string;
  subject_title?: string;
  subject_image?: string | null;
  metric?: string;
  old?: unknown;
  new?: unknown;
  delta?: unknown;
}

export interface Activity {
  platform_name: string;
  event_type: string;
  title: string;
  changes: ActivityChange[];
  change_count: number;
  change_date: string;
}

export interface HubFetchResult<T> {
  items: T[];
  source: string;
}

interface ActivitiesResponse {
  success?: boolean;
  activities?: Activity[];
}

const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 30_000;
const MAX_ARTICLES = 6;
const MAX_VIDEOS = 6;
const MAX_MOMENTS = 8;
const BILIBILI_HOME_URL = 'https://b23.tv/eGKCG0t';
const VIDEO_ACCENTS: VideoItem['accent'][] = ['pink', 'blue', 'mixed'];

let activitiesCache: { data: Activity[]; fetchedAt: number } | null = null;
let activitiesInFlight: Promise<Activity[]> | null = null;

let siteSearchCache: { data: SiteSearchResults; fetchedAt: number } | null = null;
let siteSearchInFlight: Promise<SiteSearchResults> | null = null;

function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error) {
    return reason;
  }
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return true;
  }
  return false;
}

function combineWithTimeout(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }

  const controller = new AbortController();
  const onExternalAbort = () => {
    controller.abort(externalSignal.reason);
  };
  const onTimeoutAbort = () => {
    controller.abort(timeoutSignal.reason);
  };

  if (externalSignal.aborted) {
    controller.abort(externalSignal.reason);
  } else if (timeoutSignal.aborted) {
    controller.abort(timeoutSignal.reason);
  } else {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    timeoutSignal.addEventListener('abort', onTimeoutAbort, { once: true });
  }

  const cleanup = () => {
    externalSignal.removeEventListener('abort', onExternalAbort);
    timeoutSignal.removeEventListener('abort', onTimeoutAbort);
  };

  return { signal: controller.signal, cleanup };
}

/**
 * 将共享的 in-flight Promise 与调用方独立的 AbortSignal 竞争：
 * 任一调用方中止时立即 reject AbortError，但不会中断仍在为其他区块运行的共享请求。
 */
function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.reject(createAbortError(signal.reason));
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError(signal.reason));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatRelativeTime(input: string, now: Date = new Date()): string {
  const raw = input.trim();
  if (!raw) {
    return '—';
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }

  const diffMs = now.getTime() - date.getTime();
  // 允许轻微客户端时钟偏差，1 分钟内均视为「刚刚」
  if (diffMs < 60_000 && diffMs > -300_000) {
    return '刚刚';
  }

  if (diffMs >= 60_000 && diffMs < 3_600_000) {
    const mins = Math.floor(diffMs / 60_000);
    return `${mins} 分钟前`;
  }

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (diffMs >= 3_600_000 && isSameDay) {
    const hours = Math.floor(diffMs / 3_600_000);
    return `${hours} 小时前`;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return `昨天 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatDateYmd(input: string): string {
  const raw = input.trim();
  if (!raw) {
    return '—';
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw.slice(0, 10) || '—';
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function stripHtml(html: string): string {
  if (!html) {
    return '';
  }
  try {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const text = parsed.body?.textContent ?? '';
    return text.replace(/\s+/g, ' ').trim();
  } catch {
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function estimateReadTime(text: string): string {
  const cleanLength = text.replace(/\s+/g, '').length;
  if (cleanLength === 0) {
    return '—';
  }
  const minutes = Math.max(1, Math.round(cleanLength / 260));
  return `${minutes} min`;
}

function formatPlatformName(platform: string): string {
  const trimmed = platform.trim();
  const key = trimmed.toLowerCase();
  if (key === 'bilibili') {
    return 'Bilibili';
  }
  if (key === 'github') {
    return 'GitHub';
  }
  if (key === 'netease' || key === 'netease_music') {
    return '网易云';
  }
  if (key === 'steam') {
    return 'Steam';
  }
  if (key === 'bangumi') {
    return 'Bangumi';
  }
  if (key === 'youtube' || key === 'yt') {
    return 'YouTube';
  }
  return trimmed || '未知平台';
}

function getPlatformMood(platform: string): string {
  const key = platform.trim().toLowerCase();
  if (key === 'bilibili') {
    return '📺 追番刷站';
  }
  if (key === 'github') {
    return '💻 代码提交';
  }
  if (key === 'netease' || key === 'netease_music') {
    return '🎵 听歌循环';
  }
  if (key === 'steam') {
    return '🎮 游戏中';
  }
  if (key === 'bangumi') {
    return '✨ 追番记录';
  }
  if (key === 'youtube' || key === 'yt') {
    return '🎬 视频动态';
  }
  return '📡 站点动态';
}

function getEventVerb(eventType: string): string {
  const key = eventType.trim().toLowerCase();
  if (key === 'imported') {
    return '同步了';
  }
  if (key === 'created' || key === 'added') {
    return '新增了';
  }
  return '更新了';
}

function extractActivitySubject(activity: Activity): string {
  for (const change of activity.changes) {
    const subject = change.subject_title?.trim();
    if (subject) {
      return subject;
    }
  }
  const title = activity.title?.trim() ?? '';
  if (!title) {
    return '';
  }
  const normalizedPlatform = activity.platform_name.trim().toLowerCase();
  if (title.toLowerCase() === normalizedPlatform) {
    return '';
  }
  return title;
}

function isLikelyImageUrl(url: string): boolean {
  return /\.(?:png|jpe?g|webp|gif|avif|svg)(?:[?#].*)?$/i.test(url);
}

function extractUrlFromChanges(changes: ActivityChange[]): string | null {
  for (const change of changes) {
    const record = change as unknown as Record<string, unknown>;
    const preferredKeys = ['url', 'subject_url', 'link', 'href', 'new', 'old'];
    for (const key of preferredKeys) {
      const value = record[key];
      if (typeof value === 'string') {
        const candidate = value.trim();
        if (/^https?:\/\//i.test(candidate) && !isLikelyImageUrl(candidate)) {
          return candidate;
        }
      }
    }
  }
  return null;
}

function fallbackPlatformUrl(platform: string): string {
  const key = platform.trim().toLowerCase();
  if (key.includes('bilibili')) {
    return BILIBILI_HOME_URL;
  }
  return '#';
}

function getVideoBadge(platform: string): string {
  const key = platform.trim().toLowerCase();
  if (key.includes('bilibili')) {
    return 'BILI';
  }
  if (key.includes('youtube') || key === 'yt') {
    return 'YT';
  }
  return 'VIDEO';
}

function formatVideoViews(changes: ActivityChange[]): string {
  for (const change of changes) {
    const metric = (change.metric ?? '').toLowerCase();
    if (metric.includes('view') || metric.includes('play')) {
      const raw = change.new ?? change.delta;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        if (raw >= 10_000) {
          return `${(raw / 10_000).toFixed(1)}w 播放`;
        }
        return `${Math.round(raw)} 播放`;
      }
      if (typeof raw === 'string' && raw.trim()) {
        return raw.trim();
      }
    }
  }
  return '—';
}

function formatVideoDuration(changes: ActivityChange[]): string {
  for (const change of changes) {
    const metric = (change.metric ?? '').toLowerCase();
    if (metric.includes('duration')) {
      const raw = change.new;
      if (typeof raw === 'string' && raw.trim()) {
        return raw.trim();
      }
      if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        const totalSec = Math.floor(raw);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        return `${pad2(mins)}:${pad2(secs)}`;
      }
    }
  }
  return '—';
}

async function fetchActivitiesShared(signal?: AbortSignal): Promise<Activity[]> {
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  const now = Date.now();
  if (activitiesCache && now - activitiesCache.fetchedAt < CACHE_TTL_MS) {
    return activitiesCache.data;
  }

  if (!activitiesInFlight) {
    const base = API_URL.replace(/\/+$/, '');
    const endpoint = base ? `${base}/api/activities?limit=8` : '/api/activities?limit=8';

    const request = (async (): Promise<Activity[]> => {
      const response = await fetch(endpoint, {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`活动接口请求失败 (HTTP ${response.status})`);
      }
      const body = (await response.json()) as ActivitiesResponse;
      if (!body.success) {
        throw new Error('活动接口返回失败状态');
      }
      const list = Array.isArray(body.activities) ? body.activities : [];
      activitiesCache = { data: list, fetchedAt: Date.now() };
      return list;
    })().finally(() => {
      activitiesInFlight = null;
    });

    activitiesInFlight = request;
  }

  return raceWithSignal(activitiesInFlight, signal);
}

async function fetchSiteSearchShared(signal?: AbortSignal): Promise<SiteSearchResults> {
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  const now = Date.now();
  if (siteSearchCache && now - siteSearchCache.fetchedAt < CACHE_TTL_MS) {
    return siteSearchCache.data;
  }

  if (!siteSearchInFlight) {
    const request = (async (): Promise<SiteSearchResults> => {
      const result = await searchSite('', AbortSignal.timeout(REQUEST_TIMEOUT_MS));
      siteSearchCache = { data: result, fetchedAt: Date.now() };
      return result;
    })().finally(() => {
      siteSearchInFlight = null;
    });

    siteSearchInFlight = request;
  }

  return raceWithSignal(siteSearchInFlight, signal);
}

function parseRssArticles(xmlText: string): ArticleItem[] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const hasRssRoot = Boolean(doc.querySelector('rss, channel'));
  if (doc.querySelector('parsererror') || !hasRssRoot) {
    throw new Error('博客 RSS XML 格式无效');
  }

  const itemNodes = Array.from(doc.querySelectorAll('item')).slice(0, MAX_ARTICLES);
  return itemNodes.map((node, index) => {
    const title = node.querySelector('title')?.textContent?.trim() || '无标题文章';
    const link = node.querySelector('link')?.textContent?.trim() || '/blog';
    const guid = node.querySelector('guid')?.textContent?.trim();
    const rawDesc = node.querySelector('description')?.textContent ?? '';
    const plainDesc = stripHtml(rawDesc);
    const summary = plainDesc ? truncateText(plainDesc, 120) : '暂无摘要';
    const pubDate = node.querySelector('pubDate')?.textContent?.trim() ?? '';

    const categories = Array.from(node.querySelectorAll('category'))
      .map((el) => el.textContent?.trim() ?? '')
      .filter(Boolean);
    const uniqueTags = Array.from(new Set(categories));
    const category = uniqueTags[0] || '博客';

    return {
      id: guid || link || `rss-${index}`,
      title,
      summary,
      date: formatDateYmd(pubDate),
      category,
      readTime: estimateReadTime(plainDesc),
      tags: uniqueTags,
      url: link,
    };
  });
}

function mapSearchPostToArticle(post: SiteSearchPost, index: number): ArticleItem {
  const plainExcerpt = stripHtml(post.excerpt || '');
  const category = post.category?.trim() || '博客';
  return {
    id: post.href || `search-post-${index}`,
    title: post.title?.trim() || '无标题文章',
    summary: plainExcerpt ? truncateText(plainExcerpt, 120) : '暂无摘要',
    date: formatDateYmd(post.published_at || ''),
    category,
    readTime: estimateReadTime(plainExcerpt),
    tags: post.category?.trim() ? [post.category.trim()] : [],
    url: post.href || '/blog',
  };
}

export async function fetchArticles(
  signal?: AbortSignal,
): Promise<HubFetchResult<ArticleItem>> {
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  let rssError: unknown = null;
  const { signal: rssSignal, cleanup } = combineWithTimeout(signal, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/phantasi/notes.xml', {
      credentials: 'omit',
      cache: 'no-store',
      signal: rssSignal,
    });
    if (!response.ok) {
      throw new Error(`RSS 请求失败 (HTTP ${response.status})`);
    }
    const xmlText = await response.text();
    const items = parseRssArticles(xmlText);
    return { items, source: 'rss' };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) {
      throw err;
    }
    rssError = err;
  } finally {
    cleanup();
  }

  try {
    const searchResult = await fetchSiteSearchShared(signal);
    const items = searchResult.posts
      .slice(0, MAX_ARTICLES)
      .map((post, index) => mapSearchPostToArticle(post, index));
    return { items, source: 'search' };
  } catch (searchErr) {
    if (signal?.aborted || isAbortError(searchErr)) {
      throw searchErr;
    }
    const rssMsg = rssError instanceof Error ? rssError.message : String(rssError);
    const searchMsg = searchErr instanceof Error ? searchErr.message : String(searchErr);
    throw new Error(`文章数据加载失败（RSS: ${rssMsg}；站内搜索: ${searchMsg}）`);
  }
}

export async function fetchMoments(
  signal?: AbortSignal,
): Promise<HubFetchResult<MomentItem>> {
  const activities = await fetchActivitiesShared(signal);
  const items: MomentItem[] = activities.slice(0, MAX_MOMENTS).map((activity, index) => {
    const displayPlatform = formatPlatformName(activity.platform_name);
    const verb = getEventVerb(activity.event_type);
    const subject = extractActivitySubject(activity);

    let content: string;
    if (subject) {
      content =
        activity.change_count > 1
          ? `在 ${displayPlatform} ${verb}《${subject}》等 ${activity.change_count} 项动态`
          : `在 ${displayPlatform} ${verb}《${subject}》`;
    } else if (activity.change_count > 0) {
      content = `在 ${displayPlatform} ${verb} ${activity.change_count} 项动态`;
    } else {
      content = `在 ${displayPlatform} ${verb}最新动态`;
    }

    return {
      id: `moment-${activity.platform_name}-${activity.change_date}-${index}`,
      content,
      timestamp: formatRelativeTime(activity.change_date),
      mood: getPlatformMood(activity.platform_name),
      tag: `#${activity.platform_name}`,
    };
  });

  return { items, source: 'activities' };
}

function mapLibraryVideo(item: SiteSearchLibraryItem, index: number): VideoItem {
  const platformName = formatPlatformName(item.platform || '视频');
  return {
    id: `lib-video-${item.platform}-${index}`,
    title: item.title?.trim() || '未命名视频',
    platform: platformName,
    duration: '—',
    views: '—',
    publishedAt: '资料库',
    badge: getVideoBadge(item.platform || ''),
    accent: VIDEO_ACCENTS[index % VIDEO_ACCENTS.length],
    url: fallbackPlatformUrl(item.platform || ''),
  };
}

export async function fetchVideos(
  signal?: AbortSignal,
): Promise<HubFetchResult<VideoItem>> {
  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  const [activitiesRes, searchRes] = await Promise.allSettled([
    fetchActivitiesShared(signal),
    fetchSiteSearchShared(signal),
  ]);

  if (signal?.aborted) {
    throw createAbortError(signal.reason);
  }

  const hasActivities = activitiesRes.status === 'fulfilled';
  const hasSearch = searchRes.status === 'fulfilled';

  if (!hasActivities && !hasSearch) {
    const firstErr = activitiesRes.reason;
    if (firstErr instanceof Error) {
      throw firstErr;
    }
    throw new Error('视频数据加载失败');
  }

  const items: VideoItem[] = [];
  const seenTitles = new Set<string>();

  if (hasActivities) {
    const videoActivities = activitiesRes.value.filter((activity) =>
      /(bilibili|youtube)/i.test(activity.platform_name),
    );
    for (let i = 0; i < videoActivities.length; i++) {
      const activity = videoActivities[i];
      const displayPlatform = formatPlatformName(activity.platform_name);
      const subject = extractActivitySubject(activity);
      const title = subject || `${displayPlatform} 视频动态`;
      const normalizedKey = title.toLowerCase();
      if (seenTitles.has(normalizedKey)) {
        continue;
      }
      seenTitles.add(normalizedKey);

      const extractedUrl = extractUrlFromChanges(activity.changes);
      items.push({
        id: `act-video-${activity.platform_name}-${activity.change_date}-${i}`,
        title,
        platform: displayPlatform,
        duration: formatVideoDuration(activity.changes),
        views: formatVideoViews(activity.changes),
        publishedAt: formatRelativeTime(activity.change_date),
        badge: getVideoBadge(activity.platform_name),
        accent: VIDEO_ACCENTS[items.length % VIDEO_ACCENTS.length],
        url: extractedUrl || fallbackPlatformUrl(activity.platform_name),
      });
    }
  }

  if (hasSearch) {
    const libraryVideos = searchRes.value.library.filter((entry) =>
      /video/i.test(entry.item_type),
    );
    for (let i = 0; i < libraryVideos.length; i++) {
      const entry = libraryVideos[i];
      const normalizedKey = (entry.title || '').trim().toLowerCase();
      if (normalizedKey && seenTitles.has(normalizedKey)) {
        continue;
      }
      if (normalizedKey) {
        seenTitles.add(normalizedKey);
      }
      const mapped = mapLibraryVideo(entry, items.length);
      items.push(mapped);
    }
  }

  const source =
    hasActivities && hasSearch
      ? 'activities+search'
      : hasActivities
        ? 'activities'
        : 'search';

  return {
    items: items.slice(0, MAX_VIDEOS),
    source,
  };
}
