# 项目记忆

## 载板开源资料库（客户要原理图 / 3D / 认证）

- 数据源：GitHub `Seeed-Studio/OSHW-Jetson-Series`，662 个 blob / 31 个载板目录；只用一次 `git/trees/main?recursive=1` 就能拉全（未认证 API 60/h，够用；但 `git clone` 会被平台 git 配置干扰，需 `GIT_CONFIG_GLOBAL=/dev/null` + `git init` + `fetch --filter=blob:none`）
- 表 `board_repo_file`（repo_path 唯一键 / board / carrier_group / category / file_name / ext / sku / url / download_url），sync 采用“路径对比 → 批量 insert / delete”，不重插已有行
- 分类目录：`Schematic` / `3D Model` / `Layout`(brd/dwg/dxf) / `Datasheet` / `Mechanical` / `Manual` / `Certificate` / `Firmware` / 根目录 README
- **关键发现**：Datasheet 与 Certificate 文件名就是 SKU（如 `110110145-CE.pdf`），可直接精准关联产品；一个载板目录的 Certificate 里可能有几十个 SKU 的文件
- 问答注入：`board-library.ts` 意图命中 + `matchForProducts`（SKU 命中数 ≥2 优先，其次载板名与产品名前缀），只列当前 SKU 的 datasheet/certificate，固件镜像（qspi 备份）不对外
- 坑：单个 SKU 的 datasheet 会出现在多个载板目录（如 Mini J401 也有 110110145.pdf），若按 skuHit>0 判定会把同系列载板误列——阈值提高到 ≥2

## JetPack ↔ Ubuntu 版本对照（客户问「这个设备能刷什么系统」）

- 触发：`system-version.ts` 的 ubuntu / 乌班图 / 系统版本 / 操作系统 / 系统镜像 / 刷机 / jetpack / l4t，命中即注入；`SPEC_INTENT_PATTERN` 已并行补同组词，所以系统类提问会连商详页规格（Module 模组）一起进上下文
- 数据：`jetpack_ubuntu_map`（jetpack_major / ubuntu_version / supported_devices / note / sort_order），当前 4.x→18.04、5.x→20.04、6.x→22.04；新 JetPack 大版本加行即可，不用改代码
- 规则要点：只用当前设备自身资料换算；出厂固件≠支持范围；同系列其它型号（如 J4012）的 Jetpack 行不得套用；表里没有的 Ubuntu（如 24.04）不得声称已支持
- 验证：100029661 问 Ubuntu → 6.x→22.04、5.x→20.04 + 出厂 JetPack 6.2；问 24.04 → 不声称支持（E2E 2/2 通过）

## 第三方配件兼容性（客户问别家配件能不能插我们设备）

- 触发：`accessory-compat.ts` 需「兼容意图 + 配件类别 + 第三方品牌/渠道」同时命中（品牌词或 第三方/京东/淘宝），只命中类别不算，避免普通规格问题被污染
- 输出：`buildAiContext` 末尾注入【第三方配件兼容性】+【我们的替代配件】；口径固定为「理论可用性结论 → 未经我方实机测试，不保证一定能用 → 推我方平替」
- 数据：`accessory_substitute`（category/keywords/product_name/product_url/spec_note/sort_order/status），目前只有 ssd 一类；无数据时必须写「需向产品同事确认」，不得编造型号链接
- 改 prompt 不是必须：ai-text-generate 无 form actions，改 prompt 只能 requirementsSummary 传全文、有覆盖丢内容风险，所以这类跨问题规则优先放上下文注入（AI 会遵守），只有需要「未命中也要生效」时才动 prompt
- 验证：用 100029661 + 三星 990 SSD 提问题，E2E 断言四要素（M.2 Key M 依据 / 免责句 / 平替链接 / 不报价格）通过；普通问题「几个千兆网口」不出现该话术

## 资料一致性检查（冲突预警 + 缺失自动扩充）

- FAQ 也已纳入：`checkFaq` 在 FAQ 创建/编辑/草稿审核后异步检测，冲突写同一表 `origin='faq'` + `faq_id`/`faq_question`，`doc_value` 存 FAQ 里的值、`source_label='doc'` 存资料库值；FAQ 列表回 `conflictCount`，一致性页可筛「FAQ 库」，accept 只归档不改回答
- FAQ 误报三大来源（实测）：① 推荐类回答混入其它产品参数；② 同参数多行版本写法（JetPack 6.2 + L4T 36.4.3）被判不同；③ 多配置机型（32GB 200 TOPS / 64GB 275 TOPS）只抽中低配值
- 压制规则写在 `buildFaqConflicts` / `compareValues`：数字 token 一侧包含另一侧算一致；无交集才报冲突；FAQ 全文已出现资料值全部 token 时不报；提示词另要求只比明确指向资料库产品的参数。改判定后务必用真实 FAQ 全量检测一次（本轮 10 条误报从 3 条降为 0，真冲突仍能检出）

- 表 `presales_consistency_issue`（kind: conflict/missing，status: pending/applied/ignored/auto_filled，存 docValue/docLocation/sourceValue/sourceLocation），后端 `presales-consistency.service.ts` + `consistency-parse.ts`，前端 `/consistency` 页 + `ConsistencyAlertBar` 全局预警条
- 检测：商详页 `ProductSpecService.specsFor` + 矩阵 `getTable('whole')` 作官方来源，资料库 `specs` 按行「参数名：值」解析；AI（`presales_answer_generator` textGenerate）输出 `{conflicts, missing}`，服务端回查真实行校验值，不匹配丢弃
- 冲突不自动改，人工 accept 才 `replaceSpecValue` 改写资料；缺失直接写资料（有则追加，无则建 **draft** 资料）
- 坑 1：产品名用目录长标题时，资料 model 是短名 → 匹配失败会误建草稿，`sameProductName` 需「含型号编号且互相包含」或「只差无数字后缀」；系列级资料（reComputer Super）不套到具体型号
- 坑 2：J4012 商详页规格表是「每行两型号值」结构，无标准表头，必须用 `productTokens`（型号 J4012 + 容量 16GB）选 cell，且 cells=2 时若 label 含型号需拆 `CPU / 8-core...(16GB)`，否则会把 8GB 型号的参数写进资料
- 坑 3：自动补充按同名/同值去重（`hasSpecParam` / `hasSpecValue`），否则每轮检测都会追加同义行；检测**只删该产品的 pending 冲突**，`auto_filled` 作为历史保留（删了会导致「已自动补充」页签永远空、补充结果不可追溯），插入前按 `paramName|sourceValue` 归一化去重；`autoFilled` 返回本轮实际新增数
- 坑 4：`shortProductName` 拆分正则必须兼容连字符后无空格（`reComputer J1010 -Edge AI...`），用 `\s+[-–—]\s*(?=[A-Z\u4e00-\u9fa5])`；否则长名匹配不到库里短名资料（如 `reComputer J1010 / J1012`），会误建重复草稿
- 矩阵元信息（产品形态/定位/应用领域/兼容性）不参与比对；写回前 `sanitizeParamName` 去掉参数名里的冒号
- 验证：J4012 检测出「预装系统 5.1.1 vs 矩阵 5.1.3」冲突；accept 后资料该行变为 5.1.3；缺失 14 项自动补进 specs；E2E 4 条用例通过

