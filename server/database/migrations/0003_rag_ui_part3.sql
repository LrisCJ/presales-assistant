-- RAG 13 表完整 DDL（0003+0004+0005 合并，可整段执行）
-- 平台：rds_ai 自带 pgvector，embedding 用 vector(1024)；hnsw 按余弦距离 vector_cosine_ops
-- 注意：需以拥有 spark:app.sql_commands:write 的账号执行

-- 启用 pgvector（若提示无权限执行 CREATE EXTENSION，改用平台 SQL 控制台手动点一次扩展启用，再重跑本文件）
CREATE EXTENSION IF NOT EXISTS vector;

-- ===== FILE: 0003_rag_tables_part1.sql =====
-- RAG 资料库表（第一批）：materials / chunks / embedding_failure
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0003_rag_tables_part1.sql --yes
-- 说明：chunks.embedding 使用 vector(1024)（rds_ai 扩展自带），检索按余弦距离 `<=>`，hnsw 用 vector_cosine_ops


-- 分片 3（可独立重复执行）：optimization_drafts, qa_history, sku_products, flash_configs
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

