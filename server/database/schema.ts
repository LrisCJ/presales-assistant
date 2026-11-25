/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { boolean, foreignKey, index, integer, jsonb, pgTable, real, text, uniqueIndex, uuid, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const presalesRecord = pgTable("presales_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: varchar("type", { length: 32 }).notNull().default('question'),
  title: varchar("title", { length: 200 }).notNull(),
  customer: varchar("customer", { length: 120 }),
  input: text("input").notNull(),
  content: text("content").notNull(),
  docIds: uuid("doc_ids").array().default([]),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_presales_record_type_created").on(table.type, table.createdAt),
]);

export const presalesDoc = pgTable("presales_doc", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  model: varchar("model", { length: 120 }),
  category: varchar("category", { length: 64 }).notNull().default('other'),
  summary: text("summary"),
  highlights: text("highlights").array().default([]),
  specs: text("specs"),
  scenarios: text("scenarios"),
  faq: text("faq"),
  tags: text("tags").array().default([]),
  status: varchar("status", { length: 32 }).notNull().default('published'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_presales_doc_category").on(table.category),
  index("idx_presales_doc_updated_at").on(table.updatedAt),
]);

export const flashConfigs = pgTable("flash_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceKey: varchar("source_key", { length: 64 }).notNull(),
  productLabel: text("product_label").notNull(),
  sku: varchar("sku", { length: 32 }),
  pcbaCode: varchar("pcba_code", { length: 32 }),
  pcbaBoard: varchar("pcba_board", { length: 120 }),
  moduleHint: varchar("module_hint", { length: 64 }),
  flashScript: varchar("flash_script", { length: 160 }),
  flashImage: text("flash_image"),
  imageMd5: varchar("image_md5", { length: 64 }),
  jetpackVersion: varchar("jetpack_version", { length: 24 }),
  imageDate: varchar("image_date", { length: 24 }),
  customized: boolean("customized").notNull().default(false),
  matchKind: varchar("match_kind", { length: 24 }).notNull().default('unmatched'),
  matchConfidence: varchar("match_confidence", { length: 16 }).notNull().default('low'),
  note: text("note"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  // Complex index: CREATE UNIQUE INDEX idx_flash_configs_key_sku ON flash_configs USING btree (source_key, COALESCE(sku, ''::character varying)),
  index("idx_flash_configs_sku").on(table.sku),
  index("idx_flash_configs_pcba").on(table.pcbaCode),
]);

export const skuProducts = pgTable("sku_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  sku: varchar("sku", { length: 32 }).notNull().unique(),
  productName: text("product_name").notNull(),
  productUrl: text("product_url"),
  productLine: varchar("product_line", { length: 64 }),
  productStage: varchar("product_stage", { length: 32 }),
  team: varchar("team", { length: 64 }),
  pm: varchar("pm", { length: 64 }),
  statusNote: varchar("status_note", { length: 64 }),
  wikiUrl: text("wiki_url"),
  /**
   * @type { title: string, url: string, kind: string }[]
   */
  documents: jsonb("documents").notNull().default('[]'),
  documentsFetchedAt: customTimestamptz("documents_fetched_at", { precision: 3 }),
  productCategory: varchar("product_category", { length: 16 }).notNull().default('whole'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_sku_products_sku").on(table.sku),
  index("idx_sku_products_line").on(table.productLine),
]);

