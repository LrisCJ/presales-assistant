import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { CapabilityService } from '@lark-apaas/fullstack-nestjs-core';

import {
  DOC_ANALYZE_MAX_FILES,
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  isDocCategory,
} from '@shared/api.interface';
import type {
  AnalyzeDocResult,
  DocCategory,
  DocSourceFile,
  FileType,
} from '@shared/api.interface';

import { collectStreamText } from '../rag/capability-stream';
import { DocumentParserService } from '../rag/document-parser.service';

const AI_INSTANCE_ID = 'presales_answer_generator';
const MAX_SOURCE_CHARS = 24000;
const AI_TIMEOUT_MS = 90000;
const MAX_NAME_CHARS = 120;
const MAX_MODEL_CHARS = 120;
const MAX_SUMMARY_CHARS = 200;
const MAX_HIGHLIGHT_CHARS = 120;
const MAX_HIGHLIGHTS = 12;
const MAX_SPECS_CHARS = 8000;
const MAX_SCENARIOS_CHARS = 4000;
const MAX_FAQ_CHARS = 4000;
const MAX_TAG_CHARS = 40;
const MAX_TAGS = 12;

const EXTENSION_TO_FILE_TYPE: Record<string, FileType> = {
  pdf: 'pdf',
  doc: 'docx',
  docx: 'docx',
  xls: 'xlsx',
  xlsx: 'xlsx',
  ppt: 'pptx',
  pptx: 'pptx',
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  csv: 'csv',
};

const CATEGORY_HINT = DOC_CATEGORIES.map(
  (category) => `${category}（${DOC_CATEGORY_LABELS[category]}）`,
).join('、');

const SYSTEM_PROMPT = [
  '你是售前技术资料的结构化助手。用户会给你一份或多份产品资料的正文（markdown 或纯文本）。',
  '只依据资料内容，按下面的字段抽取信息，输出一个 JSON 对象，不要输出解释，不要加代码块标记。',
  '字段要求：',
  `- name：产品名称，不超过 ${MAX_NAME_CHARS} 字；资料没写明产品名时用文件名推断`,
  '- model：产品型号或料号，没有就给空字符串',
  `- category：只能是 ${CATEGORY_HINT} 之一，判断不了用 other`,
  `- summary：一句话简介，不超过 ${MAX_SUMMARY_CHARS} 字，说清是什么产品、面向什么场景`,
  `- highlights：核心能力要点数组，3-8 条，每条一句话、不超过 ${MAX_HIGHLIGHT_CHARS} 字`,
  '- specs：技术参数，每行一条「参数名：值」，优先抽算力、接口、功耗、尺寸、工作温度等硬指标',
  '- scenarios：应用场景，一段话描述',
  '- faq：常见问题，每行一条「问题——答案」，资料里没有就给空字符串',
  `- tags：3-8 个检索标签，每个不超过 ${MAX_TAG_CHARS} 字`,
  '资料里没有的信息用空字符串或空数组，禁止编造参数数值。',
  '输出示例：{"name":"","model":"","category":"other","summary":"","highlights":[],"specs":"","scenarios":"","faq":"","tags":[]}',
].join('\n');

const readText = (value: unknown, maxChars: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxChars) : '';

const readList = (
  value: unknown,
  maxChars: number,
  maxItems: number,
): string[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.trim().slice(0, maxChars);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length >= maxItems) break;
  }
  return result;
};

const readCategory = (value: unknown): DocCategory =>
  typeof value === 'string' && isDocCategory(value) ? value : 'other';

const stripExtension = (fileName: string): string =>
  fileName.replace(/\.[^.]+$/, '').trim();