## 售前技术支持助手（app_17huskc2psc）

- 定位：PMD-AI Robotics 售前团队查产品技术资料、答客户技术问题、出技术方案
- 数据表：`presales_doc`（产品资料，status: published/draft）、`presales_record`（type: question/solution）
- 固定取值与中文标签统一在 `shared/api.interface.ts`（as const + 守卫 + LABELS）
- AI：插件实例 `presales_assistant_ai`（@official-plugins/ai-text-generate，action `textGenerate`，stream）
  - 链路：`POST /api/presales/ai-context` 检索资料拼 context → 前端 `capabilityClient.callStream` 流式展示 → `POST /api/presales/records` 落库
  - context 检索：指定 docIds 时取对应资料；否则按问题 bigram 命中打分取 top 5（`server/modules/presales/doc-rank.ts`）
  - 产品线与报价规则（用户定的业务口径）：非本产品线目前是 Grove Vision AI V2、reSpeaker Mic Array v2.0、reBot Arm B601-DM（不是 Jetson 产品线，用户 2026-11 修正时置 `in_product_line=false`；SenseCAP S2103 资料已按用户要求删除）；本线 published 只有 reComputer J4012 一条，其余为 draft 不参与检索。资料表用 `in_product_line` + `product_url` 表达，`renderDocForAi` 渲染成【产品线归属】【商品详情页】。AI 行为：非本产品线一句话告知且不展开/不报价；批量报价引导联系销售同事；单件询价给商详链接；任何情况不输出具体价格数字
  - 资料没有 SKU 列：`server/modules/presales/doc-sku.ts` 的 `pickPrimarySku` 按 `model` 在 `sku_products` 里匹配主 SKU（前缀匹配 + 排除定制/无电源/2TB 等变体词 + 优先 `product_stage='MP'`）；`PresalesDocService.attachSkus` 批量查目录（`ilike '${model}%'`，上限 500），`list` / `getById` / `findDocsForQuestion` 都走它。`PresalesDoc.sku` / `AiContextDoc.sku` 供前端展示，`renderDocForAi` 写【SKU】行，context 顶部加【SKU 使用规则】要求写成「产品名称（SKU 编号）」，没标注的产品禁止编造。实测 J4012 → 110110145；Grove Vision / reSpeaker / reBot Arm 在 SKU 目录无记录，sku 为 null

## PostgreSQL left() 截断中文文本报 22021 invalid_encoding_int

- 现象：记录列表接口 500，失败 SQL 形如 `left("content", 160)`，SQLSTATE 22021（report_invalid_encoding_int），SQL 中长度已是字面量
- 根因：在该平台库上用 `left()` / 子串函数在数据库侧截断含中文的 text 会触发编码校验失败，与驱动参数化无关
- 修复：不要在 SQL 里截断文本；select 完整字段后在应用层 `content.slice(0, 160)` 生成预览（`presales-record.service.ts`）

## 资料自动识别（上传资料 → 自动填模板字段）

- 接口：`POST /api/presales/docs/analyze`，`DocAnalyzerService`（`server/modules/presales/doc-analyzer.service.ts`）
- 链路：前端 dataloom 直传（不建 materials 记录）→ 后端 `rag/DocumentParserService.parse`（md/txt/csv 走 FileService.download，其余走 doc-parser 插件签名 URL）→ 插件 `presales_answer_generator` 的 `textGenerate` 流式输出 JSON → 归一化（category 白名单、长度/条数截断）
- 前端：`client/src/pages/Docs/DocAutoFill.tsx` 嵌入 DocFormDialog，识别后 `form.setValue` 回填，用户核对再保存
- 验证方式：`lark-cli apps +file-upload` 上传 md + `POST /api/presales/docs/analyze` 实测，字段抽取准确

## 附件 ZIP 解压全部报 bad CRC（compression method 被写成 store）

- 现象：`unzip` 报 bad CRC 且只解出 1-2 个文件；`python zipfile.read()` 全部 Bad CRC-32；中央目录可读
- 根因：条目 compression method 字段为 0（store），但数据实际是 raw deflate；实测 972KB 文件声明解压量 3MB，csize < usize 即为佐证
- 修复：按 local header 解析 `offset+30+nlen+elen` 取 `compress_size` 字节，`zlib.decompressobj(-15)` 解压，418/418 条目 CRC 校验通过（脚本见本轮对话）

## 合并版架构（RAG 能力并入）

- `server/modules` 业务模块：rag chat materials scoring faq eval models sku pages selection jetpack web-search（另有 presales/hello/view）
- web-search 由 ChatModule 导入使用，但仍需在 `server/app.module.ts` 注册，否则提交检查报「未注册的 Module」
- `client/src/pages` 新增：ChatPage MaterialsPage ScoringPage FaqPage EvalPage ModelsPage SkuPage（路由已在 app.tsx 挂载）
- capabilities 新增插件实例：`presales_answer_generator`、`presales_doc_parser`、`presales_web_reader`（版本已与平台已装插件对齐）
- `server/database/schema.ts` 与库 15 张表结构一致；`optimization_drafts` 代码版比库少 `_created_by`/`_updated_by` 两列，不影响写入
- 验证 schema 是否同步：`npx -y @lark-apaas/db-schema-sync@latest --output tmp/schema-from-db.ts --export-custom-types` 后做结构化（表+列）对比，别看整文件 diff（顺序不同会淹没真实差异）

## 轻定制工作台（/custom，L1 轻定制询盘）

- 来源：把 GitHub `JasmineAmors/Seeed-L1-customized-Assistant`（Windows 本地 Python 工作台）的能力并入本应用，只保留「选型查询 + 配件目录 + 定制项目 + 收藏」，不搬价格/库存/商城全量目录
- 表：`custom_accessory`（配件目录）、`custom_accessory_candidate`（抓取候选，items 为 jsonb）、`custom_project` + `custom_project_item`、`custom_favorite`；后端 `server/modules/custom/`（前缀 `api/custom`），前端 `client/src/pages/Custom/` 五个 Tab，请求层 `client/src/api/custom.ts`
- **关键认知**：官方商详页与用户手册里基本不写配件的 SKU 与购买链接，扫描结果只能当候选；SKU 必须由审核人在「待审核配件」补齐（审核条目已做成可编辑表单，approve 接口接受 items 覆盖）
- 自动补 SKU：`enrichWithCatalog` 用 `sku_products(product_category='accessory')` 做名称归一化包含匹配（去掉符号后互相包含，目标长度 ≥ 6、目录名长度 ≥ 8），实测 `AC Cloverleaf Power Cord - EU → 106990468`、`Mounting Bracket → 110991464`；名称差异大时宁可不补，避免错配
- 扫描来源优先级：`sku_products.wiki_url`（只有 3/140 条有值）→ 商详页实时抓的 PDF（manual/datasheet）→ 商品页；PDF 解析直接把公网 URL 传给 `presales_doc_parser.parseDocToMarkdown`，不需要先传存储
- 需求型检索（客户只说「需要带 RS485 的工业网关」）：中文 2-gram 匹配产品名会全空，必须走 `REQUIREMENT_HINTS` 需求词→英文术语映射 + `product_matrix_cell.value` ilike 命中产品列，再用 variants 里的 SKU 反查 `sku_products`；纯型号/SKU 查询不要走这条
- 候选 upsert 不能把已 approved 的记录重新打回 pending（重扫会覆盖审核结果），existing.status==='approved' 直接返回现有记录
- FAQ/资料类共享表不要在这里复用：轻定制数据独立成表，避免与资料库/一致性检查互相污染

