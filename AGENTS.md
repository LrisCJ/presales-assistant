# 售前技术支持助手

## 应用概览

面向深圳矽递科技 PMD-AI Robotics 售前技术支持团队：维护机器人/边缘 AI 产品技术资料，用 AI 基于资料回答客户技术问题、把客户需求转成技术方案，并留存问答与方案记录供团队复用。唯一问答入口是「智能问答」`/chat`（原 `/ask` 售前问答已并入并重定向到 `/chat`）：答案下方直接提供「保存记录 / 生成方案 / 收录 FAQ」动作与资料链接面板。资料的维护入口统一在「资料中心」`/knowledge`；型号、SKU 与参数数据统一在「产品中心」`/catalog`。

## 轻定制工作台（/custom）

面向 L1 轻定制询盘：销售或项目经理拿到客户需求后，先确认具体型号与箱内清单，再核对可选配外设（含 SKU、商品链接、官方来源），最后把产品与配件归入同一个「定制项目」并记录客户特殊定制说明。

- 数据表：`custom_accessory`（配件目录：host_model / host_sku / name / sku / product_url / item_type / category / interface_note / spec_note / applicable_note / source_url）、`custom_accessory_candidate`（抓取候选：source_kind / source_url / items JSON / status）、`custom_project` + `custom_project_item`（项目与条目）、`custom_favorite`（按用户收藏）
- 后端：`server/modules/custom/`，接口前缀 `api/custom`。`CustomSearchService` 组装产品卡（复用 `ProductSpecService.loadPage` / `specsFor` 取规格、箱内清单与文档）；`CustomAccessoryService.scan` 抓 wiki / 手册 PDF / 商品页 → `presales_answer_generator` 抽取条目 → 写入候选；审核通过时把条目写入配件目录
- 前端：`client/src/pages/Custom/`（选型查询 / 配件与定制 / 定制项目 / 我的收藏 / 待审核配件 五个 Tab），请求封装在 `client/src/api/custom.ts`
- 关键约定：官方页面与手册通常**不含**配件 SKU 与商品链接，扫描结果只是候选；SKU 与商品链接由审核人在「待审核配件」逐条补齐后才进入目录，抓取不经人工不得直接对外
- 报价快照：产品卡展示商详页 JSON-LD offers 的价格与币种（`PageSnapshot.price`）以及抓取时间（`fetchedAt`），并固定提示「报价前请再确认现价与库存」；页面没有可用报价时写「以官方商品页为准」，不推断、不换算
- 查询状态：选型查询的搜索词同步到 URL（`/custom/query?q=`），`use-query-history` 在 sessionStorage 记最近 5 个词，支持上一个/下一个查询切换；卡片勾选以 sku 映射保存，跨查询保留，可把多个产品一次加入同一项目
- 结果排序：选型查询的产品结果按 reComputer 六个正式系列优先展示——Super → Mini → Robotics → Industrial → Rugged → Classic，其余型号排在后面，配件排最后。系列只认「reComputer <系列>」官方命名（`server/modules/custom/custom-series.ts`），所以产品名里的「Super Mode NOT Supported / Support Super Mode」不会被误判成 Super 系列；优先级同时写进 SQL（`SERIES_ORDER_SQL`），避免 limit 先把系列产品截掉
- 快捷入口：轻定制顶部右侧「快捷收藏」浮层按收藏时间列出最近 8 个产品，点击直接用 SKU 回到查询；产品卡「问 AI」跳 `/chat?q=`，只预填问题不自动发送（带 `record` 时以记录为准）

## 技术栈

