import { useCallback, useState } from 'react';
import { logger } from '@lark-apaas/client-toolkit/logger';

/** 选型查询的历史搜索词，按浏览器会话保存 */
export const QUERY_HISTORY_KEY: string = 'custom-query-history';
const QUERY_HISTORY_LIMIT: number = 5;

/** 读取会话内的历史搜索词（去重、最新的在前，最多 5 个） */
export const readQueryHistory = (): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw: string | null = window.sessionStorage.getItem(QUERY_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: string[] = parsed
      .filter(
        (item: unknown): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      )
      .map((item: string) => item.trim());
    return items.slice(0, QUERY_HISTORY_LIMIT);
  } catch (error: unknown) {
    logger.warn('读取查询历史失败', error);
    return [];
  }
};

const writeQueryHistory = (items: string[]): void => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(QUERY_HISTORY_KEY, JSON.stringify(items));
  } catch (error: unknown) {
    logger.warn('写入查询历史失败，历史只在当前页面内有效', error);
  }
};

export interface QueryHistoryControls {
  /** 历史搜索词，最新的在前 */
  history: string[];
  /** 当前停留的位置，-1 表示还没有发起过查询 */
  currentIndex: number;
  canGoPrev: boolean;
  canGoNext: boolean;
  /** 提交搜索时记录一个词，去重后放到最前 */
  push: (keyword: string) => void;
  /** 上一个（更早的）搜索词，到边界返回 null */
  prev: () => string | null;
  /** 下一个（更新的）搜索词，到边界返回 null */
  next: () => string | null;
}

export const useQueryHistory = (
  initialKeyword: string,
): QueryHistoryControls => {
  const [history, setHistory] = useState<string[]>(() => {
    const stored: string[] = readQueryHistory();
    const trimmed: string = initialKeyword.trim();
    if (!trimmed) return stored;
    const merged: string[] = [
      trimmed,
      ...stored.filter((item: string) => item !== trimmed),
    ].slice(0, QUERY_HISTORY_LIMIT);
    writeQueryHistory(merged);
    return merged;
  });
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    initialKeyword.trim().length > 0 && history.length > 0 ? 0 : -1,
  );

  const push = useCallback((keyword: string): void => {
    const trimmed: string = keyword.trim();
    if (!trimmed) return;
    setHistory((previous: string[]) => {
      const merged: string[] = [
        trimmed,
        ...previous.filter((item: string) => item !== trimmed),
      ].slice(0, QUERY_HISTORY_LIMIT);
      writeQueryHistory(merged);
      return merged;
    });
    setCurrentIndex(0);
  }, []);

  const prev = useCallback((): string | null => {
    const nextIndex: number = currentIndex + 1;
    if (nextIndex < 0 || nextIndex >= history.length) return null;
    setCurrentIndex(nextIndex);
    return history[nextIndex] ?? null;
  }, [currentIndex, history]);

  const next = useCallback((): string | null => {
    const nextIndex: number = currentIndex - 1;
    if (nextIndex < 0 || nextIndex >= history.length) return null;
    setCurrentIndex(nextIndex);
    return history[nextIndex] ?? null;
  }, [currentIndex, history]);

  return {
    history,
    currentIndex,
    canGoPrev: currentIndex >= 0 && currentIndex + 1 < history.length,
    canGoNext: currentIndex > 0,
    push,
    prev,
    next,
  };
};