## GitHub 源码归档

- 源码镜像仓库 `LrisCJ/presales-assistant`（private，main 分支）；本地临时副本在 `tmp/github-repo`，`tmp/` 已被 .gitignore 忽略
- 与妙搭内部 git（`miaoda-git.feishu.cn`）不联动：更新归档需 `lark-cli apps +export` 重新导出，排除 `.env`（含日志配置，惯例不入库）后提交推送；导出包含 `.agent-memory` / `.spark*`，与仓库既有结构一致，直接 rsync `--delete --exclude=.git/ --exclude=.env` 覆盖
- 推送踩坑（2026-12）：① 全局 git config 有 `remote.origin.url/push` 指向妙搭内部仓库，推 GitHub 必须 `GIT_CONFIG_GLOBAL=/dev/null` + 显式写 GitHub URL，否则会推到内部仓库并被拒；② 到 github.com 的 TLS 反复 `GnuTLS recv error (-110)`，单次成功率高但常需 2-4 次重试（后台任务 `http.version=HTTP/1.1` + postBuffer 加大）；③ fine-grained token 未勾选该仓库时 API 与 push 都返回 404 / `Write access to repository not granted`，不是仓库不存在；④ 远端 main 可能是本地没有的旧备份提交，用 `commit-tree -p FETCH_HEAD` 以远端为父重建提交再推，避免 force push 丢历史

## rds_ai.ai_embed 在运行时不可用 / 报 api_key is not provided

- 现象：知识库 embedding 全部失败，`embed-progress` 显示 done=0；日志只有 `Failed query` 加 SQL，不带 PG 错误码
- 根因：① 库只装了 `vector`，没有 `rds_ai` schema；② 用 `db-execute` 建完 `CREATE EXTENSION rds_ai CASCADE` 后，运行中的连接池仍未拿到 api_key，必须重启 server 进程（`pkill -f "npm run dev:server"`）才生效；③ 写语句里直接 `SET embedding = rds_ai.ai_embed(content)::vector` 在 Node 端会报 api_key is not provided
- 修复：`EmbeddingService.embedIds` 拆两步——先 `SELECT id, rds_ai.ai_embed(content)::text AS emb`，再 `UPDATE ... FROM (VALUES (id::uuid, emb::vector))`；不要在 UPDATE 内调用 ai_embed，也不要用 `left()` 在库侧截断中文

## 批量导入接口

- `POST /api/presales/docs/import`：≤8 份文件，服务端逐份 analyze 后建 draft，返回 imported/failed
- `POST /api/materials/import-batch`（≤30 项 items）/ `import-manifest`（清单 JSON 已上传，按 offset/limit 分批）：逐份 ingest 并异步 embedding
- lark-cli 批量上传要节流 0.4s 并在失败时重试；放进后台任务里连续调用会持续 401，前台分批（每批 ≤90 个）才稳定

## 资料列表 inProductLine 筛选（方案页关联产品只收本线）

- `GET /api/presales/docs` 支持 `inProductLine=true/false`：`DocListQuery` 加字段、`DocListQueryDto` 用 `@Transform` 把 `'true'/'false'` 转布尔（隐式转换会把 `'false'` 变成 true，必须显式判字符串）、`PresalesDocService.list` 加 `eq(presalesDoc.inProductLine, ...)`
- 方案生成页「关联产品」（`pages/Solution/index.tsx` 的 `useDocs`）传 `inProductLine: true`；Ask 页资料选择器保持全部资料不变
- 验收：S2103 删除后库内 total=33、本线 30、非本线 3（Grove Vision AI V2 / reSpeaker Mic Array v2.0 / reBot Arm B601-DM，均 published）

## 问答「生成很慢且回答不全」= 流式卡死到 300s 才结束

- 现象：Ask 页提一个问题等约 5 分钟，最后只出来半句话；用户以为模型没写全
- 定位：browser 日志里 `POST /api/presales/ai-context - 461ms`（检索不慢），`callStream start` 到 `end` 正好 300s、`chunkCount: 13`、result 停在句中 → 模型侧流停滞，前端 `for await` 无超时，把已收 chunk 当完整答案
- 修复：`streamAiAnswer` 改用 `nextChunkWithTimeout`（75s 无新 chunk 抛 `AnswerStreamStalledError`，带 partial），Ask / Solution 页 catch 后保留部分内容并提示「可重新生成」

## SKU 命中时上下文收敛 + 规格意图补词

- `buildAiContext` 在 SKU/型号命中、非选型意图、未手选 docIds 时用 `narrowDocsByProducts` 只保留该产品资料（本例上下文 10.5KB/5 条 → 4.7KB/1 条）
- `SPEC_INTENT_PATTERN` 补 `网卡|无线|蓝牙|wifi|wi-fi|wlan|驱动|driver`；`ProductSpecService.pickLines` 无命中不再回退前 12 行，且过滤 `NOISE_LABEL_PATTERN`（USHSCODE / HS Code / UPC / EAN 等编码行）

## 能力型选型问题答成「本团队无对应产品」（本线资料被检索丢弃）

- 现象：问「可以同时实现 asr/vl 和意图识别、速度不能太慢，有推荐的盒子吗」，方案生成结论是「本团队产品线内无对应产品可推荐」，只拿 Grove Vision/reSpeaker 做对比表
- 根因：`doc-rank.ts` 的 `rankDocsByQuestion` 只保留 bigram 字面命中的资料；本线 J4012 资料里没有 ASR/VL/意图识别这类词，score=0 被整段丢掉，AI 上下文里根本没有本线产品（非本线资料因「视觉」「语音」字面重合反而进来了）
- 修复：`PresalesDocService.rankWithInLineFirst` —— 本线资料保底进上下文（最多 3 条，bigram 命中优先，其余按更新时间），非本线排在其后补位；实测同一问题 ai-context 首条变为 reComputer J4012（SKU 110110145）

## 产品参数对比矩阵（客户问「有没有 WiFi / 能不能 4G、5G」的依据）