- 前端：React 19 + TypeScript + React Router + Tailwind + shadcn/ui，服务端数据用 `@tanstack/react-query`
- 后端：NestJS 10 + Drizzle ORM + PostgreSQL
- AI：插件实例 `presales_assistant_ai`（`@official-plugins/ai-text-generate`，action `textGenerate`，stream）
  - 方案生成链路：`POST /api/presales/ai-context` 检索资料拼上下文 → 前端 `capabilityClient.callStream` 流式展示 → `POST /api/presales/records` 落库
  - 问答链路：`POST /api/chat` 一次性返回。`ChatService` 在 FAQ 命中、策略分流、JetPack wiki 刷写三处提前返回之后调用 `PresalesDocService.buildAiContext`（`PresalesModule` 已导出），把售前深度上下文（商详页规格、出货清单、参数矩阵、载板开源资料、第三方配件兼容、JetPack↔Ubuntu 对照、售前知识卡片）追加到 `buildAnswerPrompt` 的 userContent（上限 20000 字符）；构建失败只 warn，不阻断问答。响应带 `docLinks`（资料链接，页面直接展示，不依赖模型抄写）与 `presalesDocs`（本轮资料，供保存记录/出方案携带）；`historyText` 在从记录继续提问时拼进上下文前缀
  - 图片提问（问答页上传 / 粘贴）：前端 `client/src/lib/image-recognition.ts` 上传图后调插件实例 `presales_image_recognizer`（`@official-plugins/ai-image-understanding`，action `imageUnderstanding`，stream）流式拿到识别文本，随 `POST /api/chat` 的 `image: { url, description }` 一起提交；服务端 `ChatService` 把识别结果拼进检索问题（用于 SKU / 型号识别与售前上下文），并在 userContent 末尾注入【客户提供图片的识别结果】+ 图片作答规则（以图片为准、看不清不编造）；无可用资料回退时把识别结果写在答案开头。识别失败不发送问题，保留图片与错误提示可重试。问答页消息内回显图片与「图片识别结果」折叠块
  - 作答规则：`presales-doc.service.ts` 的 `ANSWER_STRUCTURE_RULE`（先结论后分析）与 `REASONING_RULES`（清单型证据——商详页 Specification / 出货清单 / 参数对比表——未列出即视为不具备、可下否定结论；教程 / Wiki / FAQ 非穷举资料未写到才写「需确认」；适配器额定≠板子上限；Super 与非 Super 不混用；同载板参数共享；X30=XT30 等别名；缺型号先澄清；无资料给替代路径；图片问题转人工；按参数选型先用 SoC 卡片定位模组再按「搭配模组」映射整机候选；数量型能力直接数通道数；SKU / 型号逐字照抄上下文、上下文没给的不自己拼；问题同时提到多个型号时逐个取资料对比；ODYSSEY / Grove Vision / reSpeaker / reBot 等非本产品线产品不得作为推荐或「可以外接」的例证；客户说「官方套件 / Dev Kit」时先按官方套件作答、再另段说明自家替代型号差异）拼在 context 首段
  - 置信度校准：`ChatService.calibrateByEvidence` 只降不升——依据条数（evidence + 售前上下文）为 0 时最多 `low`，少于 3 条不给 `high`；wiki 刷写分支未列出该版本时置信度为 `medium`。校准在 `applyAnswerSections` 之前完成，正文「置信度」段统一写成一行「总体：高/中/低」（判定规则属内部口径，不进正文），保证正文与结构化字段一致
  - JetPack wiki 匹配：`jetpack-flash.service.ts` 的 `productSupportsSuper` 识别产品所属系列（产品名含「Super Mode NOT Supported」不算 Super），非 Super 机型跳过 Super wiki 与 Super 固件页，避免 110110145 类机型被引到 Super 页面；wiki 未列出版本时答案写「需向技术支持确认」而非「不支持」
  - 上下文检索：指定 `docIds` 时取对应资料；否则按问题 bigram 命中打分取 top 5（`server/modules/presales/doc-rank.ts`）；SKU / 型号已命中且不是选型类问题、未手选资料时，资料收敛到该产品的条目（`narrowDocsByProducts`），避免其它型号把上下文撞满
  - 回答中断保护：`streamAiAnswer` 流式读取中无新 chunk 超过 75 秒抛 `AnswerStreamStalledError`（带已生成内容），方案页保留部分内容并提示可重新生成，不把半截答案当完整结果
  - 产品上下文：`server/modules/presales/product-context.service.ts` 从问题里识别 SKU（9-11 位数字）或型号，复用 `SkuService` 查 `sku_products`、`flash_configs`，文档类问题触发 `ProductDocService` 抓商详页 / Wiki 的 Documents 区并缓存；规格类问题（供电/接口/尺寸/温度/网卡/无线/驱动等）触发 `ProductSpecService` 抓商详页正文、按问题挑规格表原文（无命中不再回退注入无关行，USHSCODE / HS Code 等编码类字段已过滤）；产出【SKU 识别】【商详页】【Wiki】【商详页规格】【可用文档】【出厂固件】，提示词据此要求回答写成「产品名称（SKU 编号）」
  - 商详链接解析：问题里带官方商详链接（`/xxx-p-123.html`）时，`server/modules/sku/product-link.service.ts` 抓页面并从 JSON-LD 的 `Product` 取 `sku` / `name`，短名取标题第一段（过短时用 URL slug）；`ProductContextService` 优先按链接的 SKU（再按产品名精确匹配）识别产品，不再按问题里的型号 token 模糊匹配（否则 J3011 会认错成 Industrial J3011）；链接打不开或 SKU 未收录时写【链接识别】【链接状态】说明，禁止用同系列其它型号替代作答
  - 商详页三块原文（`server/modules/sku/product-spec.service.ts` 的 `loadPage` / `specsFor`，一次抓取缓存 6h）：`#specification` 的规格表按产品名选列（多型号对比表不会混入别的型号值，同页重复标签用分组名区分，如 `Carrier Board / Power`）→【商详页规格】；`#part-list` →【出货清单】（清单未列出的配件视为不随货）；`#documents` 的文件链接按 datasheet / 3D模型（stp/step/stl/dxf…）/ 手册 / 证书分类 →【可用文档】。链接页的产品即使不在 SKU 目录，也能用这三块原文答参数、出货与资料问题，此时不注入参数矩阵、资料库按链接产品名收敛（通常为空）
  - 商详页可读性：`ProductSpecService` 抓不到页面（404/403/超时）时上下文写【商详页状态】，要求不得把失效链接给客户；页面标题与产品名无共同英文词时提示链接可能指向其它型号
  - 固件数据来源：《Jetson 固件信息看板》导入 `flash_configs`（SKU、固件名、JetPack、L4T、出厂日期、配置状态、取用类型）；固件按出厂日期倒序且空值排最后，取首条为最新
