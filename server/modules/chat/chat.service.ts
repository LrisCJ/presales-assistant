import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, CapabilityService, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, type SQL } from 'drizzle-orm';

import type {
  AiContextDoc,
  AiContextDocLink,
  AiContextResponse,
  ChatChannel,
  ChatImageInput,
  ContextResolution,
  JetpackFlashSupport,
  ChatProductInfo,
  ChatResponse,
  ConfidenceLevel,
  EvidenceItem,
  FeedbackResult,
  FeedbackType,
  GuardrailReason,
  QaHistoryListResult,
  ProductDocKind,
  SearchSkippedReason,
  SelectionGuideReference,
  SkuProduct,
  SourceConflict,
  SourceReference,
  VerificationInfo,
  WebPageReference,
  WebSearchInfo,
} from '@shared/api.interface';
import {
  CONFIDENCE_LEVEL_LABELS,
  PRODUCT_DOC_KIND_LABELS,
  SEARCH_SKIPPED_REASON_LABELS,
  VERIFICATION_QUESTION_TYPE_LABELS,
} from '@shared/api.interface';
import { qaHistory } from '@server/database/schema';
import { FaqMatcherService } from '../faq/faq-matcher.service';
import { FaqDraftService } from '../faq/faq-draft.service';
import { PageIndexService, type IndexedPage } from '../pages/page-index.service';
import { SelectionGuideService } from '../selection/selection-guide.service';
import {
  COMPATIBILITY_UNVERIFIED_ANSWER,
  FALLBACK_ANSWER,
  LLM_ERROR_ANSWER,
  RETRIEVAL_ERROR_ANSWER,
  UNVERIFIED_ANSWER,
  isAnswerGrounded,
} from '../rag/answer-constants';
import { StageTraceCollector } from '../rag/answer-pipeline';
import {
  answerIndicatesNoEvidence,
  applyAnswerSections,
  buildVerification,
  toQuestionType,
} from '../rag/answer-verification';
import { CitationService, type CitationSource } from '../rag/citation.service';
import { collectStreamText } from '../rag/capability-stream';
import { ConflictDetectorService } from '../rag/conflict-detector';
import { extractUrls } from '../rag/link-extractor';
import { buildAnswerPrompt } from '../rag/prompts';
import { RetrievalService, type RetrievalResult } from '../rag/retrieval.service';
import { buildQueryTerms, extractIdentifiers } from '../rag/text-segmenter';
import { ModelRelationsService, type InheritanceHint } from '../models/model-relations.service';
import { ContextResolverService } from './context-resolver.service';
import { PolicyRouterService } from './policy-router';
import { JetpackFlashService, detectAskedVersion } from '../jetpack/jetpack-flash.service';
import { buildJetpackFlashAnswer } from '../jetpack/jetpack-flash-answer';
import { PresalesDocService } from '../presales/presales-doc.service';
import { ProductDocService } from '../sku/product-doc.service';
import { pickModelLinks } from '../sku/model-links';
import { SkuService } from '../sku/sku.service';
import type { WebPageContent } from '../rag/web-page.service';
import { type SearchIntent, SearchIntentService } from '../web-search/search-intent';
import {
  WebSearchService,
  type WebSearchOutcome,
  type WebSearchResultItem,
} from '../web-search/web-search.service';
import {
  type QaHistoryRow,
  toQaHistoryItem,
  toScoreBreakdown,
  toTextArray,
} from '../scoring/qa-history.mapper';
import { ScoringService } from '../scoring/scoring.service';

const ANSWER_INSTANCE_ID = 'presales_answer_generator';
/** 产品文档注入优先级：数据手册与 3D 模型不得被条数上限裁掉 */
const DOC_KIND_PRIORITY: Record<ProductDocKind, number> = {
  datasheet: 0,
  model: 1,
  manual: 2,
  wiki: 3,
  other: 4,
};
/** 单次生成限时：插件偶发超时实测可达 90s+，超时后快速失败并重试 */
const ANSWER_ATTEMPT_TIMEOUT_MS = 30000;
const ANSWER_MAX_ATTEMPTS = 2;

function withTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}超时（${timeoutMs}ms）`));
    }, timeoutMs);

    task.then(
      (value: T) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
const RELEVANCE_THRESHOLD = 0.01;
const TOP_K = 6;
const MAX_SOURCES = 6;
/** 单条来源喂给模型的上限，超出时围绕命中位置截取窗口 */
const MAX_SOURCE_CHARS = 12000;
/** 全部知识库来源的 prompt 总预算 */
const MAX_SOURCE_PROMPT_CHARS = 40000;
const MAX_WEB_PAGES = 3;
const MAX_WEB_CHARS = 15000;
const MAX_WEB_PROMPT_CHARS = 20000;
const WEB_PAGE_KB_MIN_SCORE = 0.6;
/** 知识库最高相关度低于该值时视为不足以回答，触发联网搜索 */
const KB_INSUFFICIENT_SCORE = 0.5;
/** 知识库无命中、仅靠联网搜索资料回答时的相关度 */
const SEARCH_ONLY_RELEVANCE = 0.5;

/** 售前深度上下文（知识卡片 / 商详页规格等）在证据链里的统一标签 */
const PRESALES_EVIDENCE_LABEL = '售前知识卡片 / 商详页规格';
/** 规格/参数/表格类问题：命中这些词时要求答案逐字摘录原文数值与单位 */
const PRODUCT_DOC_INTENT_PATTERN =
  /数据手册|规格书|手册|说明书|文档|资料|datasheet|data\s*sheet|user\s*manual|pdf|wiki|3d|三维|step|stp|stl|模型文件|图纸|结构图|尺寸图/i;

const VERBATIM_PATTERN =
  /参数|规格|几个|多少|接口|网口|槽位|供电|尺寸|重量|功耗|算力|TOPS|显存|内存|带宽|分辨率|帧率/i;

/** 硬件指标词表：判断型号的直接资料里是否真的写到问题关注的硬件项 */
const HARDWARE_INDICATORS = [
  '网口',
  '以太网',
  'rj45',
  'gbe',
  'ethernet',
  'usb',
  'hdmi',
  'can',
  'poe',
  'csi',
  'mipi',
  'm.2',
  'gpio',
  'uart',
  '串口',
  '天线',
  'wifi',
  'ssd',
  'tops',
  '算力',
  '内存',
  '分辨率',
  '帧率',
];

/** 数量型规格写法：命中才算知识库真有该型号的硬件指标（排除只在链接/工单描述里出现型号） */
const SPEC_QUANTITY_PATTERNS = [
  /(?:网口|以太网|rj45|gbe|ethernet|usb|hdmi|can|poe|csi|mipi|gpio|uart|串口|天线|m\.2)[^\n。；]{0,12}?[：:]\s*\d+/i,
  /\d+\s*[×xX]\s*[^\n。；]{0,24}(?:rj45|以太网|gbe|ethernet|usb|hdmi|can|poe|csi|mipi|gpio|uart|串口|天线)/i,
  /\d+\s*[个路]\s*(?:网口|以太网|usb|hdmi|can|poe|csi|mipi|gpio|uart|串口|天线)/i,
];

function buildUnreadableAnswer(urls: string[]): string {
  return `无法读取你提供的链接内容：${urls.join('、')}。我不会基于无法访问的页面编造信息。请确认该链接是否可以公开访问，也可以把该页面的关键内容（如规格表、Part List）粘贴给我，或把相关资料上传到「材料管理」后再提问。`;
}

/** 多链接时按顺序分配 prompt 预算，优先保证前几个链接的完整内容 */
function allocateWebText(pages: IndexedPage[]): string[] {
  let remaining = MAX_WEB_PROMPT_CHARS;
  return pages.map((item: IndexedPage) => {
    const budget = Math.min(MAX_WEB_CHARS, Math.max(remaining, 0));
    const text = item.page.text.slice(0, budget);
    remaining -= text.length;
    return text;
  });
}

interface SearchDecision {
  intent: SearchIntent;
  outcome: WebSearchOutcome | null;
  skippedReason: SearchSkippedReason | null;
}

interface SaveHistoryParams {
  question: string;
  answer: string;
  channel: ChatChannel;
  sessionId: string;
  userId: string;
  sources: RetrievalResult[];
  webPages: WebPageContent[];
  searchResults: WebSearchResultItem[];
  relevanceScore: number;
  isGrounded: boolean;
  faqQuestion?: string;
  /** 落库的回答验证信息（置信度 / 护栏原因 / 问题类型） */
  verification?: VerificationInfo;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly retrievalService: RetrievalService,
    private readonly pageIndexService: PageIndexService,
    private readonly faqMatcherService: FaqMatcherService,
    private readonly scoringService: ScoringService,
    private readonly webSearchService: WebSearchService,
    private readonly searchIntentService: SearchIntentService,
    private readonly faqDraftService: FaqDraftService,
    private readonly citationService: CitationService,
    private readonly conflictDetector: ConflictDetectorService,
    private readonly modelRelationsService: ModelRelationsService,
    private readonly skuService: SkuService,
    private readonly productDocService: ProductDocService,
    private readonly selectionGuideService: SelectionGuideService,
    private readonly policyRouterService: PolicyRouterService,
    private readonly contextResolver: ContextResolverService,
    private readonly jetpackFlashService: JetpackFlashService,
    private readonly presalesDocService: PresalesDocService,
  ) {}

  async answer(
    question: string,
    userId: string,
    sessionId?: string,
    channel: ChatChannel = 'web',
    historyText?: string,
    image?: ChatImageInput,
  ): Promise<ChatResponse> {
    const sid = (sessionId?.trim() || randomUUID()).slice(0, 128);
    // 追问消解：独立问题不读上文也不调模型，只有依赖上文的追问才改写为可独立检索的问题
    const contextResolution: ContextResolution = await this.contextResolver.resolve(
      question,
      sid,
      userId,
    );
    const response = await this.answerIndependent(
      contextResolution.standaloneQuestion,
      question,
      userId,
      sid,
      channel,
      historyText,
      image,
    );
    return { ...response, contextResolution };
  }

  /** 用消解后的独立问题走完整问答流程；originalQuestion 为用户原话，用于历史记录 */
  private async answerIndependent(
    question: string,
    originalQuestion: string,
    userId: string,
    sid: string,
    channel: ChatChannel,
    historyText?: string,
    image?: ChatImageInput,
  ): Promise<Omit<ChatResponse, 'contextResolution'>> {
    const trace = new StageTraceCollector();
    // 图片识别结果由前端图片理解能力生成：参与型号识别与售前上下文检索，并作为作答依据注入
    const imageInsight: string = image?.description?.trim() ?? '';
    const searchQuestion: string = imageInsight
      ? `${question} ${imageInsight}`.slice(0, 1500)
      : question;
    // 规格/参数类问题要求逐字摘录原文数值与单位
    const verbatim = VERBATIM_PATTERN.test(question);

    // SKU 识别：问题里出现产品 SKU 时先映射到产品，后续回答用「产品名 + SKU」表述
    let matchedSkuProducts: SkuProduct[] = [];
    try {
      matchedSkuProducts = await this.skuService.resolveProducts(searchQuestion);
      if (matchedSkuProducts.length === 0) {
        matchedSkuProducts = await this.skuService.resolveByModelName(searchQuestion);
      }
    } catch (error) {
      this.logger.warn(
        `sku resolve failed: reason=${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const primarySkuProduct: SkuProduct | null = matchedSkuProducts[0] ?? null;
    let productInfo: ChatProductInfo | null = primarySkuProduct
      ? {
          sku: primarySkuProduct.sku,
          productName: primarySkuProduct.productName,
          productUrl: primarySkuProduct.productUrl,
          wikiUrl: primarySkuProduct.wikiUrl,
          productStage: primarySkuProduct.productStage,
          productCategory: primarySkuProduct.productCategory,
          documents: [],
          documentsFetched: false,
          flashes: [],
        }
      : null;

    if (primarySkuProduct && productInfo) {
      try {
        const flashes = await this.skuService.findFlashes(primarySkuProduct.sku);
        productInfo = { ...productInfo, flashes };
      } catch (error) {
        this.logger.warn(
          `sku flash load failed: sku=${primarySkuProduct.sku} reason=${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    if (primarySkuProduct && productInfo && PRODUCT_DOC_INTENT_PATTERN.test(question)) {
      productInfo = await this.withProductDocuments(primarySkuProduct, productInfo);
    }

    // 阶段 1：分类（适配验证类禁止联网推断）
    const classified = trace.runSync(
      'classify',
      () => {
        const intent = this.searchIntentService.classify(question);
        return { intent, questionType: toQuestionType(intent) };
      },
      (value) => `判定为${VERIFICATION_QUESTION_TYPE_LABELS[value.questionType]}`,
    );
    const { intent, questionType } = classified;

    // FAQ 优先：命中已审核 FAQ 直接返回标准答案，不再抓网页与检索
    const faqMatch = await this.faqMatcherService.match(question);
    if (faqMatch) {
      trace.skip('retrieve', `命中已审核 FAQ：${faqMatch.question}`);
      trace.skip('web-search', 'FAQ 命中，无需联网搜索');
      trace.record('assemble', 'success', 0, '直接返回 FAQ 标准答案');
      const faqVerification: VerificationInfo = {
        questionType,
        confidence: 'high',
        evidence: [{ kind: 'faq', label: faqMatch.question, ref: null }],
        guardrail: 'none',
        verbatim,
        conflicts: [],
      };

      const faqAnswer = this.citationService.expandSourceMarkers(faqMatch.answer, {
        materialTitles: [],
        pageTitles: [],
        searchTitles: [],
      });

      const historyId = await this.saveHistory({
        question: originalQuestion,
        answer: faqAnswer,
        channel,
        sessionId: sid,
        userId,
        sources: [],
        webPages: [],
        searchResults: [],
        relevanceScore: 1,
        isGrounded: true,
        faqQuestion: faqMatch.question,
        verification: faqVerification,
      });

      return {
        historyId,
        answer: faqAnswer,
        sources: [],
        webPages: [],
        selectionGuides: [],
        webSearch: null,
        isGrounded: true,
        relevanceScore: 1,
        sessionId: sid,
        answerSource: 'faq',
        faqMatch: {
          faqId: faqMatch.faqId,
          question: faqMatch.question,
          score: faqMatch.score,
        },
        verification: faqVerification,
        trace: trace.toJSON(),
        product: productInfo,
        jetpackFlash: null,
        docLinks: [],
        presalesDocs: [],
      };
    }

    // 策略分流：售后 / 认证文件 / 非支持产品线直接引导，不进入知识库检索
    const certificationContext = this.policyRouterService.certificationContext(question);
    const policy = this.policyRouterService.detect(question);
    if (policy) {
      trace.skip('retrieve', `策略分流：${policy.summary}`);
      trace.skip('web-search', `策略分流：${policy.summary}`);
      trace.record('assemble', 'success', 0, policy.summary);
      const policyVerification: VerificationInfo = {
        questionType,
        confidence: 'none',
        evidence: [],
        guardrail: 'policy-redirect',
        verbatim,
        conflicts: [],
      };
      const historyId = await this.saveHistory({
        question: originalQuestion,
        answer: policy.answer,
        channel,
        sessionId: sid,
        userId,
        sources: [],
        webPages: [],
        searchResults: [],
        relevanceScore: 0,
        isGrounded: false,
        verification: policyVerification,
      });

      return {
        historyId,
        answer: policy.answer,
        sources: [],
        webPages: [],
        selectionGuides: [],
        webSearch: null,
        isGrounded: false,
        relevanceScore: 0,
        sessionId: sid,
        answerSource: 'policy',
        faqMatch: null,
        verification: policyVerification,
        trace: trace.toJSON(),
        product: productInfo,
        jetpackFlash: null,
        docLinks: [],
        presalesDocs: [],
      };
    }

    // JetPack 刷写版本核对：先定产品，再读该产品 wiki 的 Flash JetPack 章节比对版本表，不靠模型推断
    const askedJetpackVersion: string | null = primarySkuProduct
      ? detectAskedVersion(question)
      : null;
    if (askedJetpackVersion && primarySkuProduct) {
      const flashSupport: JetpackFlashSupport | null = await this.jetpackFlashService.check(
        primarySkuProduct,
        askedJetpackVersion,
      );
      if (flashSupport) {
        const flashAnswer: string = buildJetpackFlashAnswer(flashSupport, primarySkuProduct);
        trace.skip('retrieve', '直接核对产品 wiki 的 Flash JetPack 章节');
        trace.skip('web-search', 'wiki 刷写章节已给出结论，无需联网搜索');
        trace.record(
          'assemble',
          'success',
          0,
          `wiki 版本表：${flashSupport.availableVersions.join(' / ') || '未列出'}`,
        );

        const flashVerification: VerificationInfo = {
          questionType,
          confidence: flashSupport.supported ? 'high' : 'medium',
          evidence: [
            {
              kind: 'web',
              label: `${flashSupport.wikiTitle} · ${flashSupport.sectionTitle}`,
              ref: flashSupport.wikiUrl,
            },
          ],
          guardrail: 'none',
          verbatim: true,
          conflicts: [],
        };

        const historyId = await this.saveHistory({
          question: originalQuestion,
          answer: flashAnswer,
          channel,
          sessionId: sid,
          userId,
          sources: [],
          webPages: [],
          searchResults: [],
          relevanceScore: 1,
          isGrounded: true,
          verification: flashVerification,
        });

        return {
          historyId,
          answer: flashAnswer,
          sources: [],
          webPages: [],
          selectionGuides: [],
          webSearch: null,
          isGrounded: true,
          relevanceScore: 1,
          sessionId: sid,
          answerSource: 'wiki_flash',
          faqMatch: null,
          verification: flashVerification,
          trace: trace.toJSON(),
          product: productInfo,
          jetpackFlash: flashSupport,
          docLinks: [],
          presalesDocs: [],
        };
      }
    }

    // 售前深度上下文：资料库 / 参数矩阵 / 商详页 / 开源资料一次性装配，失败只 warn 不阻断问答
    const presales: AiContextResponse | null =
      await this.loadPresalesContext(searchQuestion);
    const historyPrefix: string =
      typeof historyText === 'string' && historyText.trim().length > 0
        ? `【前文对话（本会话历史，回答可参考其语境）】\n${historyText}\n\n`
        : '';
    const presalesDocLinks: AiContextDocLink[] = presales?.docLinks ?? [];
    const presalesDocs: AiContextDoc[] = presales?.docs ?? [];

    const urls = extractUrls(question).slice(0, MAX_WEB_PAGES);
    const selectionGuides: SelectionGuideReference[] = [];
    const webPages: IndexedPage[] = [];
    const unreadableUrls: string[] = [];
    const retrievalStartedAt = Date.now();
    let candidates: RetrievalResult[] = [];

    try {
      const selectionPromise: Promise<SelectionGuideReference[]> =
        this.selectionGuideService.search(question);
      for (const url of urls) {
        try {
          const indexed = await this.pageIndexService.getOrFetch(url);
          if (indexed) {
            webPages.push(indexed);
          } else {
            this.logger.warn(`page index disabled, skipped: ${url}`);
          }
        } catch (error) {
          this.logger.warn(
            `web page unreadable: ${url}`,
            error instanceof Error ? error.message : String(error),
          );
          unreadableUrls.push(url);
        }
      }

      const retrievalQuery: string = primarySkuProduct
        ? `${question} ${primarySkuProduct.productName}`
        : question;
      candidates = await this.retrievalService.retrieve(retrievalQuery, TOP_K);
      candidates = await this.applyModelInheritance(question, candidates);
      selectionGuides.push(...(await selectionPromise));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      trace.record('retrieve', 'failed', Date.now() - retrievalStartedAt, '检索阶段失败', message);
      trace.skip('web-search', '检索失败，未进入搜索阶段');
      trace.skip('assemble', '检索失败，未进入装配阶段');
      this.logger.error(
        `retrieval failed: question=${question.slice(0, 100)}`,
        error instanceof Error ? error.stack : String(error),
      );

      const retrievalErrorVerification: VerificationInfo = {
        questionType,
        confidence: 'none',
        evidence: [],
        guardrail: 'no-kb-data',
        verbatim,
        conflicts: [],
      };

      const historyId = await this.saveHistory({
        question: originalQuestion,
        answer: RETRIEVAL_ERROR_ANSWER,
        channel,
        sessionId: sid,
        userId,
        sources: [],
        webPages: [],
        searchResults: [],
        relevanceScore: 0,
        isGrounded: false,
        verification: retrievalErrorVerification,
      });

      return {
        historyId,
        answer: RETRIEVAL_ERROR_ANSWER,
        sources: [],
        webPages: [],
        selectionGuides,
        webSearch: null,
        isGrounded: false,
        relevanceScore: 0,
        sessionId: sid,
        answerSource: 'rag',
        faqMatch: null,
        verification: retrievalErrorVerification,
        trace: trace.toJSON(),
        product: productInfo,
        jetpackFlash: null,
        docLinks: presalesDocLinks,
        presalesDocs,
      };
    }

    const needStrongMatch = webPages.length > 0 || unreadableUrls.length > 0;
    const relevantRaw: RetrievalResult[] = this.prepareSources(
      candidates
        .filter((item: RetrievalResult) => item.rawRank >= RELEVANCE_THRESHOLD)
        .filter((item: RetrievalResult) =>
          needStrongMatch ? item.score >= WEB_PAGE_KB_MIN_SCORE : true,
        )
        .slice(0, MAX_SOURCES),
      question,
    );
    const relevant: RetrievalResult[] = this.scopeToModelTokens(
      question,
      relevantRaw,
    );
    const kbRelevance = relevant.reduce(
      (best: number, item: RetrievalResult) => Math.max(best, item.score),
      0,
    );
    trace.record(
      'retrieve',
      'success',
      Date.now() - retrievalStartedAt,
      `知识库 ${relevant.length} 条（最高相关度 ${kbRelevance.toFixed(2)}），网页 ${webPages.length} 篇，选型指南 ${selectionGuides.length} 篇`,
    );

    // 阶段 3：联网搜索（仅理论类且知识库证据不足时）
    const searchStartedAt = Date.now();
    let searchDecision: SearchDecision;
    if (questionType === 'compatibility') {
      searchDecision = { intent, outcome: null, skippedReason: 'adapter-question' };
      trace.skip('web-search', '适配验证类问题不联网推断');
    } else if (kbRelevance >= KB_INSUFFICIENT_SCORE) {
      searchDecision = { intent, outcome: null, skippedReason: null };
      trace.skip('web-search', '知识库相关度足够，无需联网');
    } else {
      searchDecision = await this.resolveSearch(question, relevant, intent);
      const duration = Date.now() - searchStartedAt;
      const outcome = searchDecision.outcome;
      const skippedReason = searchDecision.skippedReason;
      if (outcome) {
        trace.record(
          'web-search',
          'success',
          duration,
          `${outcome.provider} 返回 ${outcome.results.length} 条资料`,
        );
      } else if (skippedReason === 'failed') {
        trace.record(
          'web-search',
          'failed',
          duration,
          '联网搜索失败，已降级为仅知识库回答',
          '搜索服务异常',
        );
      } else {
        trace.skip(
          'web-search',
          skippedReason ? SEARCH_SKIPPED_REASON_LABELS[skippedReason] : '无可用搜索资料',
        );
      }
    }
    const searchResults: WebSearchResultItem[] = searchDecision.outcome?.results ?? [];
    const webSearchInfo = this.toWebSearchInfo(question, searchDecision);

    // 来源冲突：同一字段在不同材料里给出不同值时显式标注，置信度随之降级
    const conflicts: SourceConflict[] = this.conflictDetector.detect(
      relevant.map((item: RetrievalResult, index: number) => ({
        label: `[资料${index + 1}] ${item.materialTitle}`,
        content: item.content,
        materialId: item.materialId,
      })),
    );

    // 证据链：分类、置信度与证据清单都由服务端按实际依据判定，不采信模型自评
    const verificationBase = buildVerification({
      intent,
      chunks: relevant.map((item: RetrievalResult) => ({
        materialTitle: item.materialTitle,
        score: item.score,
      })),
      webPages: webPages.map((item: IndexedPage) => ({
        title: item.page.title,
        url: item.page.url,
      })),
      searchResults,
      unreadableUrls,
      searchSkippedReason: searchDecision.skippedReason,
      conflicts,
      verbatim,
    });

    if (
      webPages.length === 0 &&
      relevant.length === 0 &&
      searchResults.length === 0 &&
      selectionGuides.length === 0
    ) {
      if (productInfo && primarySkuProduct && !productInfo.documentsFetched) {
        productInfo = await this.withProductDocuments(primarySkuProduct, productInfo);
      }
      trace.skip('assemble', '无可用资料，返回护栏文案');
      const baseAnswer = questionType === 'compatibility'
        ? COMPATIBILITY_UNVERIFIED_ANSWER
        : unreadableUrls.length > 0
          ? buildUnreadableAnswer(unreadableUrls)
          : searchDecision.skippedReason
            ? UNVERIFIED_ANSWER
            : FALLBACK_ANSWER;
      const insightLead: string = imageInsight
        ? `【图片识别结果】\n${imageInsight.slice(0, 800)}\n\n`
        : '';
      const answer = productInfo
        ? `${insightLead}${this.buildProductHeader(productInfo)}${baseAnswer}`
        : `${insightLead}${baseAnswer}`;
      const historyId = await this.saveHistory({
        question: originalQuestion,
        answer,
        channel,
        sessionId: sid,
        userId,
        sources: [],
        webPages: [],
        searchResults: [],
        relevanceScore: 0,
        isGrounded: false,
        verification: this.withProductEvidence(verificationBase, productInfo),
      });
      return {
        historyId,
        answer,
        sources: [],
        webPages: [],
        selectionGuides,
        webSearch: webSearchInfo,
        isGrounded: false,
        relevanceScore: 0,
        sessionId: sid,
        answerSource: 'rag',
        faqMatch: null,
        verification: this.withProductEvidence(verificationBase, productInfo),
        trace: trace.toJSON(),
        product: productInfo,
        jetpackFlash: null,
        docLinks: presalesDocLinks,
        presalesDocs,
      };
    }

    const relevanceScore =
      kbRelevance === 0 && searchResults.length > 0 ? SEARCH_ONLY_RELEVANCE : kbRelevance;
    const webTexts = allocateWebText(webPages);
    const context = buildAnswerPrompt({
      question,
      chunks: relevant.map((item: RetrievalResult) => ({
        materialTitle: item.materialTitle,
        sectionTitle: item.sectionTitle,
        pageNumber: item.pageNumber,
        content: item.content,
        truncated: item.truncated === true,
        inheritedFrom: item.inheritedFromModel ?? null,
      })),
      webPages: webPages.map((item: IndexedPage, index: number) => ({
        url: item.page.url,
        title: item.page.title,
        text: webTexts[index] ?? '',
      })),
      selectionGuides: selectionGuides.map((item: SelectionGuideReference) => ({
        url: item.url,
        title: item.title,
        snippet: item.snippet,
      })),
      unreadableUrls,
      searchResults,
      conflicts,
      verbatim,
      modelTokens: extractIdentifiers(question),
      product: productInfo
        ? {
            sku: productInfo.sku,
            productName: productInfo.productName,
            productUrl: productInfo.productUrl,
            wikiUrl: productInfo.wikiUrl,
            documents: productInfo.documents,
            flashes: productInfo.flashes,
            productCategory: productInfo.productCategory,
          }
        : null,
    });

    const verificationWithProduct: VerificationInfo = this.withProductEvidence(
      verificationBase,
      productInfo,
    );

    // 售前深度上下文追加到用户消息末尾（不动 systemPrompt），并限制注入长度
    const presalesSuffix: string = presales && presales.context.trim()
      ? `\n\n【产品技术资料与官方来源】\n${presales.context.slice(0, 20000)}`
      : '';
    const imageSuffix: string = imageInsight
      ? `\n\n【客户提供图片的识别结果】\n${imageInsight.slice(0, 3000)}\n图片作答规则：客户指代的对象以图片识别结果为准；识别结果与文字问题冲突时先按图片说明再指出不一致；识别结果为「看不清 / 不确定」的内容不得编造型号或参数，直接请客户补充型号或清晰照片；图片里出现的型号同样是产品识别依据，回答照常给出依据与来源。`
      : '';
    const userContent: string = `${historyPrefix}${context.userContent}${presalesSuffix}${imageSuffix}`;

    let answer = '';
    let finalVerification = verificationWithProduct;
    let sourceLineNumbers = new Map<number, number>();
    try {
      const assembled = await trace.run(
        'assemble',
        async () => {
          const raw = await this.generateWithRetry(
            context.systemPrompt,
            userContent,
          );

          const adjustedBase: VerificationInfo = answerIndicatesNoEvidence(raw)
            ? {
                ...verificationBase,
                confidence: 'none',
                guardrail:
                  questionType === 'compatibility' ? 'compatibility-blocked' : 'no-kb-data',
              }
            : verificationBase;

          // 结论依赖型号继承时不给高置信度
          const inheritedOnly = relevant.some((item: RetrievalResult) =>
            Boolean(item.inheritedFor),
          );
          const adjusted: VerificationInfo =
            inheritedOnly && adjustedBase.confidence === 'high'
              ? { ...adjustedBase, confidence: 'medium' }
              : adjustedBase;
          // 售前依据也算证据：先校准再写正文，保证正文置信度与结构化字段一致
          const calibrated: VerificationInfo = this.calibrateByEvidence(
            adjusted,
            presales,
          );

          const sectioned = applyAnswerSections(raw, calibrated, {
            webPages: webPages.map((item: IndexedPage) => ({
              title: item.page.title,
              url: item.page.url,
            })),
            searchResults,
          });
          // 脚注补行号：能定位到来源行时改写为「（来源：X / Y / 第N行）」，否则保持原样
          const cited = this.citationService.applyLineNumbers(
            sectioned,
            relevant.map((item: RetrievalResult): CitationSource => ({
              materialTitle: item.materialTitle,
              sectionTitle: item.sectionTitle,
              content: item.content,
            })),
          );
          sourceLineNumbers = cited.lineNumbers;

          const expanded = this.citationService.expandSourceMarkers(cited.answer, {
            materialTitles: relevant.map((item: RetrievalResult) => item.materialTitle),
            pageTitles: webPages.map((item: IndexedPage) => item.page.title),
            searchTitles: searchResults.map((item: WebSearchResultItem) => item.title),
          });

          const inheritance = this.buildInheritanceNote(relevant);
          return {
            answer: inheritance ? `${expanded}\n\n${inheritance}` : expanded,
            verification: calibrated,
          };
        },
        (value) =>
          `生成 ${value.answer.length} 字符，总体置信度${CONFIDENCE_LEVEL_LABELS[value.verification.confidence]}`,
      );
      answer = this.ensureProductSignature(assembled.answer, productInfo);
      finalVerification = assembled.verification;

      // 认证状态类问题：知识库与商详页都没有依据时统一引导至产品线产品经理
      if (
        certificationContext.asked &&
        (finalVerification.confidence === 'none' ||
          finalVerification.guardrail === 'no-kb-data')
      ) {
        answer = this.policyRouterService.certificationFallback(
          certificationContext.topics,
        );
        finalVerification = { ...finalVerification, guardrail: 'policy-redirect' };
      }
    } catch (error) {
      this.logger.error(
        `answer generation failed: question=${question.slice(0, 100)}`,
        error instanceof Error ? error.stack : String(error),
      );

      const historyId = await this.saveHistory({
        question: originalQuestion,
        answer: LLM_ERROR_ANSWER,
        channel,
        sessionId: sid,
        userId,
        sources: relevant,
        webPages: webPages.map((item: IndexedPage) => item.page),
        searchResults,
        relevanceScore,
        isGrounded: false,
        verification: { ...verificationBase, confidence: 'none', guardrail: 'none' },
      });

      return {
        historyId,
        answer: LLM_ERROR_ANSWER,
        sources: this.toSources(relevant, sourceLineNumbers),
        webPages: this.toWebPages(webPages),
        selectionGuides,
        webSearch: webSearchInfo,
        isGrounded: false,
        relevanceScore,
        sessionId: sid,
        answerSource: 'rag',
        faqMatch: null,
        verification: { ...verificationBase, confidence: 'none', guardrail: 'none' },
        trace: trace.toJSON(),
        product: productInfo,
        jetpackFlash: null,
        docLinks: presalesDocLinks,
        presalesDocs,
      };
    }

    const isGrounded = this.checkGrounding(answer);
    const historyId = await this.saveHistory({
      question: originalQuestion,
      answer,
      channel,
      sessionId: sid,
      userId,
      sources: relevant,
      webPages: webPages.map((item: IndexedPage) => item.page),
      searchResults,
      relevanceScore,
      isGrounded,
      verification: finalVerification,
    });

    // 阶段 4 产出高置信度回答后沉淀 FAQ 草稿（仅待审核，不写入 FAQ 库）
    await this.faqDraftService.maybeCreateDraft({
      question,
      answer,
      verification: finalVerification,
      historyId,
      sessionId: sid,
      userId,
    });

    return {
      historyId,
      answer,
      sources: this.toSources(relevant, sourceLineNumbers),
      webPages: this.toWebPages(webPages),
      selectionGuides,
      webSearch: webSearchInfo,
      isGrounded,
      relevanceScore,
      sessionId: sid,
      answerSource: 'rag',
      faqMatch: null,
      verification: finalVerification,
      trace: trace.toJSON(),
      product: productInfo,
      jetpackFlash: null,
      docLinks: presalesDocLinks,
      presalesDocs,
    };
  }

  /**
   * 置信度与依据条数正相关：0 条依据最多低置信，1-2 条不给高置信。
   * 只降不升，避免覆盖服务端已验证的证据链。
   */
  private calibrateByEvidence(
    verification: VerificationInfo,
    presales: AiContextResponse | null,
  ): VerificationInfo {
    const hasPresales: boolean =
      presales !== null && presales.context.trim().length > 0;
    if (!hasPresales) return verification;

    const presalesEvidence: EvidenceItem = {
      kind: 'kb',
      label: PRESALES_EVIDENCE_LABEL,
      ref: null,
    };
    const alreadyCounted: boolean = verification.evidence.some(
      (item: EvidenceItem) => item.label === PRESALES_EVIDENCE_LABEL,
    );
    const evidence: EvidenceItem[] = alreadyCounted
      ? verification.evidence
      : [...verification.evidence, presalesEvidence];
    // 有售前依据时不再判定为「无已验证数据」，最低为 low
    const baseConfidence: ConfidenceLevel =
      verification.confidence === 'none' ? 'low' : verification.confidence;
    const guardrail: GuardrailReason =
      verification.guardrail === 'no-kb-data' ? 'none' : verification.guardrail;

    if (baseConfidence === 'high' && evidence.length < 3) {
      return { ...verification, evidence, confidence: 'medium', guardrail };
    }
    return { ...verification, evidence, confidence: baseConfidence, guardrail };
  }

  /** 售前深度上下文：无产品无资料时 buildAiContext 会抛错，此处降级为 null */
  private async loadPresalesContext(
    question: string,
  ): Promise<AiContextResponse | null> {
    try {
      return await this.presalesDocService.buildAiContext(question);
    } catch (error) {
      this.logger.warn(
        `presales context failed: reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private withProductEvidence(
    verification: VerificationInfo,
    product: ChatProductInfo | null,
  ): VerificationInfo {
    if (!product) return verification;

    const evidence = [...verification.evidence];
    const hasDocuments: boolean = product.documents.length > 0;
    if (hasDocuments) {
      evidence.push({
        kind: 'web',
        label: `产品商详页文档：${product.productName}`,
        ref: product.productUrl,
      });
    } else if (product.productUrl) {
      evidence.push({
        kind: 'web',
        label: `产品商详页：${product.productName}`,
        ref: product.productUrl,
      });
    }

    const confidence: ConfidenceLevel =
      hasDocuments && verification.confidence === 'none'
        ? 'medium'
        : verification.confidence;
    const guardrail: GuardrailReason =
      confidence !== 'none' && verification.guardrail === 'no-kb-data'
        ? 'none'
        : verification.guardrail;

    return { ...verification, evidence, confidence, guardrail };
  }

  private async withProductDocuments(
    product: SkuProduct,
    base: ChatProductInfo,
  ): Promise<ChatProductInfo> {
    try {
      const row = await this.skuService.findRowBySku(product.sku);
      if (!row) return base;
      const result = await this.productDocService.loadFor(row);
      return {
        ...base,
        wikiUrl: result.wikiUrl ?? base.wikiUrl,
        documents: result.documents,
        documentsFetched: result.fetched,
      };
    } catch (error) {
      this.logger.warn(
        `product documents load failed: sku=${product.sku} reason=${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return base;
    }
  }

  private buildProductHeader(product: ChatProductInfo): string {
    const lines: string[] = [`产品：${product.productName}（SKU ${product.sku}）`];
    if (product.productUrl) lines.push(`商详页：${product.productUrl}`);
    if (product.wikiUrl) lines.push(`Wiki：${product.wikiUrl}`);
    if (product.documents.length > 0) {
      const ordered: ChatProductInfo['documents'] = [...product.documents].sort(
        (a, b) => DOC_KIND_PRIORITY[a.kind] - DOC_KIND_PRIORITY[b.kind],
      );
      const inlineDocs: ChatProductInfo['documents'] = ordered.filter(
        (doc) => doc.kind !== 'model',
      );
      if (inlineDocs.length > 0) {
        lines.push('已找到的文档（均采集自该 SKU 的商详页与 Wiki，可直接作为该 SKU 的资料）：');
        for (const doc of inlineDocs.slice(0, 10)) {
          lines.push(`- ${PRODUCT_DOC_KIND_LABELS[doc.kind]}：${doc.title} - ${doc.url}`);
        }
      }
      const modelSelection = pickModelLinks(product.productName, product.documents);
      if (modelSelection.exact.length > 0) {
        lines.push('3D / STEP 模型直链（本型号可用，可直接给客户下载）：');
        for (const doc of modelSelection.exact.slice(0, 5)) {
          lines.push(`- ${doc.title} - ${doc.url}`);
        }
        if (product.productUrl) {
          lines.push(`- 模型所在商详页 - ${product.productUrl}`);
        }
      }
      if (modelSelection.family.length > 0) {
        lines.push('3D / STEP 模型直链（同系列共用模型，需告知客户以商详页 Documents 为准）：');
        for (const doc of modelSelection.family.slice(0, 5)) {
          lines.push(`- ${doc.title} - ${doc.url}`);
        }
        if (product.productUrl) {
          lines.push(`- 模型所在商详页 - ${product.productUrl}`);
        }
      }
      if (modelSelection.browse.length > 0) {
        lines.push(
          `3D / STEP 模型：另有 ${modelSelection.browse.length} 个为压缩包，位于该产品商详页 Documents 区${
            product.productUrl ? `（${product.productUrl}）` : ''
          }`,
        );
      }
    }
    if (product.flashes.length > 0) {
      const flash: ChatProductInfo['flashes'][number] = product.flashes[0];
      lines.push(
        `出厂烧录：JetPack ${flash.jetpackVersion ?? '未记录'}｜镜像 ${
          flash.flashImage ?? '未记录'
        }${flash.imageDate ? `（${flash.imageDate}）` : ''}`,
      );
    } else if (product.productCategory === 'accessory') {
      lines.push('出厂烧录：该 SKU 为配件 / 原厂套件，无 Seeed 出厂整机镜像');
    }
    return `${lines.join('\n')}\n\n`;
  }

  private ensureProductSignature(
    answer: string,
    product: ChatProductInfo | null,
  ): string {
    if (!product || answer.includes(product.sku)) return answer;
    return `产品：${product.productName}（SKU ${product.sku}）\n\n${answer}`;
  }

  async listHistory(
    userId: string,
    params: { page: number; pageSize: number; sessionId?: string },
  ): Promise<QaHistoryListResult> {
    const conditions: SQL[] = [eq(qaHistory.userId, userId)];
    const sessionId = params.sessionId?.trim();
    if (sessionId) conditions.push(eq(qaHistory.sessionId, sessionId));

    const where = and(...conditions);
    const offset = (params.page - 1) * params.pageSize;

    const rows = await this.db
      .select()
      .from(qaHistory)
      .where(where)
      .orderBy(desc(qaHistory.createdAt))
      .limit(params.pageSize)
      .offset(offset);

    const totalRows = await this.db.select({ total: count() }).from(qaHistory).where(where);

    return {
      items: rows.map((row: QaHistoryRow) => toQaHistoryItem(row)),
      total: Number(totalRows[0]?.total ?? 0),
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async saveFeedback(
    id: string,
    feedback: FeedbackType,
    correction: string | undefined,
    userId: string,
  ): Promise<FeedbackResult> {
    const correctionText = typeof correction === 'string' ? correction.trim() : '';

    const patch: Partial<typeof qaHistory.$inferInsert> = {
      feedback,
      updatedAt: new Date(),
      updatedBy: userId,
    };
    if (correctionText) patch.correction = correctionText;

    const updated = await this.db
      .update(qaHistory)
      .set(patch)
      .where(and(eq(qaHistory.id, id), eq(qaHistory.userId, userId)))
      .returning({ id: qaHistory.id });

    if (updated.length === 0) {
      throw new NotFoundException('问答记录不存在');
    }

    const rows = await this.db
      .select({
        question: qaHistory.question,
        sessionId: qaHistory.sessionId,
        sourceChunkIds: qaHistory.sourceChunkIds,
        score: qaHistory.score,
        scoreBreakdown: qaHistory.scoreBreakdown,
      })
      .from(qaHistory)
      .where(eq(qaHistory.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('问答记录不存在');
    }

    let score = Number(row.score);
    let scoreBreakdown = toScoreBreakdown(row.scoreBreakdown);

    // 点踩：重新评分（AI 复核，失败回退规则分）
    if (feedback === 'negative') {
      const rescored = await this.scoringService.rescoreAfterFeedback(id, feedback, userId);
      score = rescored.score;
      scoreBreakdown = rescored.breakdown;
    }

    // 用户给了正确说法：落库纠正文本，并沉淀待审 FAQ 草稿 + 标记疑似问题来源
    let draftId: string | null = null;
    let flaggedSources = 0;
    if (feedback === 'negative' && correctionText) {
      draftId = await this.faqDraftService.createFromCorrection({
        question: row.question,
        correction: correctionText,
        historyId: id,
        sessionId: row.sessionId,
        userId,
      });

      const chunkIds = toTextArray(row.sourceChunkIds);
      if (chunkIds.length > 0) {
        flaggedSources = await this.scoringService.flagSuspectSources(chunkIds, '用户纠正');
      }
    }

    return {
      success: true,
      score,
      scoreBreakdown,
      correctionApplied: correctionText.length > 0,
      draftId,
      flaggedSources,
    };
  }

  /**
   * 整章/整篇粒度会让单条来源变长：限制单条与总预算，超出时围绕首个命中位置截窗口，
   * 并在来源上标记「节选」，保证 prompt 有界且截断后仍包含答案所在的上下文。
   */
  /**
   * 精确型号在知识库里没有直接资料时，按已审核的同平台型号关系补充检索；
   * 命中块标记继承信息，供 prompt 提示、来源展示与置信度降档使用。
   */
  private async applyModelInheritance(
    question: string,
    candidates: RetrievalResult[],
  ): Promise<RetrievalResult[]> {
    const tokens = extractIdentifiers(question);
    if (tokens.length === 0) return candidates;

    const hardwareTerms = this.hardwareTerms(question);
    if (hardwareTerms.length === 0) return candidates;

    const merged = await this.boostExactModel(tokens, candidates);
    const hints = await this.lookupInheritance(tokens, question);
    if (hints.length === 0) return merged;
    this.logger.log(
      `model inheritance: tokens=${tokens.join('|')} hints=${hints.map((hint: InheritanceHint) => `${hint.token}->${hint.replacement}`).join(',')}`,
    );

    const known = new Set(merged.map((item: RetrievalResult) => item.chunkId));
    const inherited: RetrievalResult[] = [];

    for (const hint of hints) {
      const hasDirect = merged.some((item: RetrievalResult) =>
        this.hasLocalSpec(item.content, hint.token),
      );
      if (hasDirect) continue;

      // 已召回的候选里若有同平台型号的规格，就地补打继承标记
      for (let index = 0; index < merged.length; index += 1) {
        const item = merged[index];
        if (item.inheritedFor) continue;
        if (!this.mentionsModel(item.content, hint.replacementKey)) continue;
        merged[index] = {
          ...item,
          inheritedFor: hint.token,
          inheritedFromModel: hint.replacement,
          inheritedSourceUrl: hint.sourceUrl,
        };
      }

      const extra = await this.retrievalService.retrieve(hint.replacementKey, TOP_K);
      for (const item of extra) {
        if (known.has(item.chunkId)) continue;
        if (!this.mentionsModel(item.content, hint.replacementKey)) continue;
        known.add(item.chunkId);
        inherited.push({
          ...item,
          inheritedFor: hint.token,
          inheritedFromModel: hint.replacement,
          inheritedSourceUrl: hint.sourceUrl,
        });
      }
    }

    return [...inherited, ...merged];
  }

  /** 型号是否独立出现（J4011 不得命中 J4011B，但可命中 J4011(w/o...)） */
  private mentionsModel(content: string, token: string): boolean {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i');
    return pattern.test(content);
  }

  /**
   * 型号精确召回兜底：候选里没有该型号的数量型规格时，按型号再检索一次。
   * 避免直接资料存在但被检索排序漏掉，进而错误地走继承。
   */
  private async boostExactModel(
    tokens: string[],
    candidates: RetrievalResult[],
  ): Promise<RetrievalResult[]> {
    const pool: RetrievalResult[] = [...candidates];
    const boosted: RetrievalResult[] = [];
    const known = new Set(pool.map((item: RetrievalResult) => item.chunkId));

    for (const token of tokens) {
      const directIndex = pool.findIndex((item: RetrievalResult) =>
        this.hasLocalSpec(item.content, token),
      );
      if (directIndex >= 0) {
        // 已召回含直接规格的块，提到最前，避免被来源条数上限截掉
        const [hit] = pool.splice(directIndex, 1);
        boosted.push(hit);
        continue;
      }
      const extra = await this.retrievalService.retrieve(token, TOP_K);
      for (const item of extra) {
        if (known.has(item.chunkId)) continue;
        if (!this.hasLocalSpec(item.content, token)) continue;
        known.add(item.chunkId);
        boosted.push(item);
      }
    }

    return [...boosted, ...pool];
  }

  private async lookupInheritance(
    tokens: string[],
    question: string,
  ): Promise<InheritanceHint[]> {
    try {
      return await this.modelRelationsService.findInheritance(tokens, question);
    } catch (error) {
      this.logger.warn(
        `model inheritance lookup failed: reason=${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  /**
   * 直接证据：型号与数量型硬件规格在附近窗口内共现。
   * 只在链接列表、工单描述或章节标题里出现型号不算直接规格。
   */
  private hasLocalSpec(content: string, token: string): boolean {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(
      `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`,
      'gi',
    );
    let match = pattern.exec(content);
    while (match) {
      const start = Math.max(0, match.index - 240);
      const end = Math.min(content.length, match.index + match[0].length + 240);
      const window = content.slice(start, end);
      if (SPEC_QUANTITY_PATTERNS.some((item) => item.test(window))) return true;
      match = pattern.exec(content);
    }
    return false;
  }

  private hardwareTerms(question: string): string[] {
    const lowerQuestion = question.toLowerCase();
    return HARDWARE_INDICATORS.filter((term) => lowerQuestion.includes(term));
  }

  /** 答案末尾的型号继承披露（服务端生成，不依赖模型遵守） */
  private buildInheritanceNote(results: RetrievalResult[]): string {
    const lines: string[] = [];
    const seen = new Set<string>();
    for (const item of results) {
      if (!item.inheritedFor || !item.inheritedFromModel) continue;
      const key = `${item.inheritedFor}||${item.inheritedFromModel}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const url = item.inheritedSourceUrl ? `，详情页：${item.inheritedSourceUrl}` : '';
      lines.push(
        `- ${item.inheritedFor}：知识库无该型号的直接资料，以上硬件规格来自 ${item.inheritedFromModel} 规格（同系列同载板，同系列载板通用）${url}`,
      );
    }
    if (lines.length === 0) return '';
    return `型号继承说明\n${lines.join('\n')}`;
  }

  private prepareSources(
    results: RetrievalResult[],
    question: string,
  ): RetrievalResult[] {
    let remaining = MAX_SOURCE_PROMPT_CHARS;

    const prepared: RetrievalResult[] = [];
    for (const item of results) {
      const budget = Math.min(MAX_SOURCE_CHARS, Math.max(remaining, 0));
      if (budget <= 0) break;

      if (item.content.length <= budget) {
        remaining -= item.content.length;
        prepared.push(item);
        continue;
      }

      const content = this.cutAroundMatch(item.content, question, budget);
      remaining -= content.length;
      prepared.push({ ...item, content, truncated: true });
    }

    return prepared;
  }

  private cutAroundMatch(content: string, question: string, budget: number): string {
    const lower = content.toLowerCase();
    let anchor = -1;

    for (const term of buildQueryTerms(question)) {
      for (const variant of term.variants) {
        const index = lower.indexOf(variant.toLowerCase());
        if (index >= 0 && (anchor < 0 || index < anchor)) anchor = index;
      }
    }

    if (anchor < 0) return `${content.slice(0, budget)}\n……（后文已省略）`;

    const half = Math.floor(budget / 2);
    const start = Math.max(0, anchor - half);
    const end = Math.min(content.length, start + budget);
    const prefix = start > 0 ? '……（前文已省略）\n' : '';
    const suffix = end < content.length ? '\n……（后文已省略）' : '';
    return `${prefix}${content.slice(start, end)}${suffix}`;
  }

  private toSources(
    results: RetrievalResult[],
    lineNumbers: Map<number, number> = new Map<number, number>(),
  ): SourceReference[] {
    return results.map((item: RetrievalResult, index: number) => ({
      chunkId: item.chunkId,
      materialId: item.materialId,
      materialTitle: item.materialTitle,
      content: item.content,
      sectionTitle: item.sectionTitle,
      pageNumber: item.pageNumber,
      relevanceScore: item.score,
      granularity: item.granularity,
      truncated: item.truncated === true,
      lineNumber: lineNumbers.get(index) ?? null,
      inheritedFrom: item.inheritedFor ?? null,
    }));
  }

  private toWebPages(pages: IndexedPage[]): WebPageReference[] {
    return pages.map((item: IndexedPage) => ({
      url: item.page.url,
      title: item.page.title,
      charCount: item.page.charCount,
      fromCache: item.fromCache,
    }));
  }

  private checkGrounding(answer: string): boolean {
    return isAnswerGrounded(answer);
  }

  /** 生成回答：单次限时 30s，失败重试一次，避免插件偶发超时直接返回「服务不可用」 */
  private async generateWithRetry(
    systemPrompt: string,
    userContent: string,
  ): Promise<string> {
    let lastError: Error = new Error('回答生成失败');

    for (let attempt = 1; attempt <= ANSWER_MAX_ATTEMPTS; attempt += 1) {
      try {
        const stream = await this.capabilityService
          .load(ANSWER_INSTANCE_ID)
          .callStream('textGenerate', {
            system_prompt: systemPrompt,
            user_content: userContent,
          });
        const raw = await withTimeout(
          collectStreamText(stream, (chunk: Record<string, unknown>) => {
            const content = chunk.content;
            return typeof content === 'string' ? content : '';
          }),
          ANSWER_ATTEMPT_TIMEOUT_MS,
          '回答生成',
        );
        if (!raw) throw new Error('回答生成结果为空');
        return raw;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `answer generation attempt ${attempt}/${ANSWER_MAX_ATTEMPTS} failed: reason=${lastError.message}`,
        );
        if (attempt < ANSWER_MAX_ATTEMPTS) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 1000);
          });
        }
      }
    }

    throw lastError;
  }

  /**
   * 问题问整机、且不是适配类问题时，剔除载板章节，避免把载板接口当整机接口。
   * 适配类问题需要更多上下文（兼容性、BSP 等往往写在载板/FAQ 章节），不剔。
   * 剔除后为空时回退原结果。
   */
  private scopeToModelTokens(
    question: string,
    items: RetrievalResult[],
  ): RetrievalResult[] {
    if (items.length === 0) return items;
    const asksCarrierBoard = /载板|carrier\s*board/i.test(question);
    const isAdapterQuestion =
      /适配|兼容|能装|能否|可否|支持吗|可以用|可以装/.test(question);
    if (asksCarrierBoard || isAdapterQuestion) return items;

    const filtered = items.filter(
      (item: RetrievalResult) =>
        !/载板|carrier\s*board/i.test(
          `${item.materialTitle} ${item.sectionTitle ?? ''}`,
        ),
    );
    return filtered.length > 0 ? filtered : items;
  }

  private async resolveSearch(
    question: string,
    relevant: RetrievalResult[],
    intent: SearchIntent,
  ): Promise<SearchDecision> {
    if (intent === 'adapter') {
      return { intent, outcome: null, skippedReason: 'adapter-question' };
    }

    const bestScore = relevant.reduce(
      (best: number, item: RetrievalResult) => Math.max(best, item.score),
      0,
    );
    if (bestScore >= KB_INSUFFICIENT_SCORE) {
      return { intent, outcome: null, skippedReason: null };
    }

    if (!this.webSearchService.isEnabled()) {
      return { intent, outcome: null, skippedReason: 'disabled' };
    }
    if (!this.webSearchService.isConfigured()) {
      return { intent, outcome: null, skippedReason: 'no-key' };
    }

    try {
      const outcome = await this.webSearchService.search(question);
      if (!outcome) return { intent, outcome: null, skippedReason: 'no-result' };
      return { intent, outcome, skippedReason: null };
    } catch (error) {
      this.logger.warn(
        `web search failed: question=${question.slice(0, 100)}`,
        error instanceof Error ? error.message : String(error),
      );
      return { intent, outcome: null, skippedReason: 'failed' };
    }
  }

  private toWebSearchInfo(question: string, decision: SearchDecision): WebSearchInfo | null {
    if (!decision.outcome && !decision.skippedReason) return null;

    return {
      provider: decision.outcome?.provider ?? '',
      query: question,
      results: (decision.outcome?.results ?? []).map(
        (item: WebSearchResultItem, index: number) => ({
          index: index + 1,
          title: item.title,
          url: item.url,
          snippet: item.snippet,
        }),
      ),
      skippedReason: decision.skippedReason,
    };
  }

  private async saveHistory(params: SaveHistoryParams): Promise<string> {
    const sourceTitles: string[] = [
      ...params.sources.map((item: RetrievalResult) => item.materialTitle),
      ...params.webPages.map((page: WebPageContent) => `网页：${page.title}`),
      ...params.searchResults.map((item: WebSearchResultItem) => `搜索：${item.title}`),
    ];
    if (params.faqQuestion) {
      sourceTitles.unshift(`FAQ：${params.faqQuestion}`);
    }

    const scored = this.scoringService.scoreOnWrite({
      question: params.question,
      answer: params.answer,
      isGrounded: params.isGrounded,
      relevanceScore: params.relevanceScore,
      feedback: null,
    });

    const inserted = await this.db
      .insert(qaHistory)
      .values({
        question: params.question,
        answer: params.answer,
        sourceChannel: params.channel,
        sourceChunkIds: params.sources.map((item: RetrievalResult) => item.chunkId),
        sourceTitles,
        relevanceScore: params.relevanceScore,
        isGrounded: params.isGrounded,
        sessionId: params.sessionId,
        userId: params.userId,
        score: scored.score,
        scoreBreakdown: scored.breakdown,
        scoreUpdatedAt: new Date(),
        answerConfidence: params.verification?.confidence ?? null,
        guardrail: params.verification?.guardrail ?? null,
        questionType: params.verification?.questionType ?? null,
      })
      .returning({ id: qaHistory.id });

    const row = inserted[0];
    if (!row) {
      throw new Error('保存问答记录失败');
    }
    return row.id;
  }
}
