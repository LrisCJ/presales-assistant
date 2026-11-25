import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { CapabilityService } from '@lark-apaas/fullstack-nestjs-core';

import { collectStreamText } from './capability-stream';

const WEB_READER_INSTANCE_ID = 'presales_web_reader';

export interface WebReadResult {
  title: string;
  text: string;
}

@Injectable()
export class WebReaderService {
  private readonly logger = new Logger(WebReaderService.name);

  constructor(@Inject(CapabilityService) private readonly capabilityService: CapabilityService) {}

  async read(url: string, preferredTitle?: string): Promise<WebReadResult> {
    if (!/^https?:\/\//i.test(url)) {
      throw new BadRequestException('网页链接需以 http:// 或 https:// 开头');
    }

    const stream = await this.capabilityService
      .load(WEB_READER_INSTANCE_ID)
      .callStream('crawlWebPage', { web_url: url });

    const text = await collectStreamText(stream, (chunk: Record<string, unknown>) => {
      const content = chunk.content;
      return typeof content === 'string' ? content : '';
    });

    if (!text) {
      throw new Error('未能从该网页提取到正文内容，请确认链接可公开访问');
    }

    this.logger.log(`web page read: ${url} (${text.length} chars)`);

    return {
      title: preferredTitle?.trim() || this.deriveTitle(text, url),
      text,
    };
  }

  private deriveTitle(text: string, url: string): string {
    const heading = /^#{1,3}\s+(.+)$/m.exec(text);
    if (heading) return heading[1].trim().slice(0, 200);

    try {
      const parsed = new URL(url);
      const lastSegment = parsed.pathname.split('/').filter(Boolean).pop();
      return lastSegment ? decodeURIComponent(lastSegment) : parsed.hostname;
    } catch {
      return url;
    }
  }
}
