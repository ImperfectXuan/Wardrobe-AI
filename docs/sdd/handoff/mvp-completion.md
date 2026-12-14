# MVP 缺失能力迁回交接

基线是 `develop` 的 `7494003`。没有合并 `feat/phase-6-verify`。百炼接入和迁移 `000`–`005` 未改。

## 提交

| 提交 | 说明 |
| --- | --- |
| `1683e77` | 新增 `delete_clothing` 与 profiles 本人插入策略 |
| `7b2c885` | 衣物软删除、组合筛选与分页链接 |
| `d54139c` | 自定义标签创建、改名、删除，以及表单内快捷新建 |
| `4c457b5` | 统计 API 与 `/dashboard` |
| 本提交 | 资料设置、私有头像、统一导航与退出登录 |

## 迁移

新增 `supabase/migrations/006_mvp_completion.sql`：

- `public.delete_clothing(uuid)` 为 `SECURITY DEFINER`。仅把当前用户尚未删除的衣物标为 `is_deleted = true` 并刷新 `updated_at`。未登录为 `CLOTHING_AUTH_REQUIRED`；不存在、已删除或跨账号为 `CLOTHING_NOT_FOUND`。
- `authenticated` 与 `service_role` 可执行；`PUBLIC` 与 `anon` 已收回。
- 新增策略 `Users can insert own profiles`，`WITH CHECK (auth.uid() = id)`。
- 不授予 `authenticated` 对 `clothing_items` 的直接写入。

应用到已运行的 PostgREST 后执行：

```sql
NOTIFY pgrst, 'reload schema';
```

本地空库复现（裸 Postgres 需先有 `auth` 替身）：

```bash
psql -d wardrobe_mvp_006 -v ON_ERROR_STOP=1 -f supabase/tests/local_auth_bootstrap.sql
psql -d wardrobe_mvp_006 -v ON_ERROR_STOP=1 \
  -f supabase/migrations/000_auth_roles.sql \
  -f supabase/migrations/001_schema.sql \
  -f supabase/migrations/002_clothing_categories.sql \
  -f supabase/migrations/003_clothing_uploads.sql \
  -f supabase/migrations/004_clothing_entry.sql \
  -f supabase/migrations/005_revoke_attach_clothing_upload.sql \
  -f supabase/migrations/006_mvp_completion.sql
psql -d wardrobe_mvp_006 -v ON_ERROR_STOP=1 \
  -f supabase/tests/004_clothing_entry_test.sql \
  -f supabase/tests/006_mvp_completion_test.sql
```

验证时在 A 线容器库 `wardrobe`（`wardrobe-a-db-1`）上应用了 `006` 并执行了 `NOTIFY`。

## 行为摘要

- `DELETE /api/clothing/{id}` 调用 `delete_clothing`。详情页二次确认后回到 `/wardrobe`。
- `GET /api/clothing` 在 `categoryId`、`page` 之外接受 `q`、`brand`、`season`、`style`、`tagId`，条件同时生效，只返回当前用户未删除的衣物。
- `POST /api/tags`、`PATCH/DELETE /api/tags/{id}` 只处理本人且 `is_system = false` 的标签。重名（含系统标签）返回 409，系统标签返回 403，他人标签返回 404。表单内可新建并自动选中，没有独立标签页。
- `GET /api/stats/summary` 返回总数、本月新增（上海时区）、品牌数、品牌 Top 8、按 `category_id` 的分类分布、近 6 个月趋势，以及最多 10 条最近新增。图片地址为 `/api/clothing/uploads/{id}/image`。`/` 仍是介绍页。`/dashboard` 需要登录。
- `GET /api/auth/me`、`PATCH /api/auth/profile` 维护昵称。头像经 `sharp` 校验后写入私有桶 `users/{userId}/avatars/`，由 `GET /api/auth/avatar` 鉴权读取。桶策略未改为公开。
- `/dashboard`、`/wardrobe`、`/wardrobe/categories`、`/settings` 共用顶栏和移动端导航，可退出到 `/auth/login`。

## 验收

在 `nextjs/` 下：

| 命令 | 结果 |
| --- | --- |
| `npm test` | 4/4 通过 |
| `node scripts/verify-clothing-entry.mjs` | 34/34 通过 |
| `node scripts/verify-upload-rules.mjs` | 通过 |
| `npm run build` | 通过，Next.js `15.5.29` |
| `000`–`006` 与 `004`、`006` SQL 测试 | 通过 |

双账号 HTTP 复验（Next `127.0.0.1:3102`，Kong `8010`，MinIO `9000`）通过：

- 未登录访问 `/dashboard`、`/wardrobe`、`/settings` 为 307 到 `/auth/login`；`/` 为 200。
- 组合筛选总数为 1，另一账号同一查询总数为 0。
- 软删除后列表和统计不再包含该衣物，再次删除与跨账号删除均为 404。
- `authenticated` 经 PostgREST 直写 `clothing_items` 被拒绝。
- 自定义标签可创建、改名、删除；与系统标签重名 409；修改系统标签 403；修改他人标签 404。
- 昵称与私有头像保存后，`/api/auth/me` 与 `/api/auth/avatar` 仍能读到。

未用浏览器逐项点击删除弹窗和筛选栏。上述结果来自带会话 Cookie 的接口与页面重定向。

## 后续计划缺口：忘记密码与邮箱重置

未迁入 `app/auth/forgot-password/page.tsx`。当前本地 GoTrue 没有 SMTP，无法发送重置邮件。后续要单独做：

1. 为 GoTrue 配置 SMTP（主机、端口、账号、发件人、TLS）。
2. 增加忘记密码页，调用重置邮件接口，只接受站内回跳地址。
3. 增加邮件链接落地页，完成新密码设置并回到登录。
4. 用真实邮箱验证发信、过期链接和错误令牌；未配置 SMTP 时页面需明确不可用，而不是假装已发送。
