import {
  ANSWER_STAGE_LABELS,
  ANSWER_STAGE_STATUS_LABELS,
  type AnswerStageTrace,
} from '@/types';

interface AnswerStagesProps {
  trace: AnswerStageTrace[];
}

const formatDuration = (ms: number): string => {
  if (ms <= 0) return '-';
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
};

/** 回答流水线四阶段结果：每阶段的状态、耗时与摘要 */
const AnswerStages = ({ trace }: AnswerStagesProps) => {
  if (trace.length === 0) return null;

  return (
    <div className="answer-stages" aria-label="回答处理过程">
      <div className="answer-stages-header">处理过程</div>
      <ol className="answer-stages-list">
        {trace.map((stage: AnswerStageTrace) => (
          <li className="answer-stage" key={stage.key}>
            <span className={`answer-stage-status ${stage.status}`}>
              {ANSWER_STAGE_STATUS_LABELS[stage.status]}
            </span>
            <span className="answer-stage-name">{stage.label}</span>
            <span className="answer-stage-duration">{formatDuration(stage.durationMs)}</span>
            <span className="answer-stage-detail">{stage.error ?? stage.detail}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export const AnswerStagesPending = () => (
  <div className="answer-stages pending" aria-label="回答处理中">
    <div className="answer-stages-header">处理过程</div>
    <ol className="answer-stages-list">
      {(['classify', 'retrieve', 'web-search', 'assemble'] as const).map((key) => (
        <li className="answer-stage" key={key}>
          <span className="answer-stage-status running">进行中</span>
          <span className="answer-stage-name">{ANSWER_STAGE_LABELS[key]}</span>
        </li>
      ))}
    </ol>
  </div>
);

export default AnswerStages;
