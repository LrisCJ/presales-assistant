import { Module } from '@nestjs/common';

import { ChunkingService } from './chunking.service';
import { CitationService } from './citation.service';
import { ConflictDetectorService } from './conflict-detector';
import { DocumentParserService } from './document-parser.service';
import { EmbeddingService } from './embedding.service';
import { GitHubReaderService } from './github-reader.service';
import { RetrievalService } from './retrieval.service';
import { WebPageService } from './web-page.service';
import { WebReaderService } from './web-reader.service';

@Module({
  providers: [
    ChunkingService,
    RetrievalService,
    DocumentParserService,
    WebReaderService,
    WebPageService,
    GitHubReaderService,
    EmbeddingService,
    CitationService,
    ConflictDetectorService,
  ],
  exports: [
    ChunkingService,
    RetrievalService,
    DocumentParserService,
    WebReaderService,
    WebPageService,
    GitHubReaderService,
    EmbeddingService,
    CitationService,
    ConflictDetectorService,
  ],
})
export class RagModule {}
