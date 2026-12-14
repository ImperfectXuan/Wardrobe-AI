# 衣物录入与分类开发计划

三条开发线可从同一个基线同时开工。[需求规格](../requirements/wardrobe-entry.md)是验收依据，[共享接口契约](../api/wardrobe-entry.md)是并行开发的接缝。先用约定的样例推进各自工作，再按依赖接入真实服务。

## 功能切分

1. [分类](../design/wardrobe-categories.md)负责默认分类、自定义分类的管理、衣物引用和存量迁移。交付分类选择器可用的分类接口。
2. [图片上传](../design/wardrobe-image-upload.md)负责格式与大小校验、单图上传、预览和图片归属。交付可被保存及识别复用的 `uploadId`。
3. [衣物录入与查询](../design/wardrobe-manual-entry.md)依赖前两项。交付新增、保存、详情、分类筛选和编辑改类，先跑通手工主线。
4. [AI 辅助录入](../design/wardrobe-ai-entry.md)复用上传和录入表单。交付识别、建议回填、人工修改和失败后手工续录。

## 三条并行开发线

每条线的交付包包含本页、需求规格、共享接口契约和各自的开发方案。下面的目录和文件为主要修改范围。

### A 线 · 运行环境与分类

- **开工**。复现 Auth 启动条件，落实可重复的迁移入口，同时按 [分类方案](../design/wardrobe-categories.md) 写迁移、接口和管理页。分类接口可先用测试用户和五个默认分类验证。
- **归属**。`docker-compose.yml`、`kong.yml`、共享 Supabase 会话 helper、数据库迁移入口、`supabase/migrations/002_clothing_categories.sql`、`nextjs/app/api/categories/` 和 `nextjs/app/wardrobe/categories/`。MinIO 与模型的容器配置由 B 线提供验证参数，A 线统一合入。
- **交付**。先交可启动的 Auth 与数据库环境。再交 `GET /api/categories`、分类管理和旧数据迁移结果，供 C 线接入。分类单测先覆盖重名、改名和空分类删除，跨账号及并发改类由 A、C 线在合并后核验。

### B 线 · 图片上传与 AI 识别

- **开工**。按 [图片上传方案](../design/wardrobe-image-upload.md) 写单图校验、存储和预览。按 [AI 识别方案](../design/wardrobe-ai-entry.md) 用固定上传记录和模拟模型结果开发识别接口及独立组件。两项共用同一张已上传图片。
- **归属**。`supabase/migrations/003_clothing_uploads.sql`、`nextjs/app/api/clothing/uploads/`、`nextjs/lib/clothing/uploads.ts`、`nextjs/components/wardrobe/image-upload.tsx`、`nextjs/app/api/clothing/ai/recognize/`、`nextjs/components/wardrobe/ai-recognition.tsx` 和 `fastapi/app/` 的识别改动。
- **分两次交付**。B1 先交上传、预览、私有读取和清理，让 C 线用真实 `uploadId` 验收手工流程。B2 再交识别请求、同图复用和可回传建议的组件，含三种图片格式及模型失败验证。C 线负责把两个组件接入衣物表单。
- **B2 云模型增量**。按 [云模型接入方案](../design/cloud-model-api.md) 复用百炼 API。接手正在开发的 B 线时，可直接使用 [增量开发提示词](cloud-model-api-b-line.md)。运行配置归 A 线合入，浏览器接口继续按共享契约执行。

### C 线 · 衣物录入、查询与表单集成

- **开工**。按 [衣物录入方案](../design/wardrobe-manual-entry.md) 使用分类和图片接口的固定样例开发表单、详情、分类筛选、改类和标签选择。`004` 可同步编写，真实数据库验证依赖已应用 `002` 和 `003` 的环境。
- **归属**。`supabase/migrations/004_clothing_entry.sql`、`nextjs/app/api/clothing/route.ts`、`nextjs/app/api/clothing/[id]/`、`nextjs/app/api/tags/route.ts`、衣柜列表及新增、详情、编辑页面、`nextjs/components/wardrobe/clothing-form.tsx`。分类管理页和图片、AI 组件分别由 A、B 线维护。
- **分两次交付**。先用 A 线的分类和 B1 的真实上传跑通「上传 → 手工填写 → 保存 → 分类找回」，核验事务回滚、重复提交与账号隔离。手工流程通过后接 B2，验证人工修改优先、换图后旧结果丢弃，以及识别失败后可继续保存。

### 共享改动与集成责任

项目负责人统一审查共享接口变更及合并顺序，并协调 `nextjs/lib/types.ts`、`package.json`、锁文件等公共改动。A 线集中维护启动配置和迁移入口。各线先在自己的模块内完成独有类型和逻辑，若需调整接口字段，先更新共享契约并同步给上下游。

新接口使用 [API 契约](../api/wardrobe-entry.md) 的类型。各任务需要独有类型时放在自己的模块内。若接口样例与现有代码行为存在差异，先记录差异，更新共享契约后再由双方接入。

## 合并与交接

- 三条线同时开工。真实联调顺序为 **A 环境和分类 → B1 上传 → C 手工录入 → B2 与 C 的 AI 联动**。迁移按 `002 → 003 → 004` 应用。环境和分类可分批合入，B1 交付后即可开始手工联调。
- 交接记录包含改动文件、迁移顺序、复现步骤、验收结果和未覆盖场景。分别记录模拟验证和真实服务验证。`nextjs/` 的生产构建用 `npm run build` 验证。业务跑通还需用两个真实注册的测试账号检查数据库、路由和对象访问隔离。
- 任务完成条件为对应方案中的验收项通过，且接口返回符合共享契约。使用真实服务失败时，记录具体失败步骤和依赖，方便接手 Agent 复现。
- 集成负责人按 [集成验收清单](../verification/wardrobe-entry.md) 核对合并结果。若 Agent 使用独立 worktree，派发前确认该工作区已收到这组 SDD 文档和相同的基线提交。当前工作区中新建的文档需随派发材料同步。

## 实施与验收顺序

- **运行环境**。先让干净数据库按顺序完成 Auth 初始化和业务迁移，并确认浏览器与 Next.js 服务端分别能连到正确的 Supabase 地址。将此前临时配置下通过的注册、登录和受保护页面纳入冒烟检查。图片联调需确认 MinIO 桶初始化和私有读取路径。
- **手工录入**。用两个账号各录入一件带照片的衣物。刷新后核对列表和详情，验证分类改名、改类、空分类删除以及跨账号隔离。用同一个保存标识重复提交，核对只产生一条记录。
- **AI 辅助录入**。用真实模型对支持的图片格式联调，验证回填、跳过、超时和异常输出。人工改动的字段以保存结果为准。模型不可用时走同一手工保存流程。

AI 的 85% 准确率是独立的产品验收项。正式测量前需确定评测样本、真值和计分口径，并记录模型和版本。接口连通、回填成功和人工修正通过可以独立验收。