export const modelRelations = pgTable("model_relations", {
  id: uuid("id").primaryKey().defaultRandom(),
  modelName: varchar("model_name", { length: 200 }).notNull(),
  inheritedModel: varchar("inherited_model", { length: 200 }).notNull(),
  relationType: varchar("relation_type", { length: 32 }).notNull().default('sibling'),
  confidence: varchar("confidence", { length: 16 }).notNull().default('high'),
  category: varchar("category", { length: 60 }).notNull(),
  evidence: text("evidence").notNull(),
  sourceUrl: text("source_url").notNull(),
  pageUrl: text("page_url").notNull(),
  status: varchar("status", { length: 16 }).notNull().default('pending'),
  reviewNote: text("review_note"),
  reviewedAt: customTimestamptz("reviewed_at", { precision: 3 }),
  reviewedBy: userProfile("reviewed_by"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_model_relations_pair").on(table.modelName, table.inheritedModel),
  index("idx_model_relations_status").on(table.status),
  index("idx_model_relations_model").on(table.modelName),
]);

export const embeddingFailure = pgTable("embedding_failure", {
  chunkId: uuid("chunk_id").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error").notNull(),
  nextRetryAt: customTimestamptz("next_retry_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_embedding_failure_retry").on(table.nextRetryAt),
  foreignKey({
    columns: [table.chunkId],
    foreignColumns: [chunks.id],
    name: "embedding_failure_chunk_id_fkey",
  }).onDelete("cascade"),
]);

export const goldenQaRun = pgTable("golden_qa_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  caseId: uuid("case_id").notNull(),
  runId: uuid("run_id").notNull(),
  passed: boolean("passed").notNull().default(false),
  detail: text("detail").notNull(),
  answerExcerpt: text("answer_excerpt").notNull(),
  matchedTitles: text("matched_titles").array().notNull().default([]),
  confidence: varchar("confidence", { length: 16 }),
  durationMs: integer("duration_ms").notNull().default(0),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_golden_qa_run_run").on(table.runId),
  index("idx_golden_qa_run_case").on(table.caseId),
  foreignKey({
    columns: [table.caseId],
    foreignColumns: [goldenQa.id],
    name: "golden_qa_run_case_id_fkey",
  }).onDelete("cascade"),
]);

export const goldenQa = pgTable("golden_qa", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  category: varchar("category", { length: 32 }).notNull().default('theory'),
  expectedMaterialKeyword: varchar("expected_material_keyword", { length: 200 }),
  expectedKeywords: text("expected_keywords").array().notNull().default([]),
  acceptance: text("acceptance").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_golden_qa_enabled").on(table.enabled),
]);

export const faqDrafts = pgTable("faq_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  confidence: varchar("confidence", { length: 16 }).notNull().default('medium'),
  questionType: varchar("question_type", { length: 32 }).notNull().default('theory'),
  /**
   * @type { kind: string, label: string, ref: string | null }[]
   */
  evidence: jsonb("evidence").notNull().default('[]'),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  sourceHistoryId: uuid("source_history_id"),
  sourceSessionId: varchar("source_session_id", { length: 128 }),
  userId: text("user_id"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_faq_drafts_status").on(table.status),
  index("idx_faq_drafts_created").on(table.createdAt),
]);

export const faqItems = pgTable("faq_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  keywords: text("keywords").notNull(),
  answer: text("answer").notNull(),
  sourceSessionId: varchar("source_session_id", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  reviewNote: text("review_note"),
  reviewedAt: customTimestamptz("reviewed_at", { precision: 3 }),
  reviewedBy: userProfile("reviewed_by"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_faq_status").on(table.status),
  index("idx_faq_created").on(table.createdAt),
  index("idx_faq_source_session").on(table.sourceSessionId),
]);

export const pageIndex = pgTable("page_index", {
  url: text("url").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  sourceDomain: varchar("source_domain", { length: 255 }).notNull(),
  fetchedAt: customTimestamptz("fetched_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  enabled: boolean("enabled").notNull().default(true),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_page_index_domain").on(table.sourceDomain),
  index("idx_page_index_fetched").on(table.fetchedAt),
  index("idx_page_index_enabled").on(table.enabled),
]);

export const optimizationDrafts = pgTable("optimization_drafts", {
  id: text("id").primaryKey(),
  question: text("question").notNull(),
  standardAnswer: text("standard_answer").notNull(),
  reason: text("reason"),
  sourceMaterialIds: jsonb("source_material_ids").default('[]'),
  sourceQaIds: jsonb("source_qa_ids").default('[]'),
  scoreData: jsonb("score_data").default('{}'),
  status: text("status").notNull().default('pending'),
  relMaterialId: text("rel_material_id"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 6 }).notNull().default(sql`now()`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 6 }).notNull().default(sql`now()`),
}, (table) => [
  index("idx_drafts_status").on(table.status),
  index("idx_drafts_created").on(table.createdAt),
]);

