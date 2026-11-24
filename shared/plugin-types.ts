// ---- plugin:presales_assistant_ai ----
// ============================================================
// 插件 presales_assistant_ai (售前技术支持 AI) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type PresalesAssistantAiInput = {
  /** 检索到的产品技术资料原文，可能多条拼接 */
  context: string;
  /** 客户技术问题原文，或客户场景与需求描述 */
  question: string;
  /** 运行模式：question（售前技术问答）或 solution（客户需求转技术方案） */
  mode: string;
};

/**
 * const input: PresalesAssistantAiInput = { context, question, mode };
 * capabilityClient.load('presales_assistant_ai').callStream<PresalesAssistantAiOutput>('textGenerate', input)
 * 每个 chunk 就是下面这个扁平对象，字段名与 PresalesAssistantAiOutput 一致，外面没有 data / choices / message 包装：
 *   {"content":"示例文本","response":"示例文本"}
 * 返回值可能是 AsyncIterable<chunk>，也可能是 { output: AsyncIterable<chunk> }，取流前先归一化。
 * 逐段累加：
 *   for await (const chunk of stream) { result += chunk.content ?? ''; }
 */
export type PresalesAssistantAiOutput = {
  content: string;
  response?: string;
};
// ---- end:presales_assistant_ai ----