- 售前知识卡片（`presales_knowledge_card` + `KnowledgeCardService`）：报告核查后的结构化知识，category 为 `power` / `carrier_map` / `series` / `soc` / `accessory`，每张卡有 `keywords`（问题匹配词）与 `applies_to`（型号 / SKU / 系列 token）
  - 匹配：`knowledge-card.ts` 的 `rankKnowledgeCards` 按 applies_to 命中（+5，问题里出现完整 SKU 再 +4）、keywords 命中（每个 +1，上限 3）、类别意图（+2）打分，取前 3 张且后续卡片分数需达最高分 70%，总长上限 4500 字符——卡片写太长会被预算挤出上下文（实测 3900 字的卡在多卡命中时被整体跳过），单张控制在 2500 字以内；`renderKnowledgeCards` 以【售前知识卡片】注入到 `product.text` 之后
  - 当前卡片：DC 电源接口与适配器规格（全线 DC5525、各型号电压 / 适配器、XT30 转接线、适配器额定≠板子上限）、载板型号→整机 SKU 映射与同载板参数共享、reComputer 系列差异（Super 需 19V 开 MAXN、Mini J3011 为 Orin Nano 8GB、Classic J4012 不支持 Super）、Jetson SoC 接口能力（CPU 核心 / TOPS / GPU 核心 / CAN FD / PCIe / CSI / USB，按参数选型时用它定位模组）、常见配件兼容性（SSD / WiFi / 4G / 5G / CSI / GMSL2 / TPM）、开发指南与源码入口（category `doc_guide`：Orin Nano Super Kit 与 Super J401 NX Bundle 两份飞书开发指南的链接 + 访问密码 + 配套 GitHub 源码 + 16 章目录，以及 JetPack 烧录教程链接，客户问源码 / 教程 / 怎么上手 / 开发资料时直接给链接，不再答「资料未提及」）
  - 维护：内容直接改表（按 category + title 唯一），`KnowledgeCardService` 缓存 5 分钟；新增知识先确认来源，不要把未核实数据写成断言
