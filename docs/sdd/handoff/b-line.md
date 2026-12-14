# B 线交接与交付记录

对应方案：[图片上传](../design/wardrobe-image-upload.md) · [AI 识别](../design/wardrobe-ai-entry.md) · [共享契约](../api/wardrobe-entry.md)

## 给 A 线：MinIO 启动参数调整

请合入共享 `docker-compose.yml`（B 线不直接改 Compose）：

1. **私有桶**：`minio-init` 中将

   ```bash
   mc anonymous set download local/${MINIO_BUCKET};
   ```

   改为

   ```bash
   mc anonymous set none local/${MINIO_BUCKET};
   ```

   生产与联调均关闭匿名读取；预览走 `GET /api/clothing/uploads/{id}/image`。

2. **桶创建**：保持 `mc mb local/${MINIO_BUCKET} --ignore-existing;`。

3. **对象大小**：`supabase-storage` 的 `FILE_SIZE_LIMIT: 10485760` 已符合契约，无需改动。应用侧仍做同一上限校验。

4. **网络可达性**：
   - `nextjs` 容器内访问 MinIO 用 `MINIO_INTERNAL_ENDPOINT=minio`（或 `http://minio:9000`）。
   - `fastapi` 拉取识别图片用签名地址主机 `MINIO_SIGN_ENDPOINT=minio`。
   - 本地无 Docker 网络时两者都设为 `localhost`。

5. **清理任务**：新增环境变量 `CLEANUP_SECRET`，由集成负责人绑定定时调用：

   ```bash
   curl -X POST http://localhost:3000/api/internal/cleanup-uploads \
     -H "x-cleanup-secret: ${CLEANUP_SECRET}"
   ```

   首次联调可手动执行。默认保留 24 小时。

6. **FastAPI 模型**（B2）：`MODEL=mock|ollama|bailian`。契约联调可用 `MODEL=mock`；真实模型记录版本后再切。

## 给 C 线：uploadId / 预览地址 / 联调步骤

### 组件契约

```tsx
import { ImageUpload } from "@/components/wardrobe/image-upload";
import { AiRecognition } from "@/components/wardrobe/ai-recognition";

// 表单状态
const [uploadId, setUploadId] = useState<string | null>(null);
const [previewUrl, setPreviewUrl] = useState<string | null>(null);
const [canSave, setCanSave] = useState(false);
const [styleDraft, setStyleDraft] = useState(""); // 可编辑风格

<ImageUpload
  onUploaded={({ uploadId, previewUrl }) => {
    setUploadId(uploadId);
    setPreviewUrl(previewUrl);
    setCanSave(true);
  }}
  onReset={() => {
    setUploadId(null);
    setPreviewUrl(null);
    setCanSave(false); // 换图期间禁用保存
  }}
  onError={(message) => {
    setCanSave(false);
  }}
/>

<AiRecognition
  uploadId={uploadId}
  onSuggest={({ uploadId: id, suggestions }) => {
    // 只接收与当前图片匹配的建议；空且未编辑字段才自动回填
    if (id !== uploadId) return;
    // suggestions.categoryId / color / style / season / material
    // material 仅展示；style 回填到可编辑风格输入；正式标签仍由用户选
    if (!styleDraft) setStyleDraft(suggestions.style ?? "");
  }}
/>
```

### 接口样例

**上传**（`multipart` 字段名必须是 `file`，单文件）：

```bash
curl -sS -X POST http://localhost:3000/api/clothing/uploads \
  -H "Cookie: <supabase-session-cookies>" \
  -F "file=@/path/to/10mb.jpg"
# 201 {"uploadId":"<uuid>","previewUrl":"/api/clothing/uploads/<uuid>/image"}
```

**预览**：

```bash
curl -sS -D- \
  -H "Cookie: <supabase-session-cookies>" \
  http://localhost:3000/api/clothing/uploads/<uploadId>/image \
  -o /tmp/out.bin
# 200 · Content-Type: image/jpeg|image/png|image/webp
# Cache-Control: private, no-store
# 跨账号 404 NOT_FOUND · 自己过期 410 UPLOAD_EXPIRED
```

**识别**：

```bash
curl -sS -X POST http://localhost:3000/api/clothing/ai/recognize \
  -H "Content-Type: application/json" \
  -H "Cookie: <supabase-session-cookies>" \
  -d '{"uploadId":"<uuid>"}'
# 200 {"categoryId":null|string,"color":"…","style":"…","season":"…","material":"…"}
# 502 RECOGNITION_FAILED · 504 RECOGNITION_TIMEOUT
# categoryId 为 null 时表单请让用户手选分类
```

