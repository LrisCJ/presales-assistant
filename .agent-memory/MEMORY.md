# 项目记忆

## 售前技术支持助手（app_17huskc2psc）

- 定位：PMD-AI Robotics 售前团队查产品技术资料、答客户技术问题、出技术方案
- 数据表：`presales_doc`（产品资料，status: published/draft）、`presales_record`（type: question/solution）
- 固定取值与中文标签统一在 `shared/api.interface.ts`（as const + 守卫 + LABELS）
- AI：插件实例 `presales_assistant_ai`（@official-plugins/ai-text-generate，action `textGenerate`，stream）
  - 链路：`POST /api/presales/ai-context` 检索资料拼 context → 前端 `capabilityClient.callStream` 流式展示 → `POST /api/presales/records` 落库
  - context 检索：指定 docIds 时取对应资料；否则按问题 bigram 命中打分取 top 5（`server/modules/presales/doc-rank.ts`）

## PostgreSQL left() 截断中文文本报 22021 invalid_encoding_int

- 现象：记录列表接口 500，失败 SQL 形如 `left("content", 160)`，SQLSTATE 22021（report_invalid_encoding_int），SQL 中长度已是字面量
- 根因：在该平台库上用 `left()` / 子串函数在数据库侧截断含中文的 text 会触发编码校验失败，与驱动参数化无关
- 修复：不要在 SQL 里截断文本；select 完整字段后在应用层 `content.slice(0, 160)` 生成预览（`presales-record.service.ts`）
