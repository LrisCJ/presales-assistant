# 售前技术支持助手

## 应用概览

面向深圳矽递科技 PMD-AI Robotics 售前技术支持团队：维护机器人/边缘 AI 产品技术资料，用 AI 基于资料回答客户技术问题、把客户需求转成技术方案，并留存问答与方案记录供团队复用。

## 技术栈

- 前端：React 19 + TypeScript + React Router + Tailwind + shadcn/ui，服务端数据用 `@tanstack/react-query`
- 后端：NestJS 10 + Drizzle ORM + PostgreSQL
- AI：插件实例 `presales_assistant_ai`（`@official-plugins/ai-text-generate`，action `textGenerate`，stream）
  - 链路：`POST /api/presales/ai-context` 检索资料拼上下文 → 前端 `capabilityClient.callStream` 流式展示 → `POST /api/presales/records` 落库
  - 上下文检索：指定 `docIds` 时取对应资料；否则按问题 bigram 命中打分取 top 5（`server/modules/presales/doc-rank.ts`）
- 鉴权：写接口 `@NeedLogin()`，操作人取 `req.userContext.userId`

## 目录结构

- `server/modules/presales/`：产品资料、问答、方案的全部接口与业务逻辑
- `client/src/pages/Dashboard|Docs|Ask|Solution|Records/`：五个业务模块页面
- `client/src/components/presales/`：跨页面共享展示组件（状态标签、统计卡、空态、记录条目）
- `client/src/api/presales.ts`：前端请求封装与 react-query hooks
- `shared/api.interface.ts`：前后端共享类型与固定取值（分类、状态、记录类型）

## 后端约定

- 固定取值（资料分类、资料状态、记录类型）在 `shared/api.interface.ts` 用 `as const` 定义，同时导出联合类型、类型守卫、中文标签，前后端都从这里导入
- 列表接口分页 + 关键字/分类筛选，禁止无界查询
- 写操作必须 `.returning({ id })` 校验生效行数；更新维护 `updatedAt` / `updatedBy`
- AI 调用失败抛 `BadGatewayException`，不静默降级为空答案
- 禁止在 SQL 里截断文本（`left` / `substr` 等）：中文会触发 22021 编码错误，改为查询完整字段后在应用层 `slice`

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
