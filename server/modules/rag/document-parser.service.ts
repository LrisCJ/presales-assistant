import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { CapabilityService, FileService } from '@lark-apaas/fullstack-nestjs-core';

import type { FileType } from '@shared/api.interface';

const DOC_PARSER_INSTANCE_ID = 'presales_doc_parser';
const PLAIN_TEXT_TYPES: FileType[] = ['txt', 'md', 'csv'];
const SIGNED_URL_EXPIRES_IN = 3600;

export interface StoredFileRef {
  filePath: string | null;
  bucketId: string | null;
  downloadUrl: string | null;
  fileType: FileType;
}

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(DocumentParserService.name);

  constructor(
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly fileService: FileService,
  ) {}

  async parse(input: StoredFileRef): Promise<string> {
    const isPlainText = PLAIN_TEXT_TYPES.includes(input.fileType);

    if (isPlainText) {
      const text = await this.readPlainText(input);
      if (text) return text;
    }

    const signedUrl = await this.createSignedUrl(input);
    if (!signedUrl) {
      throw new BadRequestException('无法读取已上传的文件，请重新上传');
    }

    const result = await this.capabilityService
      .load(DOC_PARSER_INSTANCE_ID)
      .call('parseDocToMarkdown', { fileUrl: [signedUrl] });

    const content = this.extractContent(result);
    if (!content) {
      throw new Error('文档解析结果为空，请确认文件内容是否可提取');
    }

    return content;
  }

  private extractContent(result: unknown): string {
    if (typeof result !== 'object' || result === null) return '';
    const { content } = result as { content?: unknown };
    return typeof content === 'string' ? content.trim() : '';
  }

  private async createSignedUrl(input: StoredFileRef): Promise<string | null> {
    if (!input.filePath) return null;

    try {
      const signedUrl = input.bucketId
        ? await this.fileService.from(input.bucketId).createSignedUrl(input.filePath, SIGNED_URL_EXPIRES_IN)
        : await this.fileService.createSignedUrl(input.filePath, SIGNED_URL_EXPIRES_IN);
      return signedUrl || null;
    } catch (error) {
      this.logger.warn(
        `create signed url failed: filePath=${input.filePath} bucketId=${input.bucketId ?? '-'}`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  private async readPlainText(input: StoredFileRef): Promise<string> {
    const path = input.filePath ?? input.downloadUrl;
    if (!path) return '';

    try {
      const { content } = await this.fileService.download(path);
      const text = await content.text();
      return text.trim();
    } catch (error) {
      this.logger.warn(
        `read plain text file failed: path=${path}`,
        error instanceof Error ? error.stack : String(error),
      );
      return '';
    }
  }
}