- 黄金测试集：`golden_qa` 现有 20 条启用用例；另有 28 条来自 103 条真实客户问题核查（正确类）的用例，默认 `enabled=false` 不参与 `runAll`（单轮上限 20 条），需要时在评估页启用或人工对照
- 产品线与报价规则：资料带 `inProductLine`（是否本团队产品线）与 `productUrl`（商详链接），`renderDocForAi` 渲染为【产品线归属】【商品详情页】；当前非本产品线资料为 Grove Vision AI V2、reSpeaker Mic Array v2.0、reBot Arm B601-DM（不是 Jetson 产品线），SenseCAP S2103 资料已删除，本线 published 只有 reComputer J4012；插件 `presales_assistant_ai` 提示词内置「产品线与报价规则」——非本产品线直接告知、不展开参数不报价；批量报价引导联系销售同事；单件询价给商详链接；任何情况不输出具体价格数字
- 产品推荐规则：同属提示词（【产品推荐规则】章节，优先级仅次于产品线与报价规则）——只推本团队产品线；候选来自【产品技术资料】与【可选产品目录（参数对比表）】，且优先从目录选；客户要的规格没有完全对应时给 2-4 个最接近的候选并列满足/不满足，不用「没有符合产品」结案；不把客户条件当硬过滤，缺项主动补齐供电/尺寸/温度/防护/接口等售前确认维度；目录未覆盖的细节（价格/交期/认证）写「需向客户确认」
- 参数对比矩阵（客户问「有没有 WiFi / 能不能 4G」的依据）：源表《Jetson 产品参数对比》三张 sheet 解析入库——`product_matrix_model`（产品列，含 `variants` 记录列内全部 `[SKU]名称` 变体）、`product_matrix_param`（参数键全集，含全部无值键）、`product_matrix_cell`（仅有值的单元格）。**表中无值即不具备该接口/功能**，`-`、空单元格不入库；价格行不导入。表结构约定见 `server/modules/presales/param-matrix.service.ts`：`getTable` 供 `GET /api/presales/params?tableKey=whole|board|module&keyword=` 查询；`buildContext` 在 ai-context 里按问题里的型号 / SKU / 关联资料的 model 命中产品列，按问题挑参数组（网络类问句→Network，接口类→Interface，存储类→Storage），把整组键逐条渲染，无值写「表中未标注（视为不具备该接口或功能）」。`buildCatalogContext` 额外产出【可选产品目录】——整机/载板/模组全部产品系列的一行摘要（搭配模组、Wi-Fi/蓝牙、4G 与 5G 分键、以太网、USB、扩展接口，无值写「无」），是方案与推荐页的候选主池；资料库只用来补充细节与链接。方案页调用 `POST /api/presales/ai-context` 时带 `mode: 'solution'`，服务端据此强制注入目录，并在推荐意图下把资料收敛到本产品线（避免非本线产品占上下文）。前端 `client/src/pages/Params/`（路由 `/params`，导航「参数对比」）：表切换 + 型号/SKU/参数搜索 + 矩阵表格，左两列固定，`—` 表示不具备
- 参数对比矩阵只在产品精确命中时按该产品 SKU / 全名匹配产品列（未命中不注入），链接未收录产品也不注入，避免拿同系列其它型号的参数作答
- 矩阵按模组匹配后仍会命中多款整机（经典 / Robotics GMSL / 官方 Dev Kit），`param-matrix.service.ts` 的 `orderByQuestionFavor` 按问题线索排序：问题不含 GMSL 时把 GMSL 机型排后，问「套件 / Dev Kit / 官方」时优先 Dev Kit / Bundle / Classic——否则客户问「AGX Orin 64G 套件」会被答成 Robotics J5011 with GMSL（2 个 M.2）
- 型号识别（`sku.service.ts` 的 `resolveByModelName`）排除名称含 Carrier Board / 载板 / Extension Board 的条目（问题里明确问载板才保留），避免「Super J4012」被解析成同名的载板 SKU
- 资料一致性检查（`/consistency` 页 + 顶部全局预警条）：`server/modules/presales/presales-consistency.service.ts` 以商详页 Specification 与参数对比表为官方来源，与 `presales_doc.specs`（按行「参数名：值」解析，见 `consistency-parse.ts`）做三方比对
  - 冲突（kind=`conflict`）：同一参数取值不同，写入 `presales_consistency_issue` 且 `status='pending'`，前端逐条展示「资料库现值 + 位置」与「来源值 + 位置/链接」，人工选择「采用来源值更新资料」（替换该参数行，状态 `applied`）或「保留资料值」（`ignored`）
  - 缺失（kind=`missing`）：官方来源有、资料库没涉及，**直接自动写入资料**（有资料追加到 specs，无资料则新建草稿资料），记录 `status='auto_filled'`；同名/同值参数不重复追加
  - AI 比对走 `presales_answer_generator` 的 `textGenerate`，要求严格 JSON（`{conflicts, missing}`）；服务端对每条结果回查真实来源行与资料行做校验，值不匹配的丢弃（防幻觉）
  - 资料匹配按同型号（归一化相等，或含型号编号且互相包含，或只差无数字说明后缀），系列级资料（如 `reComputer Super`）不会套到具体型号上；矩阵里的产品形态/定位/应用领域/兼容性不参与比对
  - 接口：`GET summary`（预警计数）、`GET candidates`（矩阵产品列 + 资料库产品）、`GET issues?status=&keyword=&page=`、`POST check`（`{sku|productName|productUrl}`）、`POST issues/:id/resolve`（`{action:'accept'|'keep', value?}`）
  - 预警：`Layout` 在内容区上方渲染 `ConsistencyAlertBar`，待确认冲突 > 0 时全站可见（文案会注明其中多少处来自 FAQ），导航「一致性检查」进入处理页
  - FAQ 覆盖：FAQ 库收录/编辑的回答也会被核对——`PresalesConsistencyService.checkFaq` 在 FAQ 创建、编辑、草稿审核通过后异步触发（不阻塞保存），用 `presales_answer_generator` 从回答里抽取参数断言，与同产品资料库参数比对，冲突写入 `presales_consistency_issue`（`origin='faq'`、`faq_id`、`faq_question`；`doc_value` 存 FAQ 里的值、来源标 `doc` 存资料库值）。判定保守：只有两侧数值明确矛盾才提醒，一侧数值包含另一侧、或 FAQ 已同时写出资料值的都不报，避免推荐类回答与多配置机型误报；服务端回查 FAQ 原文与资料行，AI 幻觉直接丢弃
    - FAQ 缺失补充（自动学习）：同一轮检测还让 AI 输出 `missing`（FAQ 明确给出、资料库完全没有的参数）。服务端要求值在 FAQ 原文逐字出现、且任一匹配资料都未收录该参数才写，按 `参数名：值` 追加到同产品资料（`published` 优先），留 `kind='missing'`、`status='auto_filled'`、`source_label='faq'`（来源类型 `faq`，标签「FAQ 回答」）可追溯；FAQ 收录/编辑/审核后自动触发，资料中心可一键批量核对最近收录的 FAQ，结果通过 `FaqConflictCheckResult.autoFilled` 回报
    - 入口：FAQ 列表项带 `conflictCount` 与「与资料库冲突 N 项 · 去审核」、FAQ 页顶部冲突提示条与「检测与资料的冲突」按钮（`POST /api/presales/consistency/faq-check`，不传 faqId 时批量检测最近 20 条）、一致性页按来源筛「资料库 / FAQ 库」
    - 处理：FAQ 冲突的 `accept` 只归档不改写回答和数据（自由文本不自动改），人工改完 FAQ 再点「已按资料修正」；`keep` 表示保留 FAQ 口径
