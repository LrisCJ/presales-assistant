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

// ---- plugin:presales_doc_parser ----
// ============================================================
// 插件 presales_doc_parser (售前材料文档解析) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type PresalesDocParserInput = {
  /** 待解析文档的临时访问链接，数组内有且仅有一个文件 URL */
  fileUrl: string[];
};

/**
 * const input: PresalesDocParserInput = { fileUrl };
 * capabilityClient.load('presales_doc_parser').call<PresalesDocParserOutput>('parseDocToMarkdown', input)
 * 直接返回此类型，无 .data 包装，直接解构使用：
 * const { content } = result;
 * 返回值形如：
 *   {"content":"示例文本"}
 */
export type PresalesDocParserOutput = {
  content: string;
};
// ---- end:presales_doc_parser ----

// ---- plugin:presales_answer_generator ----
// ============================================================
// 插件 presales_answer_generator (售前问答生成) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type PresalesAnswerGeneratorInput = {
  /** 用户问题与检索到的参考资料内容 */
  user_content: string;
  /** 系统提示词，设定助手角色与严格基于资料回答的规则 */
  system_prompt: string;
};

/**
 * const input: PresalesAnswerGeneratorInput = { user_content, system_prompt };
 * capabilityClient.load('presales_answer_generator').callStream<PresalesAnswerGeneratorOutput>('textGenerate', input)
 * 每个 chunk 就是下面这个扁平对象，字段名与 PresalesAnswerGeneratorOutput 一致，外面没有 data / choices / message 包装：
 *   {"response":"示例文本","content":"示例文本"}
 * 返回值可能是 AsyncIterable<chunk>，也可能是 { output: AsyncIterable<chunk> }，取流前先归一化。
 * 逐段累加：
 *   for await (const chunk of stream) { result += chunk.response ?? ''; }
 */
export type PresalesAnswerGeneratorOutput = {
  response?: string;
  content: string;
};
// ---- end:presales_answer_generator ----

// ---- plugin:presales_web_reader ----
// ============================================================
// 插件 presales_web_reader (售前网页资料读取) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type PresalesWebReaderInput = {
  /** 待读取的网页链接 */
  web_url: string;
};

/**
 * const input: PresalesWebReaderInput = { web_url };
 * capabilityClient.load('presales_web_reader').callStream<PresalesWebReaderOutput>('crawlWebPage', input)
 * 每个 chunk 就是下面这个扁平对象，字段名与 PresalesWebReaderOutput 一致，外面没有 data / choices / message 包装：
 *   {"content":"示例文本"}
 * 返回值可能是 AsyncIterable<chunk>，也可能是 { output: AsyncIterable<chunk> }，取流前先归一化。
 * 逐段累加：
 *   for await (const chunk of stream) { result += chunk.content ?? ''; }
 */
export type PresalesWebReaderOutput = {
  content: string;
};
// ---- end:presales_web_reader ----