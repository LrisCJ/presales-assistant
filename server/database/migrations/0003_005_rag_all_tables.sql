-- RAG 13 表完整 DDL（0003+0004+0005 合并，可整段执行）
-- 平台：rds_ai 自带 pgvector，embedding 用 vector(1024)；hnsw 按余弦距离 vector_cosine_ops
-- 注意：需以拥有 spark:app.sql_commands:write 的账号执行

-- 启用 pgvector（若提示无权限执行 CREATE EXTENSION，改用平台 SQL 控制台手动点一次扩展启用，再重跑本文件）
CREATE EXTENSION IF NOT EXISTS vector;

-- ===== FILE: 0003_rag_tables_part1.sql =====
-- RAG 资料库表（第一批）：materials / chunks / embedding_failure
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0003_rag_tables_part1.sql --yes
-- 说明：chunks.embedding 使用 vector(1024)（rds_ai 扩展自带），检索按余弦距离 `<=>`，hnsw 用 vector_cosine_ops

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

CREATE TABLE IF NOT EXISTS golden_qa_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL,
  run_id uuid NOT NULL,
  passed boolean NOT NULL DEFAULT false,
  detail text NOT NULL,
  answer_excerpt text NOT NULL,
  matched_titles text[] NOT NULL DEFAULT '{}',
  confidence varchar(16),
  duration_ms integer NOT NULL DEFAULT 0,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  CONSTRAINT golden_qa_run_case_id_fkey FOREIGN KEY (case_id) REFERENCES golden_qa(id) ON DELETE CASCADE
);

ALTER TABLE golden_qa_run ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE golden_qa_run ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE golden_qa_run ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON golden_qa_run; CREATE POLICY service_role_bypass_policy ON golden_qa_run TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON golden_qa_run; CREATE POLICY "修改全部数据" ON golden_qa_run AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON golden_qa_run; CREATE POLICY "查看全部数据" ON golden_qa_run AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON golden_qa_run; CREATE POLICY "修改本人数据" ON golden_qa_run AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_golden_qa_run_run ON golden_qa_run (run_id);
CREATE INDEX IF NOT EXISTS idx_golden_qa_run_case ON golden_qa_run (case_id);

COMMENT ON TABLE golden_qa_run IS '评测运行结果快照';

CREATE TABLE IF NOT EXISTS faq_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  keywords text NOT NULL DEFAULT '',
  answer text NOT NULL,
  source_session_id varchar(128),
  status varchar(32) NOT NULL DEFAULT 'pending',
  review_note text,
  reviewed_at TIMESTAMP(3) WITH TIME ZONE,
  reviewed_by user_profile,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE faq_items ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE faq_items ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE faq_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON faq_items; CREATE POLICY service_role_bypass_policy ON faq_items TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON faq_items; CREATE POLICY "修改全部数据" ON faq_items AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON faq_items; CREATE POLICY "查看全部数据" ON faq_items AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON faq_items; CREATE POLICY "修改本人数据" ON faq_items AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_faq_status ON faq_items (status);
