import type { FeedbackType } from '@shared/api.interface';

export interface ScoringPrompt {
  systemPrompt: string;
  userContent: string;
}

const REVIEW_SYSTEM_PROMPT = `你是售前问答质量评审员。请对给定的「问题 + 参考资料 + 回答」按四个维度打分，每个维度为 0-100 的整数：
- faithfulness：回答是否完全基于参考资料、有来源标注、无编造
- relevance：回答是否切中问题本身
- completeness：是否覆盖了问题的关键点与型号/规格细节
- clarity：结构是否清晰、是否便于直接对客户沟通

评分纪律：
1. 四个维度必须分别判断，不要给同一个分数。
2. 除“完全基于资料、直接回答问题、覆盖全部关键点、结构清晰”之外，不得给满分。
3. 只回答“资料中未提及”而没有给出任何可用信息的，completeness 不得高于 40。
4. 参考资料与问题主题不相关时，relevance 不得高于 40。

只输出一行 JSON，不要解释、不要代码围栏、不要多余文字，格式固定为：
{"faithfulness":0,"relevance":0,"completeness":0,"clarity":0}`;

const DRAFT_SYSTEM_PROMPT = `你是资深售前技术支持工程师。请基于「参考资料」为给定问题撰写一份标准答案，要求：
1. 只使用参考资料中的事实与数值，不得编造，参考资料未涉及的内容明确写「资料中未提及」。
2. 用 [资料N] 的形式标注依据来源。
3. 结论先行，涉及规格时用列表或表格呈现，可直接用于对客户沟通。
4. 只输出答案正文，不要输出「标准答案：」之类的前缀或任何解释。`;

function formatChunks(chunkContents: string[]): string {
  if (chunkContents.length === 0) return '（无检索到的资料分块）';
  return chunkContents
    .map((content: string, index: number) => `[资料${index + 1}]\n${content}`)
    .join('\n\n');
}

export function buildReviewPrompt(params: {
  question: string;
  answer: string;
  isGrounded: boolean;
  feedback: FeedbackType | null;
  chunkContents: string[];
}): ScoringPrompt {
  const parts: string[] = [`问题：${params.question}`];
  parts.push(`参考资料：\n${formatChunks(params.chunkContents)}`);
  parts.push(`回答：${params.answer}`);
  parts.push(`系统判定该回答${params.isGrounded ? '带有' : '未带有'}来源依据标记。`);
  if (params.feedback === 'negative') {
    parts.push('注意：用户对该回答点了「没有帮助」，请从严评价。');
  }
  parts.push('请只输出四维打分的 JSON。');

  return { systemPrompt: REVIEW_SYSTEM_PROMPT, userContent: parts.join('\n\n') };
}

export function buildDraftPrompt(params: {
  question: string;
  answer: string;
  reason: string;
  chunkContents: string[];
}): ScoringPrompt {
  const parts: string[] = [`问题：${params.question}`];
  parts.push(`参考资料：\n${formatChunks(params.chunkContents)}`);
  parts.push(`原回答（质量偏低）：${params.answer}`);
  parts.push(`评分短板：${params.reason}`);
  parts.push('请给出改进后的标准答案正文。');

  return { systemPrompt: DRAFT_SYSTEM_PROMPT, userContent: parts.join('\n\n') };
}