- 产品主数据对账与型号候选（`/catalog` 的「对账与补充」Tab，`server/modules/catalog/`）：SKU 目录 `sku_products`、型号关系 `model_relations`、参数对比表 `product_matrix_model` 三张表互相对账
  - `GET /api/catalog/audit`：汇总（目录型号数、矩阵产品列数、待审关系、待确认候选、`matrixOnly`、`skuOnly`）+ 差异清单（`matrix_only` 矩阵变体 SKU 不在目录；`sku_only` 目录整机/载板型号在矩阵完全没有同型号 token 的列，配件与定制单不计；`relation_pending`）+ 待确认候选
  - `POST /api/catalog/scan`：从 `presales_doc.model`、FAQ 问答文本（型号名 `reXxx J4012` 与 SKU 正则）、参数对比表识别 SKU 目录没有的型号，按 `model_key` 去重累加 `hit_count` 写入 `product_model_candidate`（`source` doc/faq/matrix，`status` pending/approved/rejected），单次最多 200 条
  - 已收录判定 `isKnown`：SKU 直接命中；型号 token（`J4012` / `A205` / `X30`）全在目录里出现过；或名称互相包含（兼容无型号 token 的产品名）。逐条带来源与原文摘录，确认后才写入，不自动入库
  - 处理：`POST /api/catalog/candidates/:id/approve`（SKU 必填，可改产品名）upsert 进 `sku_products`（`product_category='whole'`）；`reject` 后重新扫描只累加命中次数，不再打扰；差异清单只提示，不改矩阵数据
- 第三方配件兼容性（客户拿别家配件问「能不能用在我们设备上」）：`server/modules/presales/accessory-compat.ts` 识别三类信号同时命中才触发——兼容意图（能不能用/兼容/换掉/平替）、配件类别（SSD、内存、Wi-Fi 模块、4G/5G 模块、摄像头、电源）、第三方品牌或外部渠道（三星/金士顿/wd/铠侠…或第三方/京东/淘宝）
  - 命中后 `buildAiContext` 在上下文末尾注入【第三方配件兼容性】指令块：要求先给「理论可用 / 理论上不可用 / 需向客户确认」三选一结论（依据只能是设备侧商详页规格、参数矩阵、资料里的插槽类型与数量、尺寸与协议、供电散热），再写「未经我方实机测试，不保证一定能用」，最后推荐我方平替；第三方品牌只做兼容性判断，不报价、不评价、不推荐其购买渠道
  - 平替数据在 `accessory_substitute`（category / keywords / product_name / product_url / spec_note / sort_order / status），按类别输出，一个类别可多条；该类别无数据时上下文要求写「需向产品同事确认」，不得编造型号与链接。目前只有 SSD 一类（NVMe M.2 2280 SSD 1TB），扩充直接在表里加行
  - 设备侧规格依赖 `SPEC_INTENT_PATTERN` 触发商详页 Specification 注入（已含 存储/内存/ssd/nvme）（`DocListQuery` + `DocListQueryDto`，字符串 `'true'`/`'false'` 显式转布尔），方案生成页的「关联产品」传 `inProductLine: true`，非本团队产品线的资料不出现在可选列表
- JetPack 与 Ubuntu 版本对照（客户问「这个设备能刷什么版本的 Ubuntu / 系统」）：`server/modules/presales/system-version.ts` 识别 ubuntu / 系统版本 / 刷机 / jetpack / l4t 等意图后，`buildAiContext` 在上下文末尾注入【当前设备】+【JetPack 与 Ubuntu 版本对照】与回答规则
  - 规则：先取当前设备资料里标注支持的 JetPack 版本（商详页 Jetpack Version、资料库支持固件版本、出厂固件）再换算 Ubuntu；按 SoC 判断上限（Xavier 最高 5.1.8 = 20.04，Orin 最高 6.x = 22.04，Orin Nano / NX 含 Super 在 7.x = 24.04）；资料未覆盖写「需向产品同事确认」；出厂固件只代表预装版本；同系列其它型号的 Jetpack 行不得套用；上表没有的组合不得声称已支持
  - 对照数据在 `jetpack_ubuntu_map`（jetpack_major / ubuntu_version / supported_devices / note / sort_order）：当前 JetPack 4.x→18.04、5.x→20.04、6.x→22.04，NVIDIA 发新大版本时加行即可，不用改代码
  - `SPEC_INTENT_PATTERN` 已补 jetpack / l4t / ubuntu / 系统版本 / 刷机，系统类提问会一并带出商详页规格（含 Module 模组型号）
