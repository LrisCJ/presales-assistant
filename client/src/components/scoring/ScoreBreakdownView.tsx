import type { CSSProperties } from 'react';
import type { ScoreBreakdown } from '@/types';
import { SCORE_DIMENSIONS, SCORE_DIMENSION_LABELS } from '@/types';

interface ScoreBreakdownViewProps {
  score?: number;
  breakdown: ScoreBreakdown | null;
}

const getFillColor = (value: number): string => {
  if (value < 60) return 'var(--app-color-error)';
  if (value < 80) return 'var(--app-color-warning)';
  return 'var(--app-color-success)';
};

const getFillStyle = (value: number): CSSProperties => ({
  width: `${Math.max(0, Math.min(100, value))}%`,
  background: getFillColor(value),
});

const ScoreBreakdownView = ({ score, breakdown }: ScoreBreakdownViewProps) => {
  if (!breakdown) {
    return (
      <div className="score-breakdown-empty">
        该问答尚未评分
      </div>
    );
  }

  return (
    <div className="score-breakdown">
      {score !== undefined && (
        <div className="score-breakdown-total">
          <span>总分</span>
          <strong>{score}</strong>
          <span className="text-muted">/ 100</span>
        </div>
      )}
      {SCORE_DIMENSIONS.map((dimension: (typeof SCORE_DIMENSIONS)[number]) => (
        <div className="score-dim" key={dimension}>
          <span className="score-dim-label">{SCORE_DIMENSION_LABELS[dimension]}</span>
          <div
            className="score-dim-bar"
            role="img"
            aria-label={`${SCORE_DIMENSION_LABELS[dimension]} ${breakdown[dimension]} 分`}
          >
            <div className="score-dim-fill" style={getFillStyle(breakdown[dimension])} />
          </div>
          <span className="score-dim-value">{breakdown[dimension]}</span>
        </div>
      ))}
    </div>
  );
};

export default ScoreBreakdownView;
