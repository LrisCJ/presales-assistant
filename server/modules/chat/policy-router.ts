import { Injectable } from '@nestjs/common';

export type PolicyKind = 'after-sales' | 'cert-file' | 'out-of-scope';

export interface PolicyDecision {
  kind: PolicyKind;
  /** 直接返回给用户的引导话术 */
  answer: string;
  /** 阶段追踪里的一句话摘要 */
  summary: string;
}

export interface CertificationContext {
  /** 问题在问「有没有这个认证」 */
  asked: boolean;
  /** 识别到的认证名，如 KC / CE / FCC */
  topics: string[];
}

/** 售后政策与流程类问题：由技术支持处理，不进入知识库检索 */
const AFTER_SALES_PATTERN =
  /售后|返修|报修|维修服务|维修点|维修费用|寄修|保修|质保|退换|退货|换货|换新|只换不修|RMA|备件|do you (repair|replace)|warranty|after-sales/i;

const CERT_WORD_PATTERN = /认证|证书|certificate|certification|\bKC\b|\bKCC\b|\bCE\b|\bFCC\b|RoHS|UKCA|PSE|TELEC/i;

/** 索要认证文件（证书、报告、扫描件） */
const FILE_REQUEST_PATTERN =
  /文件|报告|pdf|扫描|原件|提供|发我|给我|发一下|share|send|provide|upload/i;

/** 询问是否存在认证 */
const EXISTENCE_PATTERN =
  /有没有|是否有|有无|是否|支持吗|有吗|办过|申请|进度|do you have|does .{0,24}have|is (it|this|the) .{0,24}certified/i;

const CERT_TOPICS: Array<[string, RegExp]> = [
  ['KC', /\bKC\b|\bKCC\b|KC\s*认证/i],
  ['CE', /\bCE\b|CE\s*认证/i],
  ['FCC', /\bFCC\b/i],
  ['RoHS', /RoHS/i],
  ['UKCA', /UKCA/i],
  ['PSE', /\bPSE\b/i],
  ['TELEC', /TELEC/i],
];

/** 不在本知识库支持范围的产品线 */
const OUT_OF_SCOPE_LINES: Array<[string, RegExp]> = [
  ['SenseCAP', /sensecap/i],
  ['reComputer Industrial R2 系列', /\bR2\d{3}(?:-\d+)?\b/i],
];

@Injectable()
export class PolicyRouterService {
  /** 需要直接短路、不进入检索的策略问题 */
  detect(question: string): PolicyDecision | null {
    const outOfScope = this.detectOutOfScope(question);
    if (outOfScope) return outOfScope;

    if (this.isCertificationFileRequest(question)) {
      const topics = this.certificationTopics(question);
      const topicText = topics.length > 0 ? `${topics.join(' / ')} 认证` : '认证';
      return {
        kind: 'cert-file',
        summary: `索要${topicText}文件，转产品线产品经理`,
        answer: [
          '结论',
          `${topicText}的具体文件（证书、测试报告、扫描件）我这边不提供，也不做认证文件的对外传递。`,
          '',
          '建议',
          '请联系对应产品线的产品经理获取认证文件。',
        ].join('\n'),
      };
    }

    if (AFTER_SALES_PATTERN.test(question)) {
      return {
        kind: 'after-sales',
        summary: '售后类问题，转技术支持',
        answer: [
          '结论',
          '售后类问题（返修、保修、退换货、维修安排）由技术支持同事处理，我这边不做判断也不给处理结论。',
          '',
          '建议',
          '请直接联系技术支持对接处理。',
        ].join('\n'),
      };
    }

    return null;
  }

  /** 问题是否在问「有没有这个认证」，用于回答无依据时的引导兜底 */
  certificationContext(question: string): CertificationContext {
    const topics = this.certificationTopics(question);
    if (topics.length === 0) return { asked: false, topics: [] };
    if (this.isCertificationFileRequest(question)) return { asked: false, topics: [] };
    return { asked: true, topics };
  }

  /** 认证状态无资料依据时的统一兜底话术 */
  certificationFallback(topics: string[]): string {
    const topicText = topics.length > 0 ? `${topics.join(' / ')} 认证` : '该认证';
    return [
      '结论',
      `现有资料（含对应商详页）没有标注${topicText}的状态，我这边无法确认是否具备。`,
      '',
      '建议',
      '请联系对应产品线的产品经理确认认证情况。',
    ].join('\n');
  }

  private detectOutOfScope(question: string): PolicyDecision | null {
    for (const [label, pattern] of OUT_OF_SCOPE_LINES) {
      if (!pattern.test(question)) continue;
      return {
        kind: 'out-of-scope',
        summary: `${label} 不在支持产品线，直接说明范围`,
        answer: [
          '结论',
          `${label} 不属于本知识库支持的产品线，我这边没有该产品线的资料，不做回答。`,
          '',
          '建议',
          '具体规格、认证与选型请咨询对应产品线的产品经理。',
        ].join('\n'),
      };
    }
    return null;
  }

  private isCertificationFileRequest(question: string): boolean {
    if (!CERT_WORD_PATTERN.test(question)) return false;
    if (EXISTENCE_PATTERN.test(question)) return false;
    return FILE_REQUEST_PATTERN.test(question);
  }

  private certificationTopics(question: string): string[] {
    return CERT_TOPICS.filter(([, pattern]) => pattern.test(question)).map(([name]) => name);
  }
}
