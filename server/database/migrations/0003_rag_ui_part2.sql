-- RAG 13 表完整 DDL（0003+0004+0005 合并，可整段执行）
-- 平台：rds_ai 自带 pgvector，embedding 用 vector(1024)；hnsw 按余弦距离 vector_cosine_ops
-- 注意：需以拥有 spark:app.sql_commands:write 的账号执行

-- 启用 pgvector（若提示无权限执行 CREATE EXTENSION，改用平台 SQL 控制台手动点一次扩展启用，再重跑本文件）
CREATE EXTENSION IF NOT EXISTS vector;

-- ===== FILE: 0003_rag_tables_part1.sql =====
-- RAG 资料库表（第一批）：materials / chunks / embedding_failure
-- 执行通道：lark-cli apps +db-execute --app-id <app_id> --file server/database/migrations/0003_rag_tables_part1.sql --yes
-- 说明：chunks.embedding 使用 vector(1024)（rds_ai 扩展自带），检索按余弦距离 `<=>`，hnsw 用 vector_cosine_ops


-- 分片 2（可独立重复执行）：golden_qa_run, faq_items, faq_drafts, model_relations, page_index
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