CREATE INDEX IF NOT EXISTS idx_faq_created ON faq_items (_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_source_session ON faq_items (source_session_id);

COMMENT ON TABLE faq_items IS '人工审核收录的 FAQ 问答对，回答时按相似度命中直接复用';

CREATE TABLE IF NOT EXISTS faq_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  answer text NOT NULL,
  confidence varchar(16) NOT NULL DEFAULT 'medium',
  question_type varchar(32) NOT NULL DEFAULT 'theory',
  evidence jsonb NOT NULL DEFAULT '[]',
  status varchar(32) NOT NULL DEFAULT 'pending',
  source_history_id uuid,
  source_session_id varchar(128),
  user_id text,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE faq_drafts ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE faq_drafts ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE faq_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON faq_drafts; CREATE POLICY service_role_bypass_policy ON faq_drafts TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON faq_drafts; CREATE POLICY "修改全部数据" ON faq_drafts AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON faq_drafts; CREATE POLICY "查看全部数据" ON faq_drafts AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON faq_drafts; CREATE POLICY "修改本人数据" ON faq_drafts AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_faq_drafts_status ON faq_drafts (status);
CREATE INDEX IF NOT EXISTS idx_faq_drafts_created ON faq_drafts (_created_at DESC);

COMMENT ON TABLE faq_drafts IS '问答会话自动沉淀的 FAQ 草稿，人工审核后收录';

CREATE TABLE IF NOT EXISTS model_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name varchar(200) NOT NULL,
  inherited_model varchar(200) NOT NULL,
  relation_type varchar(32) NOT NULL DEFAULT 'sibling',
  confidence varchar(16) NOT NULL DEFAULT 'high',
  category varchar(60) NOT NULL,
  evidence text NOT NULL,
  source_url text NOT NULL,
  page_url text NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'pending',
  review_note text,
  reviewed_at TIMESTAMP(3) WITH TIME ZONE,
  reviewed_by user_profile,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE model_relations ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE model_relations ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE model_relations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON model_relations; CREATE POLICY service_role_bypass_policy ON model_relations TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON model_relations; CREATE POLICY "修改全部数据" ON model_relations AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON model_relations; CREATE POLICY "查看全部数据" ON model_relations AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON model_relations; CREATE POLICY "修改本人数据" ON model_relations AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_model_relations_pair ON model_relations (model_name, inherited_model);
CREATE INDEX IF NOT EXISTS idx_model_relations_status ON model_relations (status);
CREATE INDEX IF NOT EXISTS idx_model_relations_model ON model_relations (model_name);

COMMENT ON TABLE model_relations IS '型号继承/兄弟关系登记，供选型推荐溯源';

-- ===== FILE: 0005_rag_tables_part3.sql =====
-- RAG 其余表（第三批）：page_index / optimization_drafts / qa_history / sku_products / flash_configs
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0005_rag_tables_part3.sql --yes

CREATE TABLE IF NOT EXISTS page_index (
  url text PRIMARY KEY,
  title text NOT NULL,
  content text NOT NULL,
  source_domain varchar(255) NOT NULL,
  fetched_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  enabled boolean NOT NULL DEFAULT true,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE page_index ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE page_index ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE page_index ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON page_index; CREATE POLICY service_role_bypass_policy ON page_index TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON page_index; CREATE POLICY "修改全部数据" ON page_index AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON page_index; CREATE POLICY "查看全部数据" ON page_index AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON page_index; CREATE POLICY "修改本人数据" ON page_index AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_page_index_domain ON page_index (source_domain);
CREATE INDEX IF NOT EXISTS idx_page_index_fetched ON page_index (fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_index_enabled ON page_index (enabled);

COMMENT ON TABLE page_index IS '抓取过的知识库页面全文索引';

CREATE TABLE IF NOT EXISTS optimization_drafts (
  id text PRIMARY KEY,
  question text NOT NULL,
  standard_answer text NOT NULL,
  reason text,
  source_material_ids jsonb DEFAULT '[]',
  source_qa_ids jsonb DEFAULT '[]',
  score_data jsonb DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending',
  rel_material_id text,
  _created_at TIMESTAMP(6) WITH TIME ZONE NOT NULL DEFAULT now(),
  _created_by user_profile,
  _updated_at TIMESTAMP(6) WITH TIME ZONE NOT NULL DEFAULT now(),
  _updated_by user_profile
);

ALTER TABLE optimization_drafts ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE optimization_drafts ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE optimization_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON optimization_drafts; CREATE POLICY service_role_bypass_policy ON optimization_drafts TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON optimization_drafts; CREATE POLICY "修改全部数据" ON optimization_drafts AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON optimization_drafts; CREATE POLICY "查看全部数据" ON optimization_drafts AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON optimization_drafts; CREATE POLICY "修改本人数据" ON optimization_drafts AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_drafts_status ON optimization_drafts (status);
CREATE INDEX IF NOT EXISTS idx_drafts_created ON optimization_drafts (_created_at DESC);

COMMENT ON TABLE optimization_drafts IS '回答优化草稿：由评分差的问答自动沉淀';

CREATE TABLE IF NOT EXISTS qa_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  answer text NOT NULL,
  source_channel varchar(32) NOT NULL DEFAULT 'web',
  source_chunk_ids jsonb NOT NULL DEFAULT '[]',
  source_titles jsonb NOT NULL DEFAULT '[]',
  relevance_score real NOT NULL DEFAULT 0,
  is_grounded boolean NOT NULL DEFAULT false,
  feedback varchar(20),
  session_id varchar(128) NOT NULL,
  user_id text,
  score real NOT NULL DEFAULT 0,
  score_breakdown jsonb DEFAULT '{}',
  score_updated_at TIMESTAMP(6) WITH TIME ZONE,
  answer_confidence varchar(16),
  guardrail varchar(32),
  question_type varchar(32),
  correction text,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE qa_history ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE qa_history ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE qa_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON qa_history; CREATE POLICY service_role_bypass_policy ON qa_history TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON qa_history; CREATE POLICY "修改全部数据" ON qa_history AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON qa_history; CREATE POLICY "查看全部数据" ON qa_history AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON qa_history; CREATE POLICY "修改本人数据" ON qa_history AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE INDEX IF NOT EXISTS idx_qa_history_session_id ON qa_history (session_id);
CREATE INDEX IF NOT EXISTS idx_qa_history_user_id ON qa_history (user_id);
CREATE INDEX IF NOT EXISTS idx_qa_history_created_at ON qa_history (_created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qa_history_session ON qa_history (session_id);
CREATE INDEX IF NOT EXISTS idx_qa_history_created ON qa_history (_created_at);
CREATE INDEX IF NOT EXISTS idx_qa_history_score ON qa_history (score);
CREATE INDEX IF NOT EXISTS idx_qa_history_feedback ON qa_history (feedback, _created_at DESC);

COMMENT ON TABLE qa_history IS '问答记录：来源引用、评分与人工反馈';

CREATE TABLE IF NOT EXISTS sku_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku varchar(32) NOT NULL UNIQUE,
  product_name text NOT NULL,
  product_url text,
  product_line varchar(64),
  product_stage varchar(32),
  team varchar(64),
  pm varchar(64),
  status_note varchar(64),
  wiki_url text,
  documents jsonb NOT NULL DEFAULT '[]',
  documents_fetched_at TIMESTAMP(3) WITH TIME ZONE,
  product_category varchar(16) NOT NULL DEFAULT 'whole',
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE sku_products ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE sku_products ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE sku_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON sku_products; CREATE POLICY service_role_bypass_policy ON sku_products TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON sku_products; CREATE POLICY "修改全部数据" ON sku_products AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON sku_products; CREATE POLICY "查看全部数据" ON sku_products AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON sku_products; CREATE POLICY "修改本人数据" ON sku_products AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sku_products_sku ON sku_products (sku);
CREATE INDEX IF NOT EXISTS idx_sku_products_line ON sku_products (product_line);

COMMENT ON TABLE sku_products IS 'SKU 产品主数据（wiki 文档列表缓存）';

CREATE TABLE IF NOT EXISTS flash_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key varchar(64) NOT NULL,
  product_label text NOT NULL,
  sku varchar(32),
  pcba_code varchar(32),
  pcba_board varchar(120),
  module_hint varchar(64),
  flash_script varchar(160),
  flash_image text,
  image_md5 varchar(64),
  jetpack_version varchar(24),
  image_date varchar(24),
  customized boolean NOT NULL DEFAULT false,
  match_kind varchar(24) NOT NULL DEFAULT 'unmatched',
  match_confidence varchar(16) NOT NULL DEFAULT 'low',
  note text,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (CASE WHEN current_setting('app.user_id', TRUE) = '' THEN NULL ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile END)
);

ALTER TABLE flash_configs ADD COLUMN IF NOT EXISTS _created_by user_profile;
ALTER TABLE flash_configs ADD COLUMN IF NOT EXISTS _updated_by user_profile;
ALTER TABLE flash_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS service_role_bypass_policy ON flash_configs; CREATE POLICY service_role_bypass_policy ON flash_configs TO service_role USING (true);
DROP POLICY IF EXISTS "修改全部数据" ON flash_configs; CREATE POLICY "修改全部数据" ON flash_configs AS PERMISSIVE FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "查看全部数据" ON flash_configs; CREATE POLICY "查看全部数据" ON flash_configs AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "修改本人数据" ON flash_configs; CREATE POLICY "修改本人数据" ON flash_configs AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_flash_configs_key_sku ON flash_configs USING btree (source_key, COALESCE(sku, ''::character varying));
CREATE INDEX IF NOT EXISTS idx_flash_configs_sku ON flash_configs (sku);
CREATE INDEX IF NOT EXISTS idx_flash_configs_pcba ON flash_configs (pcba_code);

COMMENT ON TABLE flash_configs IS '烧录配置匹配：按 SKU/PCBA 命中固件与脚本';