export const qaHistory = pgTable("qa_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  sourceChannel: varchar("source_channel", { length: 32 }).notNull().default('web'),
  /**
   * @type string[]
   */
  sourceChunkIds: jsonb("source_chunk_ids").notNull().default('[]'),
  /**
   * @type string[]
   */
  sourceTitles: jsonb("source_titles").notNull().default('[]'),
  relevanceScore: real("relevance_score").notNull().default(0),
  isGrounded: boolean("is_grounded").notNull().default(false),
  feedback: varchar("feedback", { length: 20 }),
  sessionId: varchar("session_id", { length: 128 }).notNull(),
  userId: text("user_id"),
  score: real("score").notNull().default(0),
  scoreBreakdown: jsonb("score_breakdown").default('{}'),
  scoreUpdatedAt: customTimestamptz("score_updated_at", { precision: 6 }),
  answerConfidence: varchar("answer_confidence", { length: 16 }),
  guardrail: varchar("guardrail", { length: 32 }),
  questionType: varchar("question_type", { length: 32 }),
  correction: text("correction"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_qa_history_session_id").on(table.sessionId),
  index("idx_qa_history_user_id").on(table.userId),
  index("idx_qa_history_created_at").on(table.createdAt),
  index("idx_qa_history_session").on(table.sessionId),
  index("idx_qa_history_created").on(table.createdAt),
  index("idx_qa_history_score").on(table.score),
  index("idx_qa_history_feedback").on(table.feedback, table.createdAt),
]);

export const chunks = pgTable("chunks", {
  id: uuid("id").primaryKey().defaultRandom(),
  materialId: uuid("material_id").notNull(),
  chunkIndex: integer("chunk_index").notNull().default(0),
  content: text("content").notNull(),
  contentSeg: text("content_seg").notNull(),
  tokenCount: integer("token_count").notNull().default(0),
  sectionTitle: text("section_title"),
  pageNumber: integer("page_number"),
  embedding: text("embedding"),
  /**
   * @type { source?: string }
   */
  metadata: jsonb("metadata").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_chunks_material_id").on(table.materialId, table.chunkIndex),
  // Complex index: CREATE INDEX idx_chunks_content_tsv ON chunks USING gin (to_tsvector('simple'::regconfig, content_seg)),
  index("idx_chunks_embedding_hnsw").using("hnsw", table.embedding),
  foreignKey({
    columns: [table.materialId],
    foreignColumns: [materials.id],
    name: "chunks_material_id_fkey",
  }).onDelete("cascade"),
]);

export const materials = pgTable("materials", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: varchar("title", { length: 500 }).notNull(),
  sourceType: varchar("source_type", { length: 32 }).notNull().default('file'),
  sourceUrl: text("source_url"),
  fileStorageUrl: text("file_storage_url"),
  fileType: varchar("file_type", { length: 32 }).notNull().default('unknown'),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  chunkCount: integer("chunk_count").notNull().default(0),
  charCount: integer("char_count").notNull().default(0),
  errorMessage: text("error_message"),
  tags: text("tags").array().notNull().default([]),
  /**
   * @type { filePath?: string, bucketId?: string, fileSize?: number, agentName?: string }
   */
  metadata: jsonb("metadata").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_materials_status").on(table.status),
  index("idx_materials_source_type").on(table.sourceType),
  index("idx_materials_created_at").on(table.createdAt),
  index("idx_materials_created").on(table.createdAt),
]);

// table aliases
export const presalesDocTable = presalesDoc;
export const presalesRecordTable = presalesRecord;
export const chunksTable = chunks;
export const embeddingFailureTable = embeddingFailure;
export const faqDraftsTable = faqDrafts;
export const faqItemsTable = faqItems;
export const flashConfigsTable = flashConfigs;
export const goldenQaTable = goldenQa;
export const goldenQaRunTable = goldenQaRun;
export const materialsTable = materials;
export const modelRelationsTable = modelRelations;
export const optimizationDraftsTable = optimizationDrafts;
export const pageIndexTable = pageIndex;
export const qaHistoryTable = qaHistory;
export const skuProductsTable = skuProducts;