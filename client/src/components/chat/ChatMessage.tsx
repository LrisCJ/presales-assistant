import { useState, type CSSProperties } from 'react';
import { Globe, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { ChatMessageData, FeedbackType } from '@/types';
import {
  CONFIDENCE_LEVEL_LABELS,
  GUARDRAIL_REASON_LABELS,
  VERIFICATION_QUESTION_TYPE_LABELS,
} from '@/types';
import SourceCard from './SourceCard';
import ProductCard from './ProductCard';
import JetpackFlashCard from './JetpackFlashCard';
import SelectionGuides from './SelectionGuides';
import AnswerStages from './AnswerStages';
import SearchSources from './SearchSources';
import AnswerActions from './AnswerActions';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { Image } from '@/components/ui/image';

interface ChatMessageProps {
  message: ChatMessageData;
  /** 返回 true 表示反馈已成功提交，调用方用于收起纠正输入区 */
  onFeedback?: (
    messageId: string,
    feedback: FeedbackType,
    correction?: string,
  ) => Promise<boolean>;
  feedbackPending?: boolean;
}

const getFeedbackButtonStyle = (active: boolean): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 24,
  height: 24,
  padding: 0,
  border: 'none',
  background: 'transparent',
  borderRadius: 'var(--app-radius-sm)',
  color: active ? 'var(--app-color-primary)' : 'var(--app-color-text-muted)',
  cursor: 'pointer',
  transition: 'color var(--app-transition)',
});