- 选型类问题检索宽度：`presales-doc.service.ts` 的 `RECOMMEND_INTENT_PATTERN`（推荐/选型/哪款/替代/方案等）命中时，候选资料从 5 条提到 8 条，给推荐候选留出对比空间
- 开源硬件资料（客户要原理图 / 3D 模型 / 结构图 / 认证 / 数据表）：数据来自 GitHub `Seeed-Studio/OSHW-Jetson-Series` 仓库，`server/modules/presales/board-library.service.ts` 的 `sync()` 单次拉 `git/trees/main?recursive=1` 解析为 `board_repo_file`（repo_path / board / carrier_group / category / file_name / ext / sku / url / download_url），仓库更新后调 `POST /api/presales/board-library/sync` 刷新（路径做键，只新增与删除）
  - 分类：schematic 原理图 / 3d 3D 模型 / layout PCB 工程 / mechanical 结构图 / datasheet 数据表 / manual 手册 / certificate 认证 / firmware 固件 / readme；Datasheet 与 Certificate 文件名就是 SKU（如 `110110145-CE.pdf`），可精准关联产品
  - 问答注入：`board-library.ts` 的 `detectBoardFileIntent` 识别原理图/3D/图纸/认证/数据表/手册/开源意图，`matchForProducts` 先按 SKU 命中数（≥2）再按载板名与产品名前缀匹配载板，注入【载板开源资料】——按分类给真实文件名 + GitHub 链接（Markdown 可点），认证与数据表只列当前 SKU 的，超出上限给载板目录链接；固件镜像（内部 qspi 备份）不对外列，客户问固件按【出厂固件】回答
  - 前端 `/library`（「开源资料」导航）：按载板 / 类型 / 关键字浏览 659 份文件，可打开 GitHub 页或复制 raw 下载链接，右上角可同步仓库
- 回答结构（`presales-doc.service.ts` 的 `ANSWER_STRUCTURE_RULE`，注入在 context 首段）：所有模式先给结论再展开依据——第一段直接给客户问的那个答案（数值 / 能或不能 / 型号 / 做法），之后才是支撑数据、适用条件与限制；禁止结论前铺垫或复述问题；推荐类问题结论段先给「首选型号 + 一句话原因」再展开候选对比。注意判空要在拼接规则前做（`productContext` 为空仍然 400），否则空上下文会被规则撑成非空
- 资料查找链路（客户要原理图 / 3D / PCB / 数据表 / BSP 开发资料，`server/modules/presales/doc-finder.service.ts`）：客户常只给系列名（reComputer J401、A205）不给 SKU，所以不再依赖产品识别——`extractBoardTokens` 抽 `reComputer J40x` / `J\d{3,4}` / `A\d{3,4}` 这类 token，`BoardLibraryService.matchFromQuestion` 直接在 `board_repo_file` 的载板名上匹配；同时按 token 查 `sku_products`（排除配件、定制项目），按相关度（载板优先 → 名称以 token 开头 → 有商详链接）列出载板型号与同系列整机
  - 商详链接与文档：对命中载板（≤4 个）抓商详页 `#documents` 得到官方文件链接；结果以 `AiContextResponse.docLinks`（型号 + SKU + 商详 + 文件）结构化返回，问答页（`/chat`）的 `components/chat/DocLinkPanel.tsx` 在答案下方展示——链接不依赖模型抄写，模型漏写也能看到
  - 仓库文件按载板逐个输出分类概览（原理图 / PCB / 3D / 结构图 / 数据表 / 手册，无则写「无」），这样「A205 没有公开原理图」能直接说清；未确认 SKU 时数据表按文件名是否含该载板型号优先列出
  - 只在图纸意图（含 `bsp`/`驱动`/`sdk`/`参考资料`/`引脚`/`参考设计` 等，见 `BOARD_FILE_INTENT_PATTERN`）触发；普通规格问题不会附带资料清单
- 资料库未收录的链接产品：`ProductContextService.buildFromLinkPage` 在页面可读时注入【链接产品作答规则】——直接用商详页规格 / 出货清单 / 可用文档原文作答，不因资料库未收录而拒答，也不得用同系列其它型号替代；出厂固件、价格、交期等页面没有的信息写「需向产品同事确认」，回答末尾补「资料尚未入库，已提交资料审核」。链接页抓不到时仍写【链接状态】并请客户补型号
- 待审核资料（链接入库候选）：问题里的商详链接指向的资料库未收录产品，由 `server/modules/presales/link-candidate.service.ts` 按 `productUrl` 去重登记到 `presales_link_candidate`（同一链接重复提问只 `hitCount + 1`，pending 时刷新规格快照），已收录 SKU 的链接不登记；登记失败只记 warn，不影响问答
  - 人工审核在 `/review` 页（「待审核资料」）：按状态筛选 + 关键词搜索 + 分页，卡片展示产品名 / SKU / 原链接 / 命中次数 / 最近提问，详情 Dialog 看规格、出货清单、可用文档原文
  - 通过入库：可修正名称、型号、资料分类与本产品线归属，写入 `presales_doc`（`status='published'`，`specs` 为「参数名：值」多行，`product_url` 取链接），候选置 `approved` 并回填 `docId`；驳回只置 `rejected`，不动资料库；两者都记 `reviewedAt` / `reviewedBy`
  - 接口：`GET link-candidates`、`GET link-candidates/summary`、`POST link-candidates/:id/approve`、`POST link-candidates/:id/reject`