- 矩阵按 Jetson 模组名找整机：客户说「Orin Nano Super 系列整机」时问题里没有 Jd{4} 型号 token，`buildContext` 的 needles 只有资料库型号名，会拿 J4011/J4012 冒充；`matchByModule` 按整机表「搭配模组」cell（值形如 `Orin Nano 4GB/8GB`）+ 系列词（super/industrial/classic/mini）过滤，且问题无具体型号 token 时优先于资料库型号命中。刀点：needle 必须先 `normalizeMatchText`，否则 'orin nano' 含空格匹配不到 `orinnano4gb8gb`
- 非本产品线资料不渲染参数：`renderDocForAi` 对 `inProductLine=false` 只给名称/型号/分类/归属/链接（不进简介、核心能力、技术参数、FAQ），否则 AI 虽被要求不展开也会照䂍参数

- 数据：《Jetson 产品参数对比》xlsx 三张 sheet（整机/载板/模组）→ `product_matrix_model`（列=产品系列，`variants` 存该列全部 `[SKU]名称`；J4011/J4012 同列是原表结构，靠 variants 匹配）、`product_matrix_param`（键全集，含全无值的键）、`product_matrix_cell`（仅有值的单元格）；价格行不导入
- 语义：表中无值（`-`/空）即不具备，`ParamMatrixService.buildContext` 把选中参数组整组渲染，无值写「表中未标注（视为不具备）」；参数组按问句关键词选（Network/Interface/Storage），默认网络+接口
- 匹配：搜索与注入统一用 `shared/text-match.ts` 的 `normalizeMatchText`（去空格/连字符/括号），否则 WiFi 匹配不到 Wi-Fi/BT；前端 `/params` 页列头在命中变体时显示变体名 + 「系列：xxx」
- 测试经验：antd 固定列会重复渲染表头，断言列数量别数 th，用页面汇总文案；受控 Input 外部清空不稳定，页面上提供了「清除搜索」按钮

## 方案/选型候选池 = 参数对比表目录（不是资料库）

- 资料库 published 只有几条，不足支撑推荐；`ParamMatrixService.buildCatalogContext` 输出【可选产品目录】：整机/载板/模组全部产品系列一行摘要（搭配模组、Wi-Fi/蓝牙、4G/5G 分键、以太网、USB、扩展接口，无值写「无」），上限 9000 字符保证 26 个整机系列全进上下文
- 触发：方案页 `POST /api/presales/ai-context` 带 `mode: 'solution'`（`AiContextRequest.mode`）；问答页不带，仍靠 `RECOMMEND_INTENT_PATTERN`。推荐意图下 `buildAiContext` 把资料收敛到 `inProductLine === true`，避免非本线资料占上下文
- 提示词 `presales_assistant_ai`【产品推荐规则】一.2 已改为：候选来自资料 + 【可选产品目录】，优先目录；目录「无」或未出现即不具备；目录未覆盖的细节写「需向客户确认」
- 未解决：目录只有搭配模组与接口，没有 TOPS 数值（整机表无 AI Performance 键），算力需靠模组型号或资料补

## 链接/商详页三块原文：Specification / Part List / Documents

- `server/modules/sku/product-spec.service.ts` 已重写为页面解析中心：`loadPage(url)` 缓存 6h（失败 60s），解析 `#specification`（多型号对比表，header 首格为空，按产品名 normalize 后匹配列；cells=2 的行说明值跨列，直接取第 2 格）、`#part-list`（item × qty）、`#documents`（文件链接 → datasheet/model/manual/other，stp/step/dxf 归 model）；单单元格行是分组标题（Carrier Board / I/O），用于同表重复 label 消歧（`Carrier Board / Power`）
- 组合行规则：无 header 的 3 格行（`I/O / USB / 4x USB...`）→ label 取前 n-1 格、value 取最后一格，否则 value 会把 label 重复一遍
- ProductContextService 渲染【商详页规格】【出货清单】【可用文档】；链接产品不在 SKU 目录时走 `buildFromLinkPage` 仍给这三块（固件除外），且 `ProductContextResult.linkResolved/!matched` 时：不注入参数矩阵、资料库按链接产品名收敛（`narrowDocsByName`，通常为空）
- 坑：矩阵按问题里的 "J3011" token 会命中 classic J3010/J3011 列（1 个网口、无 SIM），与 Super J3011（2 个网口、Nano SIM）冲突；`buildAiContext` 现仅在 `product.matched` 时按产品全名/SKU 匹配矩阵，否则传 question
- 短名取标题第一段，但 < 8 字符时改用 URL slug（Grove 页标题首段只有 "Grove"）
- 验证：Super J3011 链接问 TOPS/网口/4G/SIM/适配器 → 67 TOPS / 2x RJ45 / mini-PCIe LTE / 1x Nano SIM / 12-19V 5525；问出货 → Part List 六项无 WiFi 模块、128GB NVMe；问资料 → .stp / user_manual.pdf / Schematic SCH_PDF

## 图纸/开发资料查找（客户只给系列名：reComputer J401、A205）

- 现象：问「原理图有吗？Jetson orin nx 载板 reComputer J401 A205」时上下文无载板资料、products 为空——`matchForProducts` 依赖产品识别，而客户给的是载板名/系列名，不是 SKU 或资料库型号
- 修复：`board-library.ts` 新增 `extractBoardTokens`（`reComputer J40x` / `\b[JA]\d{3,4}\b`），`BoardLibraryService.matchFromQuestion` 直接在 board 名上匹配；新增 `doc-finder.service.ts` 汇总型号（查 `sku_products` 按 token，排除配件/定制）+ 商详 documents + 仓库文件
- 关键坑：A205 仓库里**没有** Schematic，必须显式说“无”，否则 AI 会含糊；`renderBoardLibraryContext` 现在给每个载板输出分类概览（原理图 3 / PCB 1 / 3D 1 / 数据表 20 / 手册 无）
- 关键坑2：模型不会主动抄上下文里的商详链接（即使指令明写）。改用结构化输出：`AiContextResponse.docLinks` + Ask 页 `DocLinkPanel` 卡片，链接一定可见，不依赖模型
- 未确认 SKU 时数据表别写“无专属文件”，按文件名含载板型号（j401）优先列出

## 回答结构：先结论后分析

- 规则常量 `ANSWER_STRUCTURE_RULE`（`presales-doc.service.ts`），作为 context 首段注入，问答 / 方案两种模式都生效；没有改插件 prompt（改 prompt 只能 formValue 全文替换，有覆盖丢内容风险）
- 坑：context 首项恒非空会让原有「无资料就 400」失效，所以改成先算 `productContext` 判空报错，非空后再拼结构规则
- 验证：问 J4012 千兆网口 → 首段「1 个」+ 依据在后；选型问题 → 首段首选型号 + 一句原因，之后才展开候选对比（E2E 2/2）

## 待审核资料（链接产品未收录 → 人工审核入库）

