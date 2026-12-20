import { useCallback, useEffect, useRef, useState } from 'react';
import { emitBugEvent, type BugEventKind } from './bugBus';

export type HubSectionStatus = 'loading' | 'success' | 'error' | 'empty';

export interface UseHubSectionOptions {
  /** bugBus 事件种类，缺省 'api-error'（数据请求失败）。 */
  bugKind?: BugEventKind;
  /** 板块标识，拼进 bug 事件 detail 便于区分来源，如 'hub-articles'。 */
  bugLabel?: string;
}

export interface UseHubSectionResult<T> {
  items: T[];
  source: string;
  status: HubSectionStatus;
  error: Error | null;
  retry: () => void;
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

export function useHubSection<T>(
  fetcher: (signal: AbortSignal) => Promise<{ items: T[]; source: string }>,
  options?: UseHubSectionOptions,
): UseHubSectionResult<T> {
  const [items, setItems] = useState<T[]>([]);
  const [source, setSource] = useState<string>('');
  const [status, setStatus] = useState<HubSectionStatus>('loading');
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const bugKindRef = useRef<BugEventKind>(options?.bugKind ?? 'api-error');
  bugKindRef.current = options?.bugKind ?? 'api-error';
  const bugLabelRef = useRef(options?.bugLabel);
  bugLabelRef.current = options?.bugLabel;

  const retry = useCallback(() => {
    setRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError(null);

    fetcherRef
      .current(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) {
          return;
        }
        setItems(result.items);
        setSource(result.source);
        setError(null);
        setStatus(result.items.length > 0 ? 'success' : 'empty');
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbortError(err)) {
          return;
        }
        const normalized = err instanceof Error ? err : new Error(String(err));
        setError(normalized);
        setStatus('error');
        emitBugEvent(
          bugKindRef.current,
          bugLabelRef.current
            ? `${bugLabelRef.current}: ${normalized.message}`
            : normalized.message,
        );
      });

    return () => {
      controller.abort();
    };
  }, [retryCount]);

  return {
    items,
    source,
    status,
    error,
    retry,
  };
}
