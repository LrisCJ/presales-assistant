import type {
  Chunk,
  ChunkGranularity,
  FileType,
  Material,
  MaterialSourceType,
  MaterialStatus,
} from '@shared/api.interface';
import {
  isChunkGranularity,
  isFileType,
  isMaterialSourceType,
  isMaterialStatus,
} from '@shared/api.interface';
import type { chunks, materials } from '@server/database/schema';

export type MaterialRow = typeof materials.$inferSelect;
export type ChunkRow = typeof chunks.$inferSelect;

export function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readSourceType(value: string): MaterialSourceType {
  return isMaterialSourceType(value) ? value : 'file';
}

function readFileType(value: string): FileType {
  return isFileType(value) ? value : 'unknown';
}

function readStatus(value: string): MaterialStatus {
  return isMaterialStatus(value) ? value : 'pending';
}

export function toMaterial(row: MaterialRow): Material {
  return {
    id: row.id,
    title: row.title,
    sourceType: readSourceType(row.sourceType),
    sourceUrl: row.sourceUrl ?? null,
    fileStorageUrl: row.fileStorageUrl ?? null,
    fileType: readFileType(row.fileType),
    status: readStatus(row.status),
    chunkCount: row.chunkCount,
    charCount: row.charCount,
    errorMessage: row.errorMessage ?? null,
    tags: row.tags ?? [],
    metadata: toRecord(row.metadata),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function readGranularity(metadata: Record<string, unknown>): ChunkGranularity {
  const value = metadata.granularity;
  if (typeof value !== 'string' || !isChunkGranularity(value)) return 'legacy';
  return value;
}

export function toChunk(row: ChunkRow): Chunk {
  const metadata = toRecord(row.metadata);
  return {
    id: row.id,
    materialId: row.materialId,
    chunkIndex: row.chunkIndex,
    content: row.content,
    contentSeg: row.contentSeg,
    tokenCount: row.tokenCount,
    sectionTitle: row.sectionTitle ?? null,
    pageNumber: row.pageNumber ?? null,
    granularity: readGranularity(metadata),
    metadata,
  };
}

export function readMetaString(metadata: Record<string, unknown>, key: string): string {
  return readString(metadata[key]);
}