- 鉴权：写接口 `@NeedLogin()`，操作人取 `req.userContext.userId`
- 多轮追问：`/chat` 用会话 `sessionId` + `ContextResolverService` 消解追问（独立问题不读上文、不调模型，只有依赖上文的追问才改写为可独立检索的问题）
- 记录复用：记录详情「继续提问」跳 `/chat?record=<id>`，页面把记录的问题与回答作为两条消息带入，之后追问在 `ChatRequest` 里带 `historyText`（记录问答截断 3000 字）拼在检索上下文前
- 答案动作区：助手回答下方由 `components/chat/AnswerActions.tsx` 提供保存记录（`POST /api/presales/records`，type=question，携带 `presalesDocs` 的 docIds）、生成方案（跳 `/solution?question=`，方案页读取该参数预填）、收录 FAQ（复用 `FaqFormDialog` 预填本次问答）

## 目录结构

- `server/modules/presales/`：产品资料、问答、方案的全部接口与业务逻辑；`product-context.service.ts` 负责 SKU / 型号识别、商详与 Wiki 文档、出厂固件上下文；`link-candidate.service.ts` 负责链接产品未收录时的待审核资料登记、审核入库与驳回；`doc-analyzer.service.ts` 负责「上传资料→文档解析→AI 按模板抽取字段」（`POST /api/presales/docs/analyze`，复用 `rag/DocumentParserService` 与插件 `presales_answer_generator`）；`presales-consistency.service.ts` 负责资料一致性检测、冲突确认与缺失自动扩充，纯文本解析与值比对在 `consistency-parse.ts`
- `client/src/pages/Knowledge/`：资料中心壳页（`/knowledge`），Tab 合并资料库 / 待审核 / 冲突与补充 / 材料管理 / 开源资料，顶部「资料自动学习」条展示待确认冲突与近 7 天自动补充数，并可一键核对最近收录的 FAQ；旧路径 `/docs`、`/review`、`/consistency`、`/materials`、`/library` 全部重定向到对应 Tab（`/docs/:id` 详情保留），侧栏只保留「资料中心」一项
- `client/src/pages/Catalog/`：产品中心壳页（`/catalog`），Tab 合并 SKU 产品 / 型号关系 / 参数对比 / 对账与补充；`Audit.tsx` 是对账与补充页（统计卡、扫描按钮、候选清单、三表差异），确认入库表单在 `CandidateApproveDialog.tsx`；旧路径 `/sku`、`/models`、`/params` 重定向到对应 Tab，侧栏只保留「产品中心」一项
- `server/modules/catalog/`：产品主数据对账与型号候选（`catalog.service.ts` + controller，接口前缀 `api/catalog`）
- `client/src/pages/Params/`：参数对比页（`MatrixTable.tsx` 渲染矩阵：行为参数键、列为产品列、`—` 为不具备）
- `server/modules/custom/`：轻定制工作台（选型查询、配件目录与候选审核、定制项目、收藏）
- `client/src/pages/Custom/`：轻定制五个 Tab 页面与子组件（Query / Accessories / Projects / Favorites / Review）
- `client/src/pages/Dashboard|Docs|Solution|Records/`：业务模块页面；`ChatPage/` 是唯一问答入口（`components/chat/AnswerActions.tsx` 提供保存记录 / 生成方案 / 收录 FAQ，`components/chat/DocLinkPanel.tsx` 展示资料链接，`?record=` 带入历史记录）；`Review/` 是待审核资料页（链接入库候选的审核与入库）；Docs 的新增/编辑弹窗顶部支持「上传资料，自动识别字段」（`Docs/DocAutoFill.tsx`）；`Consistency/` 是一致性检查页（检测面板、冲突卡片、页签筛选）
- `client/src/components/presales/`：跨页面共享展示组件（状态标签、统计卡、空态、记录条目）
- `client/src/api/presales.ts`：前端请求封装与 react-query hooks
- `shared/api.interface.ts`：前后端共享类型与固定取值（分类、状态、记录类型）

## 后端约定

- 固定取值（资料分类、资料状态、记录类型）在 `shared/api.interface.ts` 用 `as const` 定义，同时导出联合类型、类型守卫、中文标签，前后端都从这里导入
- 列表接口分页 + 关键字/分类筛选，禁止无界查询
- 写操作必须 `.returning({ id })` 校验生效行数；更新维护 `updatedAt` / `updatedBy`
- AI 调用失败抛 `BadGatewayException`，不静默降级为空答案
- 禁止在 SQL 里截断文本（`left` / `substr` 等）：中文会触发 22021 编码错误，改为查询完整字段后在应用层 `slice`
- 批量导入：`POST /api/presales/docs/import`（≤8 份文件，服务端逐份识别后建草稿，返回 imported/failed）；`POST /api/materials/import-batch`（≤30 份文件，逐份解析入库并异步向量化）

