-- RAG 13 表完整 DDL（0003+0004+0005 合并，可整段执行）
-- 平台：rds_ai 自带 pgvector，embedding 用 vector(1024)；hnsw 按余弦距离 vector_cosine_ops
-- 注意：需以拥有 spark:app.sql_commands:write 的账号执行

-- 启用 pgvector（若提示无权限执行 CREATE EXTENSION，改用平台 SQL 控制台手动点一次扩展启用，再重跑本文件）
CREATE EXTENSION IF NOT EXISTS vector;

-- ===== FILE: 0003_rag_tables_part1.sql =====
-- RAG 资料库表（第一批）：materials / chunks / embedding_failure
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0003_rag_tables_part1.sql --yes
-- 说明：chunks.embedding 使用 vector(1024)（rds_ai 扩展自带），检索按余弦距离 `<=>`，hnsw 用 vector_cosine_ops


-- 分片 1（可独立重复执行）：materials, chunks, embedding_failure, golden_qa
CREATE TABLE IF NOT EXISTS materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title varchar(500) NOT NULL,
  source_type varchar(32) NOT NULL DEFAULT 'file',
  source_url text,
  file_storage_url text,
  file_type varchar(32) NOT NULL DEFAULT 'unknown',
  status varchar(32) NOT NULL DEFAULT 'pending',
  chunk_count integer NOT NULL DEFAULT 0,
  char_count integer NOT NULL DEFAULT 0,
  error_message text,
  tags text[] NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}',
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE materials ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE materials ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON materials; CREATE POLICY service_role_bypass_policy ON materials TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON materials; CREATE POLICY "修改全部数据" ON materials AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON materials; CREATE POLICY "查看全部数据" ON materials AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON materials; CREATE POLICY "修改本人数据" ON materials AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_materials_status ON materials (status);
CREATE INDEX IF NOT EXISTS idx_materials_source_type ON materials (source_type);
CREATE INDEX IF NOT EXISTS idx_materials_created_at ON materials (_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_materials_created ON materials (_created_at);

COMMENT ON TABLE materials IS '导入的售前资料（PDF/网页/文本），按章节切片为 chunks';


CREATE TABLE IF NOT EXISTS chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL,
  chunk_index integer NOT NULL DEFAULT 0,
  content text NOT NULL,
  content_seg text NOT NULL,
  token_count integer NOT NULL DEFAULT 0,
  section_title text,
  page_number integer,
  embedding vector(1024),
  metadata jsonb NOT NULL DEFAULT '{}',
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  CONSTRAINT chunks_material_id_fkey FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
);

ALTER TABLE chunks ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE chunks ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON chunks; CREATE POLICY service_role_bypass_policy ON chunks TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON chunks; CREATE POLICY "修改全部数据" ON chunks AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON chunks; CREATE POLICY "查看全部数据" ON chunks AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON chunks; CREATE POLICY "修改本人数据" ON chunks AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_chunks_material_id ON chunks (material_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_chunks_content_tsv ON chunks USING gin (to_tsvector('simple'::regconfig, content_seg));
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);

COMMENT ON TABLE chunks IS '资料章节切片，content_seg 供关键词全文检索，embedding 供向量相似召回';


CREATE TABLE IF NOT EXISTS embedding_failure (
  chunk_id uuid PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL,
  next_retry_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  CONSTRAINT embedding_failure_chunk_id_fkey FOREIGN KEY (chunk_id) REFERENCES chunks(id) ON DELETE CASCADE
);

ALTER TABLE embedding_failure ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE embedding_failure ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE embedding_failure ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON embedding_failure; CREATE POLICY service_role_bypass_policy ON embedding_failure TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON embedding_failure; CREATE POLICY "修改全部数据" ON embedding_failure AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON embedding_failure; CREATE POLICY "查看全部数据" ON embedding_failure AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON embedding_failure; CREATE POLICY "修改本人数据" ON embedding_failure AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_embedding_failure_retry ON embedding_failure (next_retry_at);

COMMENT ON TABLE embedding_failure IS '向量生成失败的章节登记，按退避时间重试';

-- ===== FILE: 0004_rag_tables_part2.sql =====
-- RAG 问答评测表（第二批）：golden_qa / golden_qa_run / faq_items / faq_drafts / model_relations
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0004_rag_tables_part2.sql --yes


CREATE TABLE IF NOT EXISTS golden_qa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  category varchar(32) NOT NULL DEFAULT 'theory',
  expected_material_keyword varchar(200),
  expected_keywords text[] NOT NULL DEFAULT '{}',
  acceptance text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE golden_qa ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE golden_qa ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE golden_qa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON golden_qa; CREATE POLICY service_role_bypass_policy ON golden_qa TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON golden_qa; CREATE POLICY "修改全部数据" ON golden_qa AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON golden_qa; CREATE POLICY "查看全部数据" ON golden_qa AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON golden_qa; CREATE POLICY "修改本人数据" ON golden_qa AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_golden_qa_enabled ON golden_qa (enabled);

COMMENT ON TABLE golden_qa IS '黄金问答用例：评测系统回答质量';