- 表 `presales_link_candidate`（`product_url` 唯一，spec_lines/part_lines/doc_lines 存抓到的页面原文，status: pending/approved/rejected，hit_count 累计被问次数）。导航 `/review`（「待审核资料」），接口 `GET link-candidates`、`GET link-candidates/summary`、`POST :id/approve`、`POST :id/reject`
- 判「未收录」的口径是**资料库有没有该产品资料**（`presales_doc.product_url` 相等，或 name/model ilike 产品名前 30 字），不是 sku_products 有没有 SKU——J601 在 SKU 目录里有 E26073101，但资料库无资料，按 SKU 判会直接跳过登记
- 引擎位置：`PresalesDocService.buildAiContext` 拿到 `ProductContextResult.linkSnapshot` 后判断覆盖 → 未覆盖则调 `LinkCandidateService.record` 并插入【未收录产品作答规则】；`ProductContextService` 自己不再持有候选服务
- **循环依赖坑**：让 LinkCandidateService 依赖 PresalesDocService（approve 复用 create）会成环（DocService → ProductContext → LinkCandidate → DocService），启动直接 `ReferenceError: Cannot access 'LinkCandidateService' before initialization`，forwardRef 也救不了；正解是候选服务自己 `insert(presalesDoc)`，不再依赖 DocService
- 驳回的候选仍允许「通过并入库」（审核人可改判），只有 approved 的禁止再审
- 验证：J601 链接提问 → 上下文含【未收录产品作答规则】且登记 pending（29 规格/7 出货/6 文档）；approve 后候选 approved + 资料 published(edge_ai)，同链接再问不再提示未入库、hit_count 不再增长

## 问题里带商详页链接 → 解析产品并按 SKU 走固件/文档链路

- 链接识别要兼容两种路径：`/xxx-p-123.html`，以及 **不带产品编号的** `/reComputer-J601-Carrier-Board-for-...-T4000.html`（`isProductPath` 判最后一段，`.html` 结尾且 slug 不在 about/contact/cart/blog 等站点功能页黑名单内），否则后一类链接整条被当普通文本跳过
- 验证：J601 链接 → SKU E26073101（字母 SKU 也支持）、规格含 `RJ45：4x 10G Ethernet`；该页 PoE 出现 0 次，即无 PoE 端口
- 链接形态容错：`PRODUCT_PATH_PATTERN` 改为 `/-p-\d+(?:\.html?[a-z]{0,3})?$/i`，抓取前 `normalizeProductUrl` 把 `-p-123.htmlz` / `-p-123` 收敛成 `.html`——客户常把链接结尾多复制字符（如 `.htmlz`），原正则只认 `.htm`/`.html` 时整条链接被静默忽略，表现为“为什么链接没被解析”
- `narrowDocsByProducts` 命中产品但资料库无该产品资料时**不再回落成全部检索结果**（原先会回退 `docs`，导致问 J3011 时把 J4012 的完整参数灌进上下文，有答错型号风险）；留空后靠商详页规格 + 参数矩阵回答，实测上下文 11.9KB → 6.5KB

- `server/modules/sku/product-link.service.ts`：`extractUrls`（rag/link-extractor，能切「链接紧跟中文」）+ 只认 seeedstudio.com / .com.cn / seeed.cc 且路径 `-p-\d+\.html` 的商详页；`fetchPageHtml` 抓页 → JSON-LD `Product` 的 `sku`/`name`（Super J3011 页 sku=114110312，name 是长标题）→ 短名按 ` - `/` | ` 切第一段 → 兜底 URL slug
- `ProductContextService.build` 先解析链接：有链接时只按 `SkuService.findBySku(link.sku)` → `findProductByName(link.productName)`（精确，或以该名开头且唯一）匹配，**不再走 `resolveByModelName`**——否则问题里 URL 的 "J3011" 会被模糊匹配成 reComputer Industrial J3011-Primech AI，答错型号
- 上下文写【链接识别】；链接打不开或 SKU 目录未收录时写【链接状态】，并要求不得用同系列其它型号替代
- 验证：问 `.../reComputer-Super-J3011-p-6444.html预装的什么系统` → 识别 SKU 114110312、JetPack 6.2 / L4T 36.4.3 / 2025-05-22

## 产品推荐边界（只推荐本产品线 + 给最接近候选）

- 提示词章节【产品推荐规则】（在 `presales_assistant_ai` prompt，优先级仅次于产品线与报价规则）：只推本团队产品线；客户规格无完全对应时给 2-4 个最接近候选，逐条列满足/不满足并给拉齐差距的路径；不用「没有完全符合的产品」结案；客户条件不完整时主动补供电/尺寸/温度/防护/接口等确认维度
- 插件无 form actions，改 prompt 只能走 `plugin_instance` UPDATE + requirementsSummary，不能在 requirementsSummary 里随口描述，要给出将逐字写入的 prompt 全文（已验证生效，返回的 formValue.prompt 与输入一致）
- 候选宽度：`presales-doc.service.ts` 的 `RECOMMEND_INTENT_PATTERN` 命中时资料取 8 条（默认 5）；资料库目前只有 5 条 published（4 条本线），候选池取决于资料维护量，不是检索逻辑
- 不在选型时注入 sku_products 目录：342 条型号无参数，注入后 AI 会无依据断言满足性，宁愿候选少也不编参数

## 问答入口合并（/chat 唯一入口）

- `/ask` 已退役：`app.tsx` 用 `<Navigate to="/chat" replace />`，导航移除「售前问答」，`pages/Ask/` 整目录删除；Dashboard / Records / Review 的问答入口全部改 `/chat`，记录详情「继续提问」跳 `/chat?record=<id>`
- 后端：`ChatModule` imports `PresalesModule`（后者导出 `PresalesDocService`，不反向依赖，无环）。`ChatService.answerIndependent` 在 FAQ / 策略 / JetPack-wiki 三处提前返回之后调用 `buildAiContext(question)`，把售前深度上下文（商详规格、参数矩阵、载板仓库、配件兼容、JetPack↔Ubuntu）追加到 `buildAnswerPrompt` 的 userContent（截 16000 字符）；失败只 warn 不阻断，三个提前返回分支不带深度上下文（docLinks / presalesDocs 为空数组）
- 契约：`ChatResponse` 新增必填 `docLinks` / `presalesDocs`，`ChatRequest` 新增 `historyText`（从记录继续提问，≤4000）；所有 return 分支都必须带这两个字段
- 前端：`components/chat/AnswerActions.tsx`（保存记录 / 生成方案 `?question=` / 收录 FAQ）、`DocLinkPanel.tsx`；`SolutionPanel` 新增 `initialQuestion` 预填
- 效果：合并前「reComputer J4012 有哪些网口」答「资料未提及」，合并后首段直接给「1 个千兆网口」并附商详页 + 矩阵双依据；图纸问题返回 GitHub 原理图链接与 docLinks 面板（E2E 6/6）
- 清理提醒：ChatPage 仍用 `styles/app.css` 的 chat-* 类，新增动作区用 tailwind token，两种样式并存属现状

