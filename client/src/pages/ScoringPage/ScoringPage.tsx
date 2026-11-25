import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import type { QaHistoryItem } from '@/types';
import { createDraft, recalculateScores } from '@/api';
import FaqFormDialog from '@/components/faq/FaqFormDialog';
import DraftList from '@/components/scoring/DraftList';
import LowScoreList from '@/components/scoring/LowScoreList';
import QaFeedbackList from '@/components/scoring/QaFeedbackList';
import QualityGapList from '@/components/scoring/QualityGapList';
import SuspectSourceList from '@/components/scoring/SuspectSourceList';

type TabKey = 'low' | 'feedback' | 'gaps' | 'suspect' | 'drafts';

const ScoringPage = () => {
  const [tab, setTab] = useState<TabKey>('low');
  const [creatingQaId, setCreatingQaId] = useState<string | null>(null);
  const [collectingQa, setCollectingQa] = useState<QaHistoryItem | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const refreshAll = useCallback(() => {
    setRefreshToken((prev: number) => prev + 1);
  }, []);

  const handleCreateDraft = useCallback(
    async (qa: QaHistoryItem) => {
      setCreatingQaId(qa.id);
      setError(null);
      try {
        const result = await createDraft(qa.id);
        if (result.answerSource === 'ai') {
          toast.success('已生成优化草稿，标准答案由 AI 生成');
        } else {
          toast.success('AI 生成未成功，已用原回答预填草稿，请人工改写');
        }
        setTab('drafts');
        refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : '生成优化草稿失败');
      } finally {
        setCreatingQaId(null);
      }
    },
    [refreshAll],
  );

  const handleRecalculate = useCallback(async () => {
    setRecalculating(true);
    setError(null);
    try {
      const result = await recalculateScores();
      toast.success(`已重评 ${result.updated} 条历史问答`);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '重评历史问答失败');
    } finally {
      setRecalculating(false);
    }
  }, [refreshAll]);

  const handleFaqSaved = useCallback(() => {
    toast.success('已提交 FAQ 收录，待人工审核');
    setCollectingQa(null);
    refreshAll();
  }, [refreshAll]);

  return (
    <div className="materials-page">
      <div className="materials-container">
        <div className="page-header">
          <div>
            <div className="page-title">评分分析</div>
            <div className="page-subtitle">
              查看低分问答与问答反馈，从优质问答收录 FAQ、生成并采纳优化草稿
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRecalculate}
            disabled={recalculating}
          >
            {recalculating ? '重评中…' : '重评历史问答'}
          </button>
        </div>

        {error && (
          <div className="error-banner">
            <span>⚠</span>
            <span>{error}</span>
            <button
              type="button"
              className="error-banner-close"
              onClick={() => setError(null)}
              aria-label="关闭错误提示"
            >
              ×
            </button>
          </div>
        )}

        <div className="link-form-tabs">
          <button
            type="button"
            className={`link-form-tab${tab === 'low' ? ' active' : ''}`}
            onClick={() => setTab('low')}
          >
            低分问答
          </button>
          <button
            type="button"
            className={`link-form-tab${tab === 'feedback' ? ' active' : ''}`}
            onClick={() => setTab('feedback')}
          >
            问答反馈
          </button>
          <button
            type="button"
            className={`link-form-tab${tab === 'gaps' ? ' active' : ''}`}
            onClick={() => setTab('gaps')}
          >
            质量缺口
          </button>
          <button
            type="button"
            className={`link-form-tab${tab === 'suspect' ? ' active' : ''}`}
            onClick={() => setTab('suspect')}
          >
            疑似来源
          </button>
          <button
            type="button"
            className={`link-form-tab${tab === 'drafts' ? ' active' : ''}`}
            onClick={() => setTab('drafts')}
          >
            优化草稿
          </button>
        </div>

        {tab === 'low' && (
          <LowScoreList
            refreshToken={refreshToken}
            creatingQaId={creatingQaId}
            onCreateDraft={handleCreateDraft}
            onCollectFaq={setCollectingQa}
          />
        )}
        {tab === 'feedback' && (
          <QaFeedbackList
            refreshToken={refreshToken}
            creatingQaId={creatingQaId}
            onCreateDraft={handleCreateDraft}
            onCollectFaq={setCollectingQa}
          />
        )}
        {tab === 'gaps' && <QualityGapList refreshToken={refreshToken} />}
        {tab === 'suspect' && <SuspectSourceList refreshToken={refreshToken} />}
        {tab === 'drafts' && <DraftList refreshToken={refreshToken} />}
      </div>

      {collectingQa && (
        <FaqFormDialog
          mode="create"
          initialQuestion={collectingQa.question}
          initialAnswer={collectingQa.answer}
          sourceSessionId={collectingQa.sessionId}
          onClose={() => setCollectingQa(null)}
          onSaved={handleFaqSaved}
        />
      )}
    </div>
  );
};

export default ScoringPage;