### 错误码（与契约一致）

| 场景 | 状态 | code |
| --- | --- | --- |
| 空文件 / 多文件 / 无法解码 | 400 | `INVALID_IMAGE` |
| 非 JPG/PNG/WebP（按文件头） | 415 | `UNSUPPORTED_IMAGE_TYPE` |
| > 10,485,760 字节 | 413 | `IMAGE_TOO_LARGE` |
| 恰好 10,485,760 字节 | 201 | — |
| 未登录 | 401 | `AUTH_REQUIRED` |
| 别人的 uploadId | 404 | `NOT_FOUND` |
| 自己的临时图过期 | 410 | `UPLOAD_EXPIRED` |
| MinIO 不可用 | 503 | `STORAGE_UNAVAILABLE` |

### 保存事务衔接（C 线 004）

- 录入只接受**本人、未过期、`ready`** 的上传。
- 数据库函数 `public.attach_clothing_upload(upload_id, clothing_id)` 会：
  - 校验 `auth.uid()` 归属；
  - 将状态置为 `attached`、写入 `clothing_id`、清空 `expires_at`。
- 同一上传只能绑定一件衣物（`clothing_id` 唯一）。
- 保存失败可重试；`attached` 后图片长期保留。

### 手工录入验收用

1. 两个测试账号分别注册登录。
2. 各上传 JPG / PNG / WebP，确认返回真实 `uploadId` 与可打开的 `previewUrl`。
3. 账号 B 打开账号 A 的 `previewUrl` → 404。
4. 用账号 A 上传后调用识别（`MODEL=mock` 亦可），确认 `onSuggest` 回传。
5. 手工填写「黑色外套」+ 分类「外套」走 C 线保存，刷新可找回。

## B1 交付

| 项 | 内容 |
| --- | --- |
| 提交号 | `138307b` |
| 范围 | `003_clothing_uploads.sql`、`POST /api/clothing/uploads`、`GET /api/clothing/uploads/{id}/image`、`nextjs/lib/minio.ts`、`nextjs/lib/clothing/uploads.ts`、`nextjs/components/wardrobe/image-upload.tsx`、清理入口 `POST /api/internal/cleanup-uploads` |
| 可复现验证 | 见下方「复现步骤」 |
| 真实模型 | 不适用（B1 无模型） |
| 未覆盖项 | 真实 MinIO 写入失败注入、与 `004` 保存事务并发、历史 `image_url` 离线盘点迁移（属集成负责人） |

### 复现步骤（B1）

```bash
cd nextjs && node scripts/verify-upload-rules.mjs
NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... npm run build
# 起栈并应用 001–003 后：
# 1) 三格式上传 → 201 且 previewUrl 可打开
# 2) 0 字节 / GIF / 10MB+1 → 对应 400/415/413
# 3) 跨账号 GET → 404
# 4) 手动 cleanup → 过期记录消失，attached 不受影响
```

**本机已执行（2026-12-14）**：`node scripts/verify-upload-rules.mjs` 全部断言通过；`npm run build` 在提供 Supabase 环境变量后通过（类型检查与 12 个路由生成成功）。MinIO/双账号隔离需起真实栈后补测。

## B2 交付

| 项 | 内容 |
| --- | --- |
| 提交号 | `70a4e26` |
| 范围 | `POST /api/clothing/ai/recognize`、`nextjs/components/wardrobe/ai-recognition.tsx`、`nextjs/lib/clothing/categories.ts`、FastAPI `media_type` + `MODEL=mock` |
| 可复现验证 | 见下方「复现步骤」 |
| 真实模型及版本 | 待联调记录：`ollama/<OLLAMA_MODEL>` 或 `bailian/<BAILIAN_MODEL>`；当前默认可 `MODEL=mock` |
| 未覆盖项 | 85% 准确率（待样本与计分口径）、真实模型三种格式全量、超时注入需人为延迟模型 |

### 复现步骤（B2）

