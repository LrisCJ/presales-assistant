import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SourceReference } from '@/types';
import {
  CHUNK_GRANULARITY_LABELS,
  isChunkGranularity,
} from '@shared/api.interface';
import type { ChunkGranularity } from '@shared/api.interface';

interface SourceCardProps {
  source: SourceReference;
  index: number;
}

const SourceCard = ({ source, index }: SourceCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const granularity: ChunkGranularity = isChunkGranularity(source.granularity)
    ? source.granularity
    : 'legacy';

  return (
    <div className={`source-card ${expanded ? 'expanded' : ''}`}>
      <button
        type="button"
        className="source-card-header"
        aria-expanded={expanded}
        onClick={() => setExpanded((value: boolean) => !value)}
      >
        <span className="source-card-index">{index}</span>
        <span className="source-card-title" title={source.materialTitle}>
          {source.materialTitle}
        </span>
        <span className="badge badge-pending">
          {CHUNK_GRANULARITY_LABELS[granularity]}
        </span>
        {source.truncated === true && (
          <span className="badge badge-pending">节选</span>
        )}
        <span className="source-card-score">
          相关度 {(source.relevanceScore * 100).toFixed(0)}%
        </span>
        <span className="source-card-arrow">▶</span>
      </button>
      {expanded && (
        <div className="source-card-body">
          {source.sectionTitle && (
            <div className="source-card-section">
              章节：{source.sectionTitle}
              {source.pageNumber !== null && ` · 第 ${source.pageNumber} 页`}
            </div>
          )}
          {source.pageNumber !== null && !source.sectionTitle && (
            <div className="source-card-section">第 {source.pageNumber} 页</div>
          )}
          <div className="source-card-content">{source.content}</div>
          <Link className="source-card-link" to="/knowledge/materials">
            <span>📄</span>
            <span>查看材料详情</span>
          </Link>
        </div>
      )}
    </div>
  );
};

export default SourceCard;