## 问答沉淀 FAQ（/chat → FAQ 库）

- `/chat` 回答下 `AnswerActions` 的「收录 FAQ」复用 `FaqFormDialog`（mode=create，预填本次问题与回答，keywords 由 `utils/faq-keywords.ts` 的 `suggestKeywords` 生成），提交走 `POST /api/faq`，落 `faq_items` 状态 pending 等审核
- `FaqService.create` 按标准问题精确匹配：已存在则覆盖 answer/keywords 并退回 pending、清空审核字段，避免 FAQ 库重复条目（前端提示文案因此写「已更新到 FAQ 库」）
- FAQ 弹窗用的是全局 class（`styles/app.css` 的 `modal-overlay` / `btn`），在 shadcn 页面里可直接复用，不要改成 Dialog

## SKU 识别 + 出厂固件 + 商详文档（售前问答链路）

- 数据来源：《Jetson 固件信息看板》xlsx → `flash_configs`（SKU-固件关系 250 行 + JP5.1.3 及以前 124 行，共 374 条 / 123 SKU，扩列 `l4t_version`/`branch`/`current_status`/`take_type`）；`sku_products` 需补插表格中缺失 SKU（现 342 条，其中 67 个无 product_url）
- 链路：`server/modules/presales/product-context.service.ts` 识别问题里的 SKU（9-11 位数字，`SkuService.resolveProducts`）或型号，向 ai-context 注入【SKU 识别】【商详页】【Wiki】【可用文档】【出厂固件】；文档类问题才触发 `ProductDocService.loadFor`（抓商详 + Wiki，结果缓存进 `sku_products.documents/wiki_url`）
- 坑：`flash_configs.image_date` 倒序在 PG 默认 NULLS FIRST，必须写 `orderBy(sql\`image_date desc nulls last\`)`，否则 JP5 空日期旧固件会盖住最新固件
- 提示词：在插件实例 `presales_assistant_ai` 的 `formValue.prompt`（ai-text-generate 无 form actions，只能走 `requirementsSummary` 更新，不能提交 formValue）
- 前端：产品识别与动作区由 `/chat` 的 `AnswerActions` 承担；回答不含 SKU 时 `ChatService.ensureProductSignature` 兜底前置「产品：xxx（SKU yyy）」
- 规格类提问（供电/接口/尺寸/温度…）：`product-spec.service.ts` 抓商详页正文，按问题关键词 + 规格标签同义词（供电→power 等）挑规格表行注入【商详页规格】，否则会拿资料库里其它型号的参数冒充；页面抓不到时写【商详页状态】禁止给失效链接，标题与产品名无共同英文词时提示可能指错型号
- seeedstudio.com 商详页：默认无 UA / 普通 UA 的 fetch 会被 Cloudflare 挡成 403「Just a moment」，必须带浏览器 UA（`page-fetch.ts` 统一处理，15s 超时、3MB 上限）

## 售前知识卡片（presales_knowledge_card）：官方核对后的结构化参数注入

- 表：category（power/carrier_map/series/soc/accessory）/ title / keywords[] / applies_to[] / content(md) / priority / status，唯一索引 (category,title)
- 匹配：`knowledge-card.ts` 的 `rankKnowledgeCards` = applies_to 命中 +5、keywords 命中每个 +1（上限 3）、类别意图 +2；取前 2 且第二张需达最高分 70%，总长 ≤4500；注入在 `product.text` 之后（避免 20000 字符截断把卡片切掉）
- 服务 `KnowledgeCardService` 缓存 5 分钟；新增知识改表即可，不用改代码
- 已覆盖：DC 接口/适配器（全线 DC5525，19V/4.74A 是适配器额定不是板子上限）、载板→整机 SKU 与同载板参数共享、Super/Classic/Mini 差异、Jetson SoC 能力（TOPS/CAN FD/PCIe/CSI）、配件兼容（SSD/WiFi/4G/GMSL2/TPM）
- 配套 `REASONING_RULES`（context 首段，9 条）：资料未列出≠不支持、适配器额定≠板子上限、Super 与非 Super 不混用、同载板可共享、X30=XT30、缺型号先澄清、无资料给替代路径、图片转人工、知识卡片同为已验证依据

## 非 Super 机型被引到 Super Wiki（q61/q72 类幻觉）

- 现象：110110145（J4012，产品名含 "Super Mode NOT Supported"）回答「可刷 JetPack 6.2」，引用 recomputer_jetson_super_getting_started
- 根因：`jetpack-flash.service.ts` 的 buildCandidates 用产品名 token 打分，"Super" 出现在 "Super Mode NOT Supported" 里被当成系列词，Super wiki 正文又含 J4012 型号 token，于是 modelHit 通过
- 修复：`productSupportsSuper()` 先判 `not support` 语境再看 super/mini；buildCandidates 与 findFlashPage 都跳过 `/super/i` 的 URL；`pickWikiUrl` 同规则；wiki 未列版本时答案改「暂未确认/需向技术支持确认」（不再写「不能」），置信度 medium
- 验证：同问题改为引用商详页+出厂固件，答「预装 5.1.3，能否烧 6.2 需确认」，不再出现 Super wiki

## 置信度与依据数关联

- `ChatService.calibrateByEvidence`：售前上下文非空时追加一条 evidence「售前知识卡片 / 商详页规格」，none → low、清掉 no-kb-data guardrail；high 且依据 <3 → medium；只降不升
- 注意：模型会把「判定规则」段落抄进答案并自评「无已验证数据」，导致 answerIndicatesNoEvidence 把 confidence 压成 none —— 靠 evidence 兜底比改 prompt 稳定

## E2E 连续提问后 401 / about:blank

- 现象：同一次 E2E 里第 3 条以后 `/api/chat` 返回 401、页面跳 about:blank，文案「未登录」在代码里搜不到（平台层）
- 判断：前序请求 201 且同账号其他页面正常 → 测试会话登录态失效，不是业务缺陷；改用 api_request 在接口层补齐断言
- 黄金用例：`golden_qa` 单轮 `MAX_RUN_CASES=20`，新增用例必须 enabled=false，否则按 createdAt 排序会把原有 20 条挤出执行范围

## 103 条真实客户问题批量回归（评估资料覆盖用）

