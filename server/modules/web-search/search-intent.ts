import { Injectable } from '@nestjs/common';

export type SearchIntent = 'theory' | 'adapter' | 'neutral';

/** 实际适配/兼容类问题：需要实测验证，禁止用联网资料做理论推断 */
const ADAPTER_PATTERN =
  /适配|兼容|能否接|能不能接|可不可以接|接上|引脚|接线|互操作|实测|验证过|跑通过|稳定性|老化|量产|驱动是否|驱动能|对接/;

/** 理论分析类问题：规格、算力、性能等可由参数推导 */
const THEORY_PATTERN =
  /规格|参数|算力|TOPS|FLOPS|显存|带宽|功耗|性能|对比|差异|能跑多大|多大模型|大模型|推理速度|帧率|延迟|benchmark|精度|频率|主频/i;

@Injectable()
export class SearchIntentService {
  classify(question: string): SearchIntent {
    if (ADAPTER_PATTERN.test(question)) return 'adapter';
    if (THEORY_PATTERN.test(question)) return 'theory';
    return 'neutral';
  }
}
