import type { CSSProperties } from 'react';

interface ScoreBadgeProps {
  score: number;
}

const getBadgeStyle = (score: number): CSSProperties => {
  if (score < 60) {
    return { color: 'var(--app-color-error)', background: 'var(--app-color-error-bg)' };
  }
  if (score < 80) {
    return { color: 'var(--app-color-warning)', background: 'var(--app-color-warning-bg)' };
  }
  return { color: 'var(--app-color-success)', background: 'var(--app-color-success-bg)' };
};

const ScoreBadge = ({ score }: ScoreBadgeProps) => (
  <span className="score-badge" style={getBadgeStyle(score)} aria-label={`评分 ${score} 分`}>
    {score}
  </span>
);

export default ScoreBadge;