```bash
# FastAPI
MODEL=mock uvicorn app.main:app --port 8001
# 或 MODEL=ollama / MODEL=bailian 并记录版本

# 上传后识别
curl -X POST localhost:3000/api/clothing/ai/recognize \
  -H 'Content-Type: application/json' \
  -H "Cookie: <session>" \
  -d '{"uploadId":"<uuid>"}'

# 验收点
# - JPG/PNG/WebP 均可识别（Bailian data URL 已带真实 MIME）
# - 未知分类 → categoryId 为 null，可手选
# - 模型失败 → 502；超时 → 504；同一图仍可手填保存
# - 换图/跳过后的迟到 onSuggest 不应用
# - material 只读展示；style 可改写；标签由用户选
```

**本机已执行（2026-12-14）**：FastAPI 相关模块 `py_compile` 通过；`MODEL=mock` 策略已就位可联调。真实 Ollama/百炼版本与三种格式识别结果待联调环境补记。

## AI 85% 准确率

按后续确定的样本、真值和计分口径单独验收；本分支仅保证接口连通、建议回填与人工修正流程。

## 与 A 线的启动配置同步（2026-12-14）

- 分支 `feat/wardrobe-foundation-categories`（环境 `9df0194`，分类 `792cca5`），基线仍 `c6e0dac`。
- 端口占用时的验证栈 `wardrobe-a`：Postgres **5433**、Auth **9998**、PostgREST **3002**、Kong **8010**、Next **3010**；容器内地址不变。
- 启动：`docker compose up -d db supabase-auth migrate supabase-rest supabase-kong`；补跑迁移 `docker compose run --rm --no-deps migrate`。
- 迁移顺序：空库先建 auth schema（`search_path` 以 auth 开头）→ GoTrue `/health` → `000_auth_roles` → `001_schema` → `002_clothing_categories`；**003/004 由 B/C 追加同一入口**，已应用文件会跳过。
- 浏览器 cookie 按 `NEXT_PUBLIC_SUPABASE_URL` 主机名生成；容器内 Next 需 `SUPABASE_INTERNAL_URL=http://supabase-kong:8000`，勿把公开地址改成 Docker 主机名。
- MinIO 已合入 B 线参数：私有桶、`MINIO_INTERNAL_ENDPOINT` / `MINIO_SIGN_ENDPOINT` / `CLEANUP_SECRET`、`FILE_SIZE_LIMIT=10485760`。**镜像改为 `cgr.dev/chainguard/minio:latest`**（Docker Hub minio/minio、minio/mc 已不可匿名拉取）。
- FastAPI：`OLLAMA_MODEL`，`MODEL` 默认 `mock`；Ollama 在 profile `ollama`，需要时 `docker compose --profile ollama up`。
- 默认分类固定 ID：`a1000000-0000-4000-8000-000000000001`..`0005`（上衣、裤子、外套、鞋子、配饰）。B 线 `matchCategoryByName` 在表缺失/PostgREST 未刷新时回退到这些 ID。
- 补跑 003/004 后执行 `NOTIFY pgrst, 'reload schema';`。
- A 线栈上 `/api/clothing/uploads` 仍为 404（未含 B 应用代码），联调 B 接口需合入 `feat/wardrobe-media-ai` 后起 Next。

## 与 C 线的接口差异同步（2026-12-14）

以下来自 C 线，B 线行为保持不变，仅记录接缝：

1. **`matchCategoryByName`**：A 线 002 的 `clothing_categories` **没有** `is_default` 列，默认分类以 `owner_id IS NULL` 表示。B 线已同步该判定（勿再 select `is_default`），否则识别 `categoryId` 恒为 `null`。
2. **004 系统标签**：`tags.user_id` 可空 + `is_system`，预置 13 个；`GET /api/tags` 返回系统与本人标签。AI 的 `style` 仍只回填可编辑风格字段，**不写标签**。
3. **写路径**：004 撤销 `authenticated` 对 `clothing_items`/`clothing_tags` 的直写；创建/更新只经 `create_clothing`/`update_clothing` RPC（`auth.uid()`）。图片绑定沿用 `attach_clothing_upload`。
4. **真实栈联调（C 线）**：JPG/PNG/WebP 上传与预览通过；`MODEL=mock` 回填 color/style/season/material，人工改色保存成功，材质未落库；FastAPI 停止时识别 502，同一图片仍可手工保存 201。
5. **迁移注意**：补跑 003/004 后执行 `NOTIFY pgrst, 'reload schema';`，否则新表不在 PostgREST 缓存。

明细见 C 线 `docs/sdd/handoff/c-line.md`（随 `feat/wardrobe-entry` 提交）。
