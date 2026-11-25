import { useState, useEffect, useMemo, useCallback } from 'react';
import type { ReactNode } from 'react';
import type { Chunk, Material } from '@/types';
import {
  CHUNK_GRANULARITY_LABELS,
  isChunkGranularity,
} from '@shared/api.interface';
import type { ChunkGranularity } from '@shared/api.interface';
import { getChunks } from '@/api';

interface ChunkViewerProps {
  material: Material;
  onClose: () => void;
}

const highlightText = (text: string, query: string): ReactNode => {
  if (!query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const queryLower = query.toLowerCase();
  return text.split(regex).map((part: string, idx: number) => {
    if (part && part.toLowerCase() === queryLower) {
      return (
        <mark key={idx} className="search-highlight">
          {part}
        </mark>
      );
    }
    return part;
  });
};

const ChunkViewer = ({ material, onClose }: ChunkViewerProps) => {
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchChunks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getChunks(material.id, 1, 100);
      setChunks(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载章节失败');
    } finally {
      setLoading(false);
    }
  }, [material.id]);

  useEffect(() => {
    fetchChunks();
  }, [fetchChunks]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const filteredChunks = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return chunks;
    return chunks.filter(
      (chunk: Chunk) =>
        chunk.content.toLowerCase().includes(keyword) ||
        (chunk.sectionTitle ?? '').toLowerCase().includes(keyword),
    );
  }, [chunks, search]);

  return (
    <div
      className="modal-overlay"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${material.title} 的章节内容`}
      >
        <div className="modal-header">
          <div>
            <div className="modal-title">{material.title}</div>
            <div className="text-secondary" style={{ fontSize: 13, marginTop: 4 }}>
              共 {material.chunkCount} 章节 · {material.charCount.toLocaleString()} 字符
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="modal-body">
          {loading && (
            <div className="empty-state">
              <div className="loading-dots" style={{ fontSize: 24 }}>
                <span />
                <span />
                <span />
              </div>
              <div className="text-secondary mt-md">加载章节中…</div>
            </div>
          )}

          {error && (
            <div className="error-banner">
              <span>⚠</span>
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && (
            <>
              <div className="chunk-search-wrapper">
                <input
                  className="input"
                  type="text"
                  aria-label="搜索章节内容"
                  placeholder="搜索章节内容…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {filteredChunks.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-text">
                    {search ? '未找到匹配的章节' : '暂无章节数据'}
                  </div>
                </div>
              ) : (
                <div className="chunk-list">
                  {filteredChunks.map((chunk: Chunk) => {
                    const granularity: ChunkGranularity = isChunkGranularity(
                      chunk.granularity,
                    )
                      ? chunk.granularity
                      : 'legacy';
                    return (
                      <div key={chunk.id} className="chunk-item">
                        <div className="chunk-item-header">
                          <span className="chunk-index">
                            #{chunk.chunkIndex + 1}
                          </span>
                          <span className="badge badge-pending">
                            {CHUNK_GRANULARITY_LABELS[granularity]}
                          </span>
                          <div className="chunk-meta">
                            {chunk.sectionTitle && (
                              <span>章节：{chunk.sectionTitle}</span>
                            )}
                            {chunk.pageNumber !== null && (
                              <span>第 {chunk.pageNumber} 页</span>
                            )}
                            <span>{chunk.content.length} 字符</span>
                            <span>{chunk.tokenCount} tokens</span>
                          </div>
                        </div>
                        <div className="chunk-content">
                          {highlightText(chunk.content, search)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChunkViewer;