const ChatMessage = ({ message, onFeedback, feedbackPending }: ChatMessageProps) => {
  const isUser = message.role === 'user';
  const canFeedback = !isUser && Boolean(message.historyId) && Boolean(onFeedback);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const closeCorrection = (): void => {
    setCorrectionOpen(false);
    setCorrectionText('');
  };

  const handleNegativeClick = (): void => {
    if (correctionOpen) {
      closeCorrection();
      return;
    }
    setCorrectionText('');
    setCorrectionOpen(true);
  };

  const handleSubmitCorrection = async (): Promise<void> => {
    if (!onFeedback || submittingCorrection) return;
    setSubmittingCorrection(true);
    const trimmed = correctionText.trim();
    try {
      const ok = await onFeedback(
        message.id,
        'negative',
        trimmed ? trimmed : undefined,
      );
      if (ok) closeCorrection();
    } finally {
      setSubmittingCorrection(false);
    }
  };

  const feedbackDisabled = Boolean(feedbackPending) || submittingCorrection;
  const showAnswerActions: boolean =
    !isUser &&
    Boolean(message.question?.trim()) &&
    message.content.trim().length > 0;

  return (
    <div className={`chat-message ${isUser ? 'user' : 'assistant'}`}>
      <div className="chat-message-avatar">{isUser ? '我' : '答'}</div>
      <div className="chat-message-content">
        {!isUser && message.contextResolution?.usedContext && (
          <div className="context-resolution-notice">
            <span className="context-resolution-badge">结合上文</span>
            <span>
              已结合上文理解为：{message.contextResolution.standaloneQuestion}
            </span>
          </div>
        )}

        {!isUser && message.verification && (
          <div className="verification-bar">
            <span className={`verification-badge type-${message.verification.questionType}`}>
              {VERIFICATION_QUESTION_TYPE_LABELS[message.verification.questionType]}
            </span>
            <span className={`verification-badge confidence-${message.verification.confidence}`}>
              置信度 {CONFIDENCE_LEVEL_LABELS[message.verification.confidence]}
            </span>
            {message.verification.guardrail !== 'none' && (
              <span className="verification-badge guardrail">
                {GUARDRAIL_REASON_LABELS[message.verification.guardrail]}
              </span>
            )}
          </div>
        )}

        {isUser && message.imageUrl ? (
          <Image
            src={message.imageUrl}
            alt="客户随问题上传的图片"
            width={240}
            className="mb-2 max-h-56 w-auto max-w-[260px] rounded-lg border border-border object-cover"
          />
        ) : null}

        {isUser && message.imageInsight ? (
          <details className="mb-2 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">图片识别结果</summary>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed">
              {message.imageInsight}
            </p>
          </details>
        ) : null}

        <div className="chat-message-bubble">{message.content}</div>

        {!isUser && message.product ? (
          <ProductCard product={message.product} />
        ) : null}

        {!isUser && message.jetpackFlash ? (
          <JetpackFlashCard support={message.jetpackFlash} />
        ) : null}

        {!isUser && message.trace && message.trace.length > 0 && (
          <AnswerStages trace={message.trace} />
        )}

        {!isUser && message.answerSource === 'faq' && (
          <div className="faq-source-notice">
            <span className="faq-source-badge">FAQ</span>
            <span>
              来自FAQ库{message.faqMatch?.question ? `：${message.faqMatch.question}` : ''}
            </span>
          </div>
        )}

        {!isUser && !message.isGrounded && (
          <div className="ungrounded-notice">
            <span>⚠</span>
            <span>该回答未在资料库中找到充分依据，请谨慎参考</span>
          </div>
        )}

        {!isUser && message.selectionGuides && message.selectionGuides.length > 0 && (
          <SelectionGuides guides={message.selectionGuides} />
        )}

        {!isUser && message.webPages && message.webPages.length > 0 && (
          <div className="sources-list">
            <div className="sources-header">
              <Globe size={14} />
              <span>已读取网页（{message.webPages.length}）</span>
            </div>
            {message.webPages.map((page) => (
              <div className="source-card expanded" key={page.url}>
                <div className="source-card-body">
                  <div className="source-card-section">{page.title}</div>
                  <UniversalLink
                    className="source-card-link"
                    to={page.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>{page.url}</span>
                  </UniversalLink>
                  <div className="source-card-content">
                    已抓取正文与规格表，共 {page.charCount} 字符
                    {page.fromCache ? ' · 命中网页索引缓存' : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isUser && message.webSearch && (
          <SearchSources webSearch={message.webSearch} />
        )}

        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="sources-list">
            <div className="sources-header">
              <span>📎</span>
              <span>来源引用（{message.sources.length}）</span>
            </div>
            {message.sources.map((source, idx: number) => (
              <SourceCard
                key={`${source.chunkId}-${idx}`}
                source={source}
                index={idx + 1}
              />
            ))}
          </div>
        )}

        {showAnswerActions ? (
          <AnswerActions
            question={message.question ?? ''}
            answer={message.content}
            docLinks={message.docLinks}
            presalesDocs={message.presalesDocs}
          />
        ) : null}

        <div className="chat-message-meta">
          <span>
            {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          {!isUser && message.relevanceScore !== undefined && (
            <span>· 相关度 {(message.relevanceScore * 100).toFixed(0)}%</span>
          )}
          {canFeedback && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                marginLeft: 'auto',
              }}
            >
              <button
                type="button"
                aria-label="标记回答有帮助"
                aria-pressed={message.feedback === 'positive'}
                disabled={feedbackDisabled}
                onClick={() => {
                  closeCorrection();
                  void onFeedback?.(message.id, 'positive');
                }}
                style={getFeedbackButtonStyle(message.feedback === 'positive')}
              >
                <ThumbsUp size={14} />
              </button>
              <button
                type="button"
                aria-label="标记回答没有帮助"
                aria-pressed={message.feedback === 'negative'}
                aria-expanded={correctionOpen}
                disabled={feedbackDisabled}
                onClick={handleNegativeClick}
                style={getFeedbackButtonStyle(message.feedback === 'negative')}
              >
                <ThumbsDown size={14} />
              </button>
            </div>
          )}
        </div>

        {canFeedback && correctionOpen && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--app-space-sm)',
              marginTop: 'var(--app-space-sm)',
            }}
          >
            <label
              className="link-form-label"
              htmlFor={`correction-${message.id}`}
            >
              哪里不对？（可选，填了会生成待审 FAQ 草稿）
            </label>
            <textarea
              id={`correction-${message.id}`}
              className="textarea"
              value={correctionText}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setCorrectionText(e.target.value)
              }
              rows={2}
              maxLength={2000}
              aria-label="回答纠正内容"
              placeholder="例如：R1125 的网口是千兆，不是百兆"
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 'var(--app-space-sm)',
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={submittingCorrection}
                onClick={closeCorrection}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={submittingCorrection}
                onClick={() => {
                  void handleSubmitCorrection();
                }}
              >
                {submittingCorrection ? '提交中…' : '提交反馈'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChatMessage;