const parseJsonObject = (raw: string): Record<string, unknown> | null => {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  try {
    const value: unknown = JSON.parse(cleaned.slice(start, end + 1));
    if (typeof value !== 'object' || value === null) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
};

const withTimeout = <T>(
  task: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}超时（${timeoutMs}ms）`));
    }, timeoutMs);

    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

@Injectable()
export class DocAnalyzerService {
  private readonly logger = new Logger(DocAnalyzerService.name);

  constructor(
    @Inject(CapabilityService)
    private readonly capabilityService: CapabilityService,
    private readonly documentParser: DocumentParserService,
  ) {}

  async analyze(files: DocSourceFile[]): Promise<AnalyzeDocResult> {
    if (files.length === 0) {
      throw new BadRequestException('请先上传至少一份产品资料');
    }
    if (files.length > DOC_ANALYZE_MAX_FILES) {
      throw new BadRequestException(
        `一次最多分析 ${DOC_ANALYZE_MAX_FILES} 份资料`,
      );
    }

    const sections: string[] = [];
    let sourceChars = 0;
    let truncated = false;

    for (const file of files) {
      const text = await this.parseFile(file);
      if (!text) continue;

      const remain = MAX_SOURCE_CHARS - sourceChars;
      if (remain <= 0) {
        truncated = true;
        break;
      }

      const slice = text.length > remain ? text.slice(0, remain) : text;
      if (slice.length < text.length) truncated = true;
      sections.push(`【资料：${file.fileName}】\n${slice}`);
      sourceChars += slice.length;
    }

    if (sourceChars === 0) {
      throw new BadRequestException(
        '资料里没有可提取的文字，请换一份非扫描件，或先转成 PDF/Word 再上传',
      );
    }

    const raw = await this.generate(sections.join('\n\n'));
    const parsed = parseJsonObject(raw);
    if (!parsed) {
      this.logger.warn(
        `analyze json parse failed, head=${raw.slice(0, 200)}`,
      );
      throw new BadGatewayException('资料分析结果格式异常，请重试');
    }

    const fallbackName = stripExtension(files[0]?.fileName ?? '').slice(
      0,
      MAX_NAME_CHARS,
    );

    return {
      name: readText(parsed.name, MAX_NAME_CHARS) || fallbackName,
      model: readText(parsed.model, MAX_MODEL_CHARS),
      category: readCategory(parsed.category),
      summary: readText(parsed.summary, MAX_SUMMARY_CHARS),
      highlights: readList(parsed.highlights, MAX_HIGHLIGHT_CHARS, MAX_HIGHLIGHTS),
      specs: readText(parsed.specs, MAX_SPECS_CHARS),
      scenarios: readText(parsed.scenarios, MAX_SCENARIOS_CHARS),
      faq: readText(parsed.faq, MAX_FAQ_CHARS),
      tags: readList(parsed.tags, MAX_TAG_CHARS, MAX_TAGS),
      sourceChars,
      truncated,
      sourceFiles: files.map((file) => file.fileName),
    };
  }

  private async parseFile(file: DocSourceFile): Promise<string> {
    try {
      return await this.documentParser.parse({
        filePath: file.filePath,
        bucketId: file.bucketId,
        downloadUrl: file.downloadUrl ?? null,
        fileType: this.detectFileType(file.fileName),
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`parse failed file=${file.fileName}: ${reason}`);
      throw new BadRequestException(
        `无法解析《${file.fileName}》，请确认文件格式，或换一份资料`,
      );
    }
  }

  private async generate(source: string): Promise<string> {
    const task = (async (): Promise<string> => {
      try {
        const stream = await this.capabilityService
          .load(AI_INSTANCE_ID)
          .callStream('textGenerate', {
            system_prompt: SYSTEM_PROMPT,
            user_content: source,
          });
        return await collectStreamText(
          stream,
          (chunk: Record<string, unknown>) =>
            typeof chunk.content === 'string' ? chunk.content : '',
          MAX_SOURCE_CHARS * 2,
        );
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.warn(`analyze generation failed: ${reason}`);
        throw new BadGatewayException('资料分析服务暂时不可用，请稍后重试');
      }
    })();

    return withTimeout(task, AI_TIMEOUT_MS, '资料分析');
  }

  private detectFileType(fileName: string): FileType {
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    return EXTENSION_TO_FILE_TYPE[extension] ?? 'unknown';
  }
}
