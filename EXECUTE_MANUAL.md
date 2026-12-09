# 妙搭 UI 操作手册（免 lark-cli / 免 OAuth 授权）

> 适用：你无法在 10 分钟内拿到 spark:app 授权，希望全部在妙搭网页后台操作。
> 原理：妙搭网页后台使用你的飞书内部账号 SSO 登录，权限天然够用；lark-cli 走的 OAuth 应用才需要公司审核。

---

## 前置状态（已完成，无需重复）

- 合并代码已在本地构建通过（nest build / vite build / tsc 全绿）
- 合并代码已备份到 GitHub（LrisCJ/presales-assistant，commit 82cde54c，522 项）

---

## 第 1 步：建表（DDL）— 妙搭「SQL 控制台」

1. 打开妙搭 → 左侧「应用管理」→ 打开 **售前技术支持助手**（app_17huskc2psc）
2. 进入 **数据存储 / 数据库** 页（如版本不同，找带有 SQL 查询 / 控制台 / 终端字样的 Tab；若没有独立 SQL 控制台，找「数据模型」里逐个建表，见末尾备注）
3. 用编辑器打开本地文件（选合并版即可，一条命令建好 13 张表）：
   ```
   C:\Users\seeed\Documents\Trae-CN\temp_20261111_13\presales-assistant\server\database\migrations\0003_005_rag_all_tables.sql
   ```
   也可以按顺序跑三个分片：`0003_rag_tables_part1.sql` → `0004_rag_tables_part2.sql` → `0005_rag_tables_part3.sql`（效果相同）
4. 全选复制内容 → 粘贴到 SQL 控制台 → 执行
5. 验证已建齐（控制台再执行下面这句，期望 13 行）：
   ```sql
   SELECT table_name FROM information_schema.tables
   WHERE table_schema='public'
     AND table_name IN ('materials','chunks','qa_history','optimization_drafts','page_index','faq_items','faq_drafts','golden_qa','golden_qa_run','embedding_failure','model_relations','sku_products','flash_configs');
   ```

> DDL 全表幂等（IF NOT EXISTS / RLS 策略仅 CREATE OR REPLACE 形式），重复执行无副作用。
> 若报错，把控制台返回的原文贴给我。

---

## 第 2 步：把合并代码部署到平台仓库

本地仓库的 post-commit 钩子会自动推送平台远端，所以只需在本地 commit 一次。

1. 打开 Trae 内置终端（Ctrl + `），先放开执行策略：
   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   cd "C:\Users\seeed\Documents\Trae-CN\temp_20261111_13\presales-assistant"
   ```
2. 确认平台远端存在（应能看到 spark/git 平台地址）：
   ```powershell
   git remote -v
   ```
3. 提交合并代码（钩子会自动 push 到平台远端）：
   ```powershell
   git add -A
   git commit -m "feat: 合并售前智能助手(RAG)能力与售前技术支持助手"
   ```
4. 若钩子没自动推送，手动推：
   ```powershell
   git push <第2步里平台remote名> main
   ```
5. 确认推送成功（能看到 `-> main` 即成功）。

---

## 第 3 步：数据迁移（妙搭界面内功能性重建）

> 用界面重建而不是搬运 dump，对 RAG 应用更合适——切片与向量（embedding）全部重新生成，质量更新鲜。网页内操作，不需要命令行。

| 数据 | 在目标应用哪里重建 | 内容 |
|---|---|---|
| 技术资料（materials + chunks + embedding）| 侧边栏「资料」页 / 资料管理 → 上传或粘贴链接 | 原 6 份资料重新上传（系统自动切片+向量化）|
| FAQ | 「FAQ」页 → 新建 | 原 3 条问答 |
| SKU 产品（sku_products + page_index + model_relations）| 「SKU」页 → 抓取 | 重新抓取 SKU 文档，自动重建页面索引与型号关系 |
| 烧录配置（flash_configs）| 如界面有录入入口则重建；没有就跳过 | 影响小，烧录答案仍可由资料覆盖 |
| 问答历史 / 评分历史（qa_history / golden_qa / drafts）| 不可从界面恢复 | 属于运营记录；后续拿到授权可再补导 |

---

## 第 4 步：发布新版（妙搭网页按钮）

1. 应用管理 → 右上角 **发布新版**
2. 选 main 分支 / 最新提交 → 提交发布（full-stack 应用需要填写发布说明，如「合并 RAG 能力」）
3. 等构建通过后点确认上线
4. 线上验证：
   - 原有 5 页（工作台/技术资料/售前问答/方案生成/记录）样式正常（Seeed 绿未破坏）
   - 新增 7 页可访问：/chat /materials /scoring /faq /eval /models /sku
   - 资料页能看到重建的 6 份资料，问答能答

---

## 备注

- **找不到 SQL 控制台时**：在数据模型 / 数据管理里手动建 13 张表，字段按 `0003_005_rag_all_tables.sql` 里对应 CREATE TABLE 定义。注意 chunks.embedding 字段类型选「向量 vector(1024)」。表建完后结构保持一致，代码可直接用。
- **GG 到授权后再补**：后续拿到 spark:app 授权可选择把源库全部历史数据（聊天记录/优化草稿/评分）补导进目标库。