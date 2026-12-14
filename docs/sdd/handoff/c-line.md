# C 线交接与交付记录

对应方案：[衣物录入与查询](../design/wardrobe-manual-entry.md) · [共享契约](../api/wardrobe-entry.md) · [开发计划](../plans/wardrobe-entry.md)

## 提交记录

- C 线实现（004 + API + 页面 + 表单 + 测试）：`68ee543`
- C 线交接文档：`6e2cebb`
- B 线（B1 上传 / B2 识别）合入：合并提交 `bd12794`（来源 `0a78bc5`，含 B 线 B1/B2 提交 `138307b`、`70a4e26`）
- A 线分类与运行环境合入：合并提交 `e34a093`（来源 `792cca5`、`9df0194`）
- 合并后复验：`npm run build`、A 线 `npm test`（4/4）、C 线 `verify-clothing-entry`（21/21）、`004_clothing_entry_test.sql` 全部通过

## 交付范围

| 类别 | 文件 |
| --- | --- |
| 数据库 | `supabase/migrations/004_clothing_entry.sql`、`supabase/tests/004_clothing_entry_test.sql`、`supabase/tests/local_auth_bootstrap.sql` |
| 衣物 API | `nextjs/app/api/clothing/route.ts`（GET/POST）、`nextjs/app/api/clothing/[id]/route.ts`（GET/PATCH） |
| 标签 API | `nextjs/app/api/tags/route.ts`（GET） |
| 页面 | `nextjs/app/wardrobe/page.tsx`（列表/分类筛选/分页）、`nextjs/app/wardrobe/new/page.tsx`、`nextjs/app/wardrobe/[id]/page.tsx`、`nextjs/app/wardrobe/[id]/edit/page.tsx` |
| 表单 | `nextjs/components/wardrobe/clothing-form.tsx` |
| 模块 | `nextjs/lib/clothing/entries.ts`、`entry-service.ts`、`entry-http.ts` |
| 验证脚本 | `nextjs/scripts/verify-clothing-entry.mjs` |

`004` 提供：

- `tags` 支持无所有者的系统标签（`is_system`），预置 13 个风格/场景/季节系统标签；`GET /api/tags` 返回系统标签与本人标签。
- `clothing_items` 新增 `request_id`、`request_hash`、`updated_at`，并以 `(user_id, request_id)` 唯一约束做幂等。
- `create_clothing(...)`：先按 `(user_id, request_id)` 判重放，再锁上传记录、校验分类/标签归属，在同一事务内创建衣物、绑定图片、写标签关联。
- `update_clothing(id, patch, tag_ids)`：锁衣物行，缺省字段保持原值，`null` 清空文本，`[]` 清空标签。
- 撤销 `authenticated` 对 `clothing_items`、`clothing_tags` 的直接写入，写入统一经上述入口。

## 迁移与启动

真实数据库按 **002 → 003 → 004** 应用；`004` 依赖 `002` 的 `clothing_categories/category_id` 与 `003` 的 `clothing_uploads`。迁移后需让 PostgREST 重新加载 schema：

```sql
NOTIFY pgrst, 'reload schema';
```

Next.js 需要的环境变量（本地直连 A 线容器时）：

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:8010        # A 线 Kong
NEXT_PUBLIC_SUPABASE_ANON_KEY=<A 线 ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<A 线 SERVICE_ROLE_KEY>
MINIO_INTERNAL_ENDPOINT=127.0.0.1:9002                # B1 私有桶
MINIO_SIGN_ENDPOINT=127.0.0.1:9002                    # FastAPI 拉取签名地址
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin
MINIO_BUCKET=wardrobe-images
FASTAPI_URL=http://127.0.0.1:8001
```

## 复现命令

### 1. 本地隔离数据库（不依赖 Docker）

```bash
initdb -D /tmp/wardrobe_c_pg -U postgres --auth=trust -E UTF8 --locale=C
pg_ctl -D /tmp/wardrobe_c_pg -o "-p 5434 -k /tmp" -l /tmp/wardrobe_c_pg.log start
createdb -h 127.0.0.1 -p 5434 -U postgres wardrobe_c_test

