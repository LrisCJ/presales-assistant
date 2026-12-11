import { useState, useRef, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessagesSquare, ImagePlus, X } from 'lucide-react';
import { toast } from 'sonner';
import type {
  ChatMessageData,
  ChatRequest,
  FeedbackType,
} from '@/types';
import { chat, sendFeedback } from '@/api';
import { useRecord } from '@/api/presales';
import { getApiErrorMessage } from '@/lib/api-error';
import { CHAT_IMAGE_MAX_BYTES, recognizeChatImage } from '@/lib/image-recognition';
import { Image } from '@/components/ui/image';
import type { AiContextDoc, PresalesRecord } from '@shared/api.interface';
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

const HISTORY_TEXT_MAX = 3000;

/** 记录带入的历史对话，拼在检索上下文前，让追问能延续原问题里的产品与客户背景 */
const buildHistoryText = (record: PresalesRecord): string => {
  const text = `【历史记录】\n问：${record.input}\n答：${record.content}`;
  return text.length > HISTORY_TEXT_MAX ? text.slice(0, HISTORY_TEXT_MAX) : text;
};

/** 记录只存在资料 id 与名称，问答页按最小结构展示 */
const mapRecordDocs = (record: PresalesRecord): AiContextDoc[] =>
  record.docIds.map((id: string, index: number) => ({
    id,
    name: record.docNames[index] ?? '历史引用资料',
    category: 'other',
    model: null,
    sku: null,
  }));