## 设计规范

### 场景约束

- 产品定位：售前技术支持工程师用它查产品参数、答客户技术问题、出技术方案，用起来像站在样机测试台前翻技术参数卡，而不是又一个知识管理后台。
- 应用类型：业务工具；判定理由：售前团队多人协作、资料长期累积、需检索与复用。
- 使用者与场合：工位长时间操作，双屏，需要一屏多看数据；偶尔客户现场用笔记本。
- 视觉主角：资料库中的技术参数条目，以及问答页的答案与引用依据。
- 信息密度：高，密而有序；标题短、参数用等宽数字对齐。
- 页面结构：全局侧栏；选择理由：工作台、资料库、售前问答、方案生成、记录五个并列模块需频繁切换。
- 工作面板：无；资料详情做独立页面，不做常驻详情列。
- 用户风格原话：无。
- 应用身份：展示；多模块持续导航需要识别当前应用，侧栏顶部用 `useAppInfo()` 的 `appName`、`appLogo`，Logo 缺失时不造替代图标。

### 视觉方向：测试台刻度

（方向名是内部代号，不得出现在任何界面文案里）

| 项 | 取值 | 用途 | 出处 |
|---|---|---|---|
| 背景 | hsl(84 22% 98%) | 页面底色 | 品牌绿的低饱和底 |
| 正文 | hsl(193 45% 12%) | 正文与标题 | Seeed Blue 加深 |
| 主色 | hsl(82 62% 29%) | 主按钮、选中导航项、链接、聚焦环 | Seeed Green（官方 branding kit RGB 143,195,31）加深至可承白字 |
| 强调色 | hsl(79 62% 92%) | 选中底色、标签底、引用块底 | Seeed Green 淡化 |
| 边框 | hsl(88 13% 88%) | 分隔线、输入框、卡片描边 | 背景同族 |
| 语义色 | 已发布 hsl(150 58% 30%) / 草稿 hsl(190 9% 44%) / 待确认 hsl(35 92% 42%) / 风险 hsl(6 72% 48%) | 资料状态与提示标签 | 与主色同属凉色系 |
| 字体 | 标题 Noto Sans SC 700 / 正文 Noto Sans SC 400·500 / 数字 JetBrains Mono | 分层 | 技术支持文档气质 |
| 圆角 | 8px（标签、头像用 rounded-full） | 全应用 | |
| 阴影 | 卡片轻阴影，浮层 shadow-lg | | |
| 图标线宽 | 1.75px | 全应用统一 | |
| 字号阶梯 | 11 / 12 / 13 / 14 / 18 / 24px | 辅助 / 表格 / 正文 / 小标题 / 区块标题 / 页标题 | |
| 点睛样式 | `.scale-rule`：区块标题左侧 3px 绿色刻度线；参数值 `.tnum` 等宽对齐，像测试台读数 | 一个只属于这个产品的细节 | |
| 动效 | 入场 `.rise` 淡入上移 6px / tab、弹窗、抽屉 0.2s 淡入 / 悬停底色加深一档且边框转主色 | 三档都要有 | |
| 配图风格 | 无（业务工具不配装饰图，空态用图标与文字） | | |

### 间距

- 内容区容器 `p-6 lg:p-8`，页面最大宽度不限制，表格与列表横向铺满
- 并列卡片内边距统一 `p-5`；父容器已给内边距时子容器不再叠加
- 并列元素间距统一用 `gap-4`（卡片网格 `gap-4`，表单项 `gap-4`）
- 区块之间 `space-y-6`

### 页面实现约束

- 颜色、字体、圆角只用 `tailwind-theme.css` 变量与 `index.css` 全局类，禁止写死色值；状态色用 `--status-*` 变量
- 不改 `tailwind-theme.css` 与 `index.css` 的点睛样式
- 编号、参数、日期、计数加 `.tnum`；页面主标题用 `.font-display`
- 悬停与选中全应用一套规则：卡片悬停底色加深一档 + 边框转主色；列表行悬停只加深底色，不上浮；选中态用主色左边框 + 浅绿底
- 页面切换、tab、弹窗、抽屉都要 0.15–0.3s 过渡，尊重 `prefers-reduced-motion`
- 操作要有看得见的反馈：保存、删除、复制、生成中都要有按钮态或行内状态变化，不只靠 toast
- 加载态用 `Skeleton` 拼出与最终布局同构的占位；空态说清为什么空、下一步做什么并给入口
- 移动端（375px）侧栏收成顶部导航条，无横向滚动；表格可横向滚动
- 文案按功能写：标题说清是什么，按钮说清点了会发生什么，同一动作全流程同名

### 配图清单

- 无