- 做法：临时在 `eval.controller` 加 `POST api/eval/doc-batch`（不传 questions 读 `tmp/questions.json`）+ `GET :runId` 看进度，服务端逐条调 `ChatService.answer` 写 `tmp/doc-batch/<runId>.jsonl`，跑完 `git checkout` 掉临时接口；103 条约 11 分钟（6.6s/条）
- 结论（2026-12-06 重跑）：完整作答 33→40、无答案 54→37、部分作答 21；82 条正文引用「售前知识卡片」，改善集中在 DC5525/XT30/载板电流口径/Ubuntu 版本/摄像头推荐
- 仍缺的缺口类型：板级最大输入电流、USB 供电电流、HUB 芯片、RS485 电平、PCIe 卡槽、网口时间戳/PTP、外壳可拆性、配件 SKU（英规插头/DC5521 线/诱骗器）、3D/STEP 与散热器模型
- 需注意：`q96` 选型类未按【产品推荐规则】给最接近候选；`q35/q38/q64/q70/q86` 比上一轮更保守（疑似检索未命中而非数据缺失）；63 条正文仍写「总体：无已验证数据」（其中 9 条与结构化 high/medium 矛盾）

## 第二轮 P0 修复（作答口径 / 置信度 / 选型映射）

- 回归根因：`REASONING_RULES` 第 1 条把「资料未列出≠不支持」写成无条件免责，模型把商详页清单里已明确的事（Type-C 仅 Device Mode、出厂清单无 ROS2）也说成「未明确」→ 改为分级口径：商详页 Specification / 出货清单 / 参数对比表属穷举清单，未列出即不具备、可直接否定；只有教程 / Wiki / FAQ 非穷举资料才写「需确认」
- 新增规则：选型先用 SoC 卡片定位模组再用「搭配模组」映射整机（q96）；数量型能力（N 路控制 / N 个接口）直接数通道数（q70）
- 参数矩阵注入：`GROUP_INTENTS` 的 interface 组补 信号/控制/继电器/扩展板/转接，新增 power 组；否则「8 路信号控制」选不中参数组，矩阵不注入
- 置信度：`applyAnswerSections` 原本在 `calibrateByEvidence` 之前，正文写「无已验证数据」而结构化字段是 low/high → 校准前移到分段前，并把正文置信度段统一压成一行「总体：高/中/低」（prompt 规则 12 同步改），判定规则不进正文
- 数据：SoC 知识卡片补 CPU 核心列（Orin Nano 6 / NX 8GB 6 / NX 16GB 8 / AGX Orin 12 核）；卡片里 AGX Orin 的 GPU 核心数（6144/9216）与 NVIDIA 官方（1792/2048 CUDA）不一致，待用户确认后再改
- 验证：11 条重跑，q38/q64/q70/q86/q96 从「未明确」恢复为明确结论（q96 首选 J4011 + 逐项满足），置信度与正文一致；q102/q105 仍低（数据缺口）

## 知识卡片：官方规格速查（model_spec）

- 新卡片「整机官方规格速查（算力 / 接口 / 扩展 / 供电）」：逐条摘自 Seeed 商详页 Specification，覆盖 10 个整机 SKU（102110839 / 110110146 / 110110144 / 110110145 / 114110313 / 100029661 / 110110191 / 114993551 / 100026552 / 100076722）的模组、算力、CPU/GPU、内存/存储、接口、供电、尺寸
- 卡片排序：`knowledge-card.ts` 的 `scoreCard` 增加「问题里出现该卡 applies_to 中的完整 6 位以上 SKU → +4」，让精确 SKU 卡片优先于泛类别卡（否则载板映射、DC 电源卡总压过它）
- applies_to 只放真实 SKU + J3010/J4011/J4012，避免 Super/Mini 这类泛词把卡片僵到所有问题
- 抓到页面但读不到（429）：100060965 AGX Thor、100003716 Classic J5012、114110312 Super J3011；RK 平台（100052518 / 100086238）无规格段 → 这几条归「需产品确认」
- 数据勘误：SoC 卡 GPU 核心数已按 NVIDIA 官方修正（Orin NX 16GB 1024 CUDA、AGX Orin 32GB 1792、64GB 2048），并补充 CPU 核心列

## 真实提问集回归（飞书《陈佳怡与曹佳会话提问整理》39 条）

- 用法：直接读飞书文档 `lark-cli docs +fetch --doc <docx URL>`，按 6 类（系统固件 / 电源散热 / 接口扩展 / 摄像头 / 选型对比 / 资料协同）抽 39 条，用临时 `POST /api/eval/real-batch`（并发 3）跑，结果落 `tmp/real-batch/*.jsonl`；用完必须 revert 临时接口
- 首轮基线：高 10 / 中 11 / 低 18，平均 6s；低置信度里多数是「资料未提及需确认」，但 high 里出现 2 条硬错答 → **校准只降不升，救不了错答，必须靠数据/匹配修正**
- 三类高频根因：① 产品识别被载板 SKU 抢走（「Super J4012」→ Carrier Board）；② 矩阵按模组匹配时 GMSL 机型排前（「AGX Orin 64G 套件」→ Robotics J5011，2 个 M.2）；③ 知识卡片超过 ~2500 字会被 4500 字预算挤出（表现为「明明有卡片却答资料未提及」）
- 数据脏点：`sku_products` 曾有一条 8 位 SKU `11411034`（截断的 114110314），`flash_configs` 同 SKU 也有 8 位重复行，会让上下文出现〈【SKU 识别】11411034〉并被模型照抄

## 开发指南与源码入口（客户问「有源码吗 / 有教程吗」）

- 卡片 category `doc_guide`「开发指南与源码入口（Orin Nano Super Kit / Super J401 NX / 刷机）」：两份飞书 wiki 开发指南（16 章，Orin Nano Super Kit 与 reComputer-Super-J401-NX-Bundle）+ 各自配套 GitHub 源码 + JetPack 烧录 wiki 通用教程
- 两份指南正文可用 `lark-cli docs +fetch` 直接读（无需密码），章节以 sub-page-list 形式返回；访问密码是给客户看页面用的，不写进 MEMORY
- 触发靠 keywords（源码/教程/指南/刷机/烧录/bsp/sdk…）+ applies_to（Orin Nano / J401 / J4012 / 1101xxxx / 1141103xx / 套件），客户口语问法基本都能命中
- 实测三类问题都命中该卡片：官方套件源码、Super J401 NX 教程、刷机教程（后两者置信度高）

## 问答图片识别（客户发板卡照片 / 报错截图提问）

- 插件实例 `presales_image_recognizer`（`@official-plugins/ai-image-understanding`，action `imageUnderstanding`，stream，formValue.prompt 固定为六段式识别：主体/丝印型号/接口数量/报错原文/接线供电/不确定项）
- get_plugin_ai_json 对新建实例长期报 `AIListCapabilities exec cmd via file failed`；取 action 与 IO schema 改读 `node_modules/@official-plugins/ai-image-understanding/manifest.json`
- 前端 `client/src/lib/image-recognition.ts`：dataloom 上传 → `images: [JSON.stringify(uploadData)]`（插件 readme 明确支持该形式，不接受 blob URL）→ 逐 chunk 取 `content`，60s 无 chunk 抛超时
- 服务端：`ChatRequest.image = { url, description }`（DTO 需 `@ValidateNested` + `@Type`）；识别结果拼进 `searchQuestion` 用于 SKU/型号与售前上下文检索，`userContent` 末尾注入【客户提供图片的识别结果】+ 图片作答规则；无资料回退时把识别结果放答案开头
- 旧的「客户发图片无法查看，请补型号或转人工」规则（`presales-doc.service.ts` REASONING_RULES 第 8 条）已改写为按识别结果作答
- 验证边界：插件用公网图片 URL 走 `/api/capability/presales_image_recognizer` 实测通过（正确数出 RJ45×2 / USB-A×4）；`/api/chat` 带 image.description 能识别 J4012（SKU 110110145）并答「1 网口、不支持 4G」；浏览器内上传路径未做 E2E（上传类用例不派 E2E）