psql -h 127.0.0.1 -p 5434 -U postgres -d wardrobe_c_test -f supabase/tests/local_auth_bootstrap.sql
psql -h 127.0.0.1 -p 5434 -U postgres -d wardrobe_c_test -v ON_ERROR_STOP=1 \
  -f supabase/migrations/001_schema.sql \
  -f supabase/migrations/002_clothing_categories.sql \
  -f supabase/migrations/003_clothing_uploads.sql \
  -f supabase/migrations/004_clothing_entry.sql
psql -h 127.0.0.1 -p 5434 -U postgres -d wardrobe_c_test -v ON_ERROR_STOP=1 \
  -f supabase/tests/004_clothing_entry_test.sql
```

### 2. 前端逻辑与构建

```bash
cd nextjs
npm ci
node scripts/verify-clothing-entry.mjs
NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
SUPABASE_SERVICE_ROLE_KEY=... MINIO_ACCESS_KEY=... MINIO_SECRET_KEY=... MINIO_BUCKET=... \
npm run build
```

### 3. 真实栈联调

1. A 线容器：Postgres（5433）、Kong（8010）、GoTrue、PostgREST；`002` 已应用。
2. 应用 `003`、`004` 到该库并执行 `NOTIFY pgrst, 'reload schema';`。
3. 启动 MinIO（9002）并建桶 `wardrobe-images`。
4. 启动 FastAPI：`MODEL=mock uvicorn app.main:app --port 8001`。
5. 启动 Next.js：`npm run dev -- -p 3100`（环境变量同上）。
6. 用 GoTrue 注册两个测试账号，经 `/auth/v1/token?grant_type=password` 取得会话后调用接口。

## 验收结果

### 使用共享契约样例 / 本地数据库

| 场景 | 结果 | 证据 |
| --- | --- | --- |
| 001→002(A)→003→004 顺序迁移 | 通过 | 隔离 PG 16.16 全部应用成功 |
| 保存事务、名称去空白、标签关联 | 通过 | `004_clothing_entry_test.sql` 断言通过 |
| 相同 requestId 相同内容重放 | 通过 | 返回同一记录，`replayed=true`，仅 1 条 |
| 相同 requestId 不同内容 | 通过 | `CLOTHING_REQUEST_ID_CONFLICT` |
| 标签不可用导致回滚 | 通过 | 衣物不落库、上传仍为 `ready`、requestId 未占用 |
| 失败后同图重试 | 通过 | 同一上传绑定成功 |
| 同一上传被另一次创建消耗 | 通过 | `CLOTHING_UPLOAD_ALREADY_USED` |
| 并发相同 requestId | 通过 | 双会话并发，后到请求等待后 `replayed=true`，共 1 条 |
| 并发不同 requestId 用同一图 | 通过 | 一方成功，另一方 `CLOTHING_UPLOAD_ALREADY_USED` |
| 跨账号分类/图片/衣物 | 通过 | 分别 `CLOTHING_CATEGORY_INVALID`、`CLOTHING_UPLOAD_NOT_FOUND`、`CLOTHING_NOT_FOUND` |
| authenticated 直写衣物表 | 通过 | `permission denied for table clothing_items` |
| 请求校验、AI 回填、DTO/分页 | 通过 | `verify-clothing-entry.mjs` 21/21 |

### 接入真实服务（A 线分类 + B1 上传 + B2 识别）

| 场景 | 结果 | 证据 |
| --- | --- | --- |
| 上传 JPG/PNG/WebP | 通过 | 均 `201`，预览 `200` 且 Content-Type 正确 |
| 跨账号读取图片 | 通过 | B 访问 A 的预览地址 `404` |
| 上传 → 填写「黑色外套」选「外套」→ 保存 | 通过 | `201`，详情含图片、分类和名称 |
| 刷新后仍在、按分类找回 | 通过 | 新请求 `GET /api/clothing?categoryId=外套` 命中，`total=1` |
| 已存在记录重放 | 通过 | 同 requestId 同内容 `200` 且 ID 不变 |
| 同 requestId 改内容 | 通过 | `409 REQUEST_ID_CONFLICT` |
| 标签失败回滚 | 通过 | `400`，列表无新增；DB 中上传仍 `ready`、无衣物行 |
| 失败后用原图重试 | 通过 | 同 `uploadId` 保存 `201` |
| 复用已绑定图片 | 通过 | `409 UPLOAD_ALREADY_USED` |
| 自定义分类「雨具」改类 | 通过 | A 线 `POST /api/categories` 建类；PATCH 后「雨具」命中、「外套」不再命中 |
| 并发删除分类与衣物改类 | 通过 | `DELETE /api/categories/{id}` 与 `PATCH /api/clothing/{id}` 并发：删除 `409 CATEGORY_IN_USE`、改类 `200`；终态无孤立 `category_id`；衣物移走后空分类再删除 `204` |
| 详情/编辑页 | 通过 | SSR 渲染 `200`，含原图片、分类、已填字段与编辑入口 |
| 两个账号隔离 | 通过 | B 的列表 `total=0`，读/改 A 的衣物 `404`，A 的自定义分类筛选 `404` |
| AI 识别（`MODEL=mock`） | 通过 | 返回 `categoryId=上衣`、颜色/风格/季节/材质 |
| AI 建议回填 + 人工改颜色 | 通过 | 保存后颜色为人工值「白色」，标签只存用户选择的「商务」 |
| 材质只展示 | 通过 | 详情无材质字段，仅识别结果展示 |
| 跳过/失败后手工保存 | 通过 | FastAPI 停止后识别 `502`，同一图片手工保存 `201` |
| 识别已绑定图片 | 通过 | `404 NOT_FOUND` |
| `npm run build` | 通过 | 全部页面与 API 路由构建成功 |

## 接口差异与同步

1. **（B2）AI 分类匹配读错列**：`nextjs/lib/clothing/categories.ts` 读取 `clothing_categories.is_default`，而 A 线 `002` 用 `owner_id IS NULL` 表示默认分类且无该列，导致 `categoryId` 始终为 `null`。已在集成分支改为按 `owner_id` 判断；请 B 线确认并同步该修复。
2. **（A/B）系统标签**：`004` 将 `tags.user_id` 改为可空并新增 `is_system`，预置 13 个系统标签；`GET /api/tags` 返回 `isSystem`。标签写接口仍归后续标签需求，本轮只读。
3. **（A/B）衣物写入入口**：`004` 撤销 `authenticated` 对 `clothing_items`、`clothing_tags` 的 INSERT/UPDATE/DELETE，必须经 `create_clothing`/`update_clothing` RPC。RPC 依赖 `auth.uid()`，需用 authenticated 会话调用；service role 直调会得到 `CLOTHING_AUTH_REQUIRED`。
4. **（A）PostgREST 缓存**：在已运行的环境补跑 `003/004` 后必须 `NOTIFY pgrst, 'reload schema';`，否则上传会以 `STORAGE_UNAVAILABLE` 失败（实为表未进入 schema cache）。
5. **（A/B）`createServiceSupabase` 同步化**：A 线改为同步返回，B 线与 C 线的 `await` 调用保持兼容；C 线统一 `await`，两种签名均可。
6. **（A）分类 `DELETE` 返回类型**：A 线工作区曾出现 `missingOrReadonly` 返回 `null` 导致 `npm run build` 失败；A 线已在提交 `792cca5` 中通过 `access.ts` 改为始终返回 `Response`，合并后复验构建通过。
7. **（A/B）`.env.example` 自动合并冲突**：A、B 都补充了 MinIO/AI 变量，Git 自动合并后出现重复的 `CLEANUP_SECRET`、`MODEL`、`MINIO_INTERNAL_ENDPOINT` 等键；已在合并提交中手工去重，保留 A 的启动变量与 B 的 MinIO/AI 变量各一份。

## 未覆盖场景

- 未用真实模型（Ollama/百炼）复跑三种格式识别；本轮 AI 流程使用 `MODEL=mock`。85% 准确率按后续样本与口径单独验收。
- 浏览器逐点击回归未执行；页面以真实会话的 SSR 渲染 + 真实接口调用验证。
- 分页超过 20 条的数据量、10 MB 边界与格式伪装归 B 线脚本与联调项。
- 历史 `image_url` 盘点与迁移、MinIO 过期清理定时任务由集成负责人统一上线。
- 并发场景在 SQL 双会话和真实 API 并发提交（`201` + `200`、同一 ID、单条记录）下已验证；未在浏览器并发点击下复现。
- 合并 A 线后未重新跑完整的跨账号/回滚用例（这些用例在合并前已通过，`004` 与 C 线代码未变）；分页超过 20 条的数据量未实测。
