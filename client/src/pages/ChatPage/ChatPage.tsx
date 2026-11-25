import { useState, useRef, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import type { ChatMessageData, FeedbackType } from '@/types';
import { chat, sendFeedback } from '@/api';
import ChatMessage from '@/components/chat/ChatMessage';
import { AnswerStagesPending } from '@/components/chat/AnswerStages';
import HistoryDialog from '@/components/chat/HistoryDialog';

const createId = (): string => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const createSessionId = (): string => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return createId();
};

const ChatPage = () => {
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackPendingId, setFeedbackPendingId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const sessionIdRef = useRef<string>(createSessionId());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  const handleSend = useCallback(async () => {
    const question = input.trim();
    if (!question || loading) return;

    setInput('');
    setError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    setMessages((prev: ChatMessageData[]) => [
      ...prev,
      {
        id: createId(),
        role: 'user',
        content: question,
        createdAt: new Date().toISOString(),
      },
    ]);
    setLoading(true);

    try {
      const response = await chat({
        question,
        sessionId: sessionIdRef.current,
        channel: 'web',
      });

      if (response.sessionId) {
        sessionIdRef.current = response.sessionId;
      }

      setMessages((prev: ChatMessageData[]) => [
        ...prev,
        {
          id: createId(),
          role: 'assistant',
          content: response.answer,
          sources: response.sources,
          webPages: response.webPages,
          selectionGuides: response.selectionGuides ?? [],
          webSearch: response.webSearch,
          isGrounded: response.isGrounded,
          relevanceScore: response.relevanceScore,
          historyId: response.historyId,
          sessionId: response.sessionId,
          answerSource: response.answerSource,
          faqMatch: response.faqMatch,
          verification: response.verification,
          trace: response.trace,
          product: response.product ?? null,
          contextResolution: response.contextResolution ?? null,
          jetpackFlash: response.jetpackFlash ?? null,
          feedback: null,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : '发送失败，请重试';
      setError(errorMsg);
      setMessages((prev: ChatMessageData[]) => [
        ...prev,
        {
          id: createId(),
          role: 'assistant',
          content: `抱歉，处理您的问题时出现问题：${errorMsg}`,
          createdAt: new Date().toISOString(),
          isGrounded: false,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, [input, loading]);

  const handleFeedback = useCallback(
    async (
      messageId: string,
      feedback: FeedbackType,
      correction?: string,
    ): Promise<boolean> => {
      const target = messages.find((item: ChatMessageData) => item.id === messageId);
      if (!target || !target.historyId) return false;

      // 再次点击同一按钮视为取消：不发请求，仅清空本地状态
      if (!correction && target.feedback === feedback) {
        setMessages((prev: ChatMessageData[]) =>
          prev.map((item: ChatMessageData) =>
            item.id === messageId ? { ...item, feedback: null } : item,
          ),
        );
        return true;
      }

      setError(null);
      setFeedbackPendingId(messageId);
      try {
        const result = await sendFeedback(target.historyId, feedback, correction);
        setMessages((prev: ChatMessageData[]) =>
          prev.map((item: ChatMessageData) =>
            item.id === messageId ? { ...item, feedback } : item,
          ),
        );
        if (feedback === 'negative' && correction) {
          if (result.correctionApplied) {
            const flaggedSuffix =
              result.flaggedSources > 0
                ? `，并标记了 ${result.flaggedSources} 条疑似来源`
                : '';
            toast.success(`已记录纠正，已生成待审 FAQ 草稿${flaggedSuffix}`);
          } else {
            toast.success('已记录反馈');
          }
        }
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : '反馈提交失败');
        return false;
      } finally {
        setFeedbackPendingId(null);
      }
    },
    [messages],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    }
  };

  return (
    <div className="chat-page">
      <div className="chat-messages">
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setHistoryOpen(true)}
          >
            问答历史
          </button>
        </div>

        {messages.length === 0 && !loading ? (
          <div className="chat-messages-empty">
            <div className="chat-messages-empty-icon">💬</div>
            <h3>售前智能助手</h3>
            <p>
              我可以基于您的资料库回答售前相关问题。请在下方输入您的问题，
              我会从已上传的材料中检索相关信息并给出有依据的回答。
            </p>
          </div>
        ) : (
          <>
            {messages.map((message: ChatMessageData) => (
              <ChatMessage
                key={message.id}
                message={message}
                onFeedback={handleFeedback}
                feedbackPending={feedbackPendingId === message.id}
              />
            ))}
            {loading && (
              <div className="chat-message assistant">
                <div className="chat-message-avatar">AI</div>
                <div className="chat-message-content">
                  <div className="chat-message-bubble">
                    <div className="loading-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                  <AnswerStagesPending />
                </div>
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && (
        <div className="error-banner" style={{ margin: '0 var(--app-space-xl)' }}>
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

      <div className="chat-input-area">
        <div className="chat-input-wrapper">
          <textarea
            ref={textareaRef}
            className="chat-input"
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder="输入您的问题，按 Enter 发送，Shift+Enter 换行…"
            aria-label="输入问题"
            rows={1}
            disabled={loading}
          />
          <button
            type="button"
            className="chat-send-btn"
            onClick={handleSend}
            disabled={!input.trim() || loading}
            title="发送"
            aria-label="发送问题"
          >
            ➤
          </button>
        </div>
        <div className="chat-input-hint">
          回答基于资料库内容生成，如有未覆盖的问题请先在“材料管理”中补充资料
        </div>
      </div>

      {historyOpen && <HistoryDialog onClose={() => setHistoryOpen(false)} />}
    </div>
  );
};

export default ChatPage;