## 资料中心合并入口（原技术资料 / 待审核 / 一致性 / 材料 / 开源资料）

- `/knowledge` 是唯一资料入口：`pages/Knowledge/index.tsx` 只做 Tab 壳（NavLink + `<Outlet/>`），子路由 knowledge/docs|review|consistency|materials|library 直接复用原页面组件；顶层旧路径全部 `<Navigate replace>` 到对应 Tab，`/docs/:id` 详情保留在根路由
- 这样合并无需给子页面加 embedded 属性，子页面自带页头保留；壳层只放一排 Tab + 「资料自动学习」条，避免双层大标题

## FAQ 缺失自动补充（资料库自动学习）

- `PresalesConsistencyService.checkOneFaq` 现在同时产出 conflicts 与 missing：`FAQ_SYSTEM_PROMPT` 要求 missing 只在「资料库完全没有该参数」时给出，`value` 必须逐字出现在 FAQ 原文
- `applyFaqMissing`：值回查 FAQ 原文 → 任一匹配资料 `hasSpecParam` 命中即跳过（交给冲突检测）→ 追加 `参数名：值` 到同产品资料（published 优先），一次 update；issue 写 `kind=missing, status=auto_filled, origin=faq, source_label='faq'`
- 操作人必须从入口透传：`checkFaq(faqId, userId)` / `checkFaqBulk(userId)`；`operator` 为空时不改资料（避免审计列写空）
- `CONSISTENCY_SOURCE_TYPES` 新增 `'faq'`（标签「FAQ 回答」）：不扩展时 `mapIssue` 会把 sourceLabel='faq' 兜成 `sheet`，页面显示成「商详页」
- 实测：造一条含「抗冲击：10G @ 11ms」的 FAQ → 创建即自动补进 Super J4012 资料并留 issue；二次检测补了新参数「跌落测试」但不重复「抗冲击」（按参数名幂等）
- 自测清理顺序：PATCH `/api/presales/docs/:id` 传回原 specs（去掉追加行）→ DELETE `/api/faq/:id` → `lark-cli apps +db-execute` 按 faq_id 删 issue 行（issue 无删除接口）

## 产品中心（/catalog）：型号 / SKU / 参数合并入口 + 对账补充

- 与资料中心同一做法：`pages/Catalog/index.tsx` 只做 Tab 壳（NavLink + Outlet），子路由 catalog/sku|models|params|audit 复用原页面；顶层 `/sku` `/models` `/params` 全部 Navigate 到对应 Tab，导航从三项收成「产品中心」一项
- 对账口径（server/modules/catalog/catalog.service.ts，表 product_model_candidate）：
  - matrix_only：`product_matrix_model.skus` 里的 SKU 不在 `sku_products`（可扫描进候选后入库）
  - sku_only：SKU 目录整机/载板型号在矩阵**完全没有同型号 token**（`/\b(?:J|A|X)\d{3,4}[A-Z]?\b/`）的列；必须排除 accessory 与「定制|odm|烧录|订单|项目」，否则 200+ 条客户定制变体灌满清单
  - relation_pending：model_relations 待审条目
- 候选识别：doc 用 `presales_doc.model`；FAQ 用型号正则 `(?:re|Re)[A-Za-z]+...[\s-][A-Z]{1,2}\d{3,4}` 与 SKU 正则 `(?:1\d{8}|[A-Z]{1,2}\d{8,10})`（限 9 位数字避免抓到电话/订单号）；matrix 用变体 SKU
- 误报坑：若只用「名称互相包含」判已收录，`reComputer J4011 / J4012`、`reServer J3011`（目录里是 reServer Industrial J3011）会被当新型号；必须加 token 全命中判定（`isKnown`）
- `updatedCandidates` 曾写成 `values.length - existingKeys.size`，首次扫描会误报为 N（应为 filter existingKeys 的数量）
- 入库：SKU 必填（表 sku NOT NULL unique），upsert `sku_products`（product_category='whole'）；自测用 J9999 测试资料的候选 + sku 999999999，验完 DELETE 掉 SKU 行

## 轻定制与参考工作台的差异补齐（2026-12）

- 参考工具：GitHub `JasmineAmors/Seeed-L1-customized-Assistant`（本地 Python 工作台），README 的「拿到客户需求后怎么用」一节即功能全集：搜索/报价快照/箱内清单/配件多条件筛选/浏览历史/快捷收藏/定制项目标签/开发者编辑与目录更新/AI 对话
- 本轮已补：商品页 JSON-LD `offers` 价格与币种（`PageSnapshot.price` / `fetchedAt`，`CustomProduct.price` / `priceFetchedAt`）；查询词进 URL + sessionStorage 最近 5 条历史（`hooks/use-query-history.ts`）；卡片多选跨查询保留并按批 `addItems`；轻定制顶部快捷收藏浮层；产品卡「问 AI」跳 `/chat?q=` 只预填不发送
- 未补（判断为已有等价或不适用）：产品编辑、目录差异更新（已有产品中心对账与 Catalog 扫描）、内部资料导入（已有资料中心）、多语言切换；价格只做快照展示，不做报价计算
- 坑：`PageSnapshot` 新增必填字段后，所有手工构造失败快照的位置（`product-context.service.ts` 的 catch 分支）都要补 `price/fetchedAt`，否则 type:check 直接失败
- 坑：勾选状态若随搜索清空，客户逐个搜两个 SKU 时无法批量加入项目；改为 `Record<sku, CustomProduct>` 保存对象，搜索不清空

## 轻定制选型结果按系列优先排序

- 需求：结果优先展示 reComputer 六个正式系列（super → mini → robotics → industrial → rugged → classic），其余型号与配件靠后
- 判定只认「reComputer <系列>」官方命名（`server/modules/custom/custom-series.ts` 的 `recomputer[\s_-]+(...)`），否则 `110110145` 名字里的「Super Mode NOT Supported」、J3011 的「Support Super Mode」会被误判成 Super 系列
- 坑：只在内存里排序不够——`findProducts` 的 SQL `limit` 先把候选截掉，Super/Mini 系列根本进不来；必须在 orderBy 首位加 SQL CASE（`SERIES_ORDER_SQL`）再 limit，内存排序只作兜底
- 配件（product_category='accessory'）在 SQL CASE 里给最高 rank，避免名字带系列词的配件插到整机前面