const ChatPage = () => {
  const [searchParams] = useSearchParams();
  const recordId: string | null = searchParams.get('record');
  const prefillQuestion: string | null = searchParams.get('q');
  const recordQuery = useRecord(recordId ?? undefined);
  const loadedRecordRef = useRef<string | null>(null);
  const prefilledQuestionRef = useRef<string | null>(null);
  const historyText: string | null = recordQuery.data
    ? buildHistoryText(recordQuery.data)
    : null;

  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackPendingId, setFeedbackPendingId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const sessionIdRef = useRef<string>(createSessionId());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [imageProgress, setImageProgress] = useState('');

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, scrollToBottom]);

  // 记录详情跳转 /chat?record=<id>：把记录的问题与回答带入对话，之后可继续追问
  useEffect(() => {
    const record: PresalesRecord | undefined = recordQuery.data;
    if (!record || record.type !== 'question') return;
    if (loadedRecordRef.current === record.id) return;

    loadedRecordRef.current = record.id;
    setMessages((prev: ChatMessageData[]) => [
      {
        id: `record-question-${record.id}`,
        role: 'user',
        content: record.input,
        createdAt: record.createdAt,
      },
      {
        id: `record-answer-${record.id}`,
        role: 'assistant',
        content: record.content,
        question: record.input,
        docLinks: [],
        presalesDocs: mapRecordDocs(record),
        createdAt: record.createdAt,
      },
      ...prev,
    ]);
  }, [recordQuery.data]);

  useEffect(() => {
    if (!recordQuery.error) return;
    setError(getApiErrorMessage(recordQuery.error, '加载记录失败，请重试'));
  }, [recordQuery.error]);

  // 轻定制产品卡「问 AI」跳转 /chat?q=<问题>：只预填输入框，由用户确认后手动发送
  // 同时带 record 时一律按记录处理；已消费过的参数不再回填，避免用户清空后被写回
  useEffect(() => {
    if (recordId || !prefillQuestion) return;
    const question: string = prefillQuestion.trim();
    if (!question) return;
    if (prefilledQuestionRef.current === prefillQuestion) return;
    prefilledQuestionRef.current = prefillQuestion;
    setInput(question);
  }, [recordId, prefillQuestion]);

  const handleSend = useCallback(async () => {
    const typed = input.trim();
    const file = imageFile;
    if ((!typed && !file) || loading) return;

    // 只发图片时补一个默认问题，识别结果会在发送前先拿到
    const question = typed || '这张图片里是什么设备？请识别型号与关键接口';
    const previewUrl = imagePreview;

    setInput('');
    setError(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const userMessageId = createId();
    setMessages((prev: ChatMessageData[]) => [
      ...prev,
      {
        id: userMessageId,
        role: 'user',
        content: question,
        imageUrl: previewUrl,
        createdAt: new Date().toISOString(),
      },
    ]);
    setLoading(true);

    let insight: string | null = null;
    let uploadedUrl: string | null = previewUrl;
    if (file) {
      setRecognizing(true);
      setImageProgress('正在上传并识别图片…');
      try {
        const recognized = await recognizeChatImage(file, (text: string) => {
          setImageProgress(text);
        });
        insight = recognized.description;
        uploadedUrl = recognized.url ?? previewUrl;
        setMessages((prev: ChatMessageData[]) =>
          prev.map((item: ChatMessageData) =>
            item.id === userMessageId
              ? { ...item, imageInsight: insight, imageUrl: uploadedUrl }
              : item,
          ),
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : '图片识别失败，请重试或换一张更清晰的图片',
        );
        setMessages((prev: ChatMessageData[]) =>
          prev.filter((item: ChatMessageData) => item.id !== userMessageId),
        );
        setRecognizing(false);
        setImageProgress('');
        setLoading(false);
        return;
      }
      setRecognizing(false);
      setImageProgress('');
      // 图片已随消息发出：清空待发送状态，但保留消息里的预览地址不释放
      previewUrlRef.current = null;
      setImageFile(null);
      setImagePreview(null);
    }

    try {
      const payload: ChatRequest = {
        question,
        sessionId: sessionIdRef.current,
        channel: 'web',
      };
      if (historyText) payload.historyText = historyText;
      if (insight) payload.image = { url: uploadedUrl ?? null, description: insight };
      const response = await chat(payload);

      if (response.sessionId) {
        sessionIdRef.current = response.sessionId;
      }

      setMessages((prev: ChatMessageData[]) => [
        ...prev,
        {
          id: createId(),
          role: 'assistant',
          content: response.answer,
          question,
          docLinks: response.docLinks ?? [],
          presalesDocs: response.presalesDocs ?? [],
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
  }, [input, loading, historyText, imageFile, imagePreview]);

  const selectImage = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('只支持图片文件（png / jpg / webp 等）');
      return;
    }
    if (file.size > CHAT_IMAGE_MAX_BYTES) {
      setError('图片超过 8MB，请压缩后再上传');
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setImagePreview(objectUrl);
    setImageFile(file);
    setImageProgress('');
    setError(null);
  }, []);

  const handleImagePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (picked) selectImage(picked);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const item = Array.from(e.clipboardData?.items ?? []).find((entry: DataTransferItem) =>
      entry.type.startsWith('image/'),
    );
    const pasted = item?.getAsFile();
    if (!pasted) return;
    e.preventDefault();
    selectImage(pasted);
  };

  const removeImage = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setImageFile(null);
    setImagePreview(null);
    setImageProgress('');
  };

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
            <span className="chat-messages-empty-icon text-muted-foreground">
              <MessagesSquare className="size-8" />
            </span>
            <h3>售前技术助手</h3>
            <p>
              查产品参数、答客户技术问题、出技术方案。可以直接贴商详链接、型号（如
              J4012）或 SKU 提问，也可以上传或粘贴板卡照片、接口特写、报错截图，我会先识别图片再检索产品资料作答。
              回答下方可以保存为记录、生成方案或收录为 FAQ。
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
                <div className="chat-message-avatar">答</div>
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
        {(imagePreview || recognizing) && (
          <div className="mx-auto mb-2 flex max-w-[900px] items-start gap-3 rounded-lg border border-border bg-muted/40 p-2">
            {imagePreview ? (
              <Image
                src={imagePreview}
                alt="待识别的图片"
                width={64}
                height={64}
                className="size-16 shrink-0 rounded object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-xs font-medium">
                  {imageFile?.name ?? '图片'}
                </span>
                {recognizing ? (
                  <span className="shrink-0 text-xs text-muted-foreground">识别中…</span>
                ) : (
                  <button
                    type="button"
                    className="ml-auto shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    onClick={removeImage}
                    aria-label="移除图片"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-1 max-h-16 overflow-hidden whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                {recognizing
                  ? imageProgress || '正在识别图片…'
                  : '发送时会先识别图片内容，再结合识别结果检索产品资料作答'}
              </p>
            </div>
          </div>
        )}
        <div className="chat-input-wrapper">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImagePicked}
            aria-label="选择图片文件"
          />
          <button
            type="button"
            className="mb-1.5 shrink-0 rounded-lg p-2.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
            onClick={() => imageInputRef.current?.click()}
            disabled={loading || recognizing}
            title="上传图片（也可直接粘贴截图）"
            aria-label="上传图片"
          >
            <ImagePlus className="size-5" />
          </button>
          <textarea
            ref={textareaRef}
            className="chat-input"
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="输入问题，也可上传或粘贴图片一起提问；Enter 发送，Shift+Enter 换行…"
            aria-label="输入问题"
            rows={1}
            disabled={loading}
          />
          <button
            type="button"
            className="chat-send-btn"
            onClick={handleSend}
            disabled={(!input.trim() && !imageFile) || loading}
            title="发送"
            aria-label="发送问题"
          >
            ➤
          </button>
        </div>
        <div className="chat-input-hint">
          可上传板卡照片、接口特写或报错截图一起提问；回答基于资料库内容生成，如有未覆盖的问题请先在“材料管理”中补充资料
        </div>
      </div>

      {historyOpen && <HistoryDialog onClose={() => setHistoryOpen(false)} />}
    </div>
  );
};

export default ChatPage;
