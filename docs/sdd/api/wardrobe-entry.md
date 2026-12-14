# 衣物录入与分类共享契约

本页用于并行开发时固定调用方式、权限和字段。账号来源为 Supabase 会话。JSON 字段使用 camelCase，标识为 UUID 字符串，时间为 UTC ISO 8601。成功返回各接口列出的正文，`204` 无正文。失败正文统一为 `{ "error": { "code": "VALIDATION_ERROR", "message": "请选择分类", "field": "categoryId" } }`，无对应字段时省略 `field`。

## 分类与标签

- `GET /api/categories` 返回 `200 { items: Category[] }`。`Category` 为 `{ id, name, isDefault }`。`POST /api/categories` 与 `PATCH /api/categories/{id}` 接收 `{ name }`，响应分别为 `201 Category` 与 `200 Category`。`DELETE /api/categories/{id}` 成功返回 `204`。
- 统一错误为 `400 VALIDATION_ERROR`、`401 AUTH_REQUIRED`、`403 DEFAULT_CATEGORY_READ_ONLY`、`404 NOT_FOUND`、`409 CATEGORY_NAME_EXISTS`、`409 CATEGORY_IN_USE`。无权读取的分类按不存在处理。
- `GET /api/tags` 返回 `200 { items: Tag[] }`。`Tag` 为 `{ id, name, group, isSystem }`。系统标签与当前用户标签可选。现有标签名归属和默认 `group` 保持兼容。

## 图片

- `POST /api/clothing/uploads` 接收 `multipart/form-data`，字段 `file` 只允许一个文件。成功返回 `201 { uploadId, previewUrl }`，`previewUrl` 为同源相对路径 `/api/clothing/uploads/{uploadId}/image`。`GET` 此地址返回 `200` 图片正文。私有内容响应使用 `Cache-Control: private, no-store`。
- 恰好 `10,485,760` 字节可接受。空文件、无法解码或多文件为 `400 INVALID_IMAGE`，不支持的实际格式为 `415 UNSUPPORTED_IMAGE_TYPE`，超限为 `413 IMAGE_TOO_LARGE`，存储暂不可用为 `503 STORAGE_UNAVAILABLE`。其他账号的上传 ID 统一返回 `404 NOT_FOUND`，自己的临时图过期返回 `410 UPLOAD_EXPIRED`。

## 衣物

`ClothingItem` 见以下最小联调样例。可选文本和历史缺失的 `imageUrl` 使用 `null`，`tags` 始终为数组。

```json
{
  "id": "10000000-0000-4000-8000-000000000001",
  "name": "黑色外套",
  "category": { "id": "10000000-0000-4000-8000-000000000002", "name": "外套", "isDefault": true },
  "imageUrl": "/api/clothing/uploads/10000000-0000-4000-8000-000000000003/image",
  "brand": null,
  "color": "黑色",
  "style": null,
  "season": null,
  "notes": null,
  "tags": [],
  "createdAt": "2026-12-14T01:00:00Z"
}
```

- `POST /api/clothing` 必填 `name`、`categoryId`、`uploadId`、`requestId`。选填 `brand`、`color`、`style`、`season`、`notes` 和 `tagIds`。首次返回 `201 ClothingItem`，同键同请求重放返回 `200 ClothingItem`。已经保存成功的键须先执行重放判断，再检查图片当前状态。
- `GET /api/clothing` 接受 `categoryId` 和 `page`，默认第 1 页，每页 20 条。返回 `200 { items: ClothingItem[], page, pageSize, total }`。可访问分类无结果时返回空数组。无权访问的分类返回 `404`。排序为 `createdAt DESC, id DESC`。
- `GET /api/clothing/{id}` 和 `PATCH /api/clothing/{id}` 均返回 `200 ClothingItem`。PATCH 接收 `name`、`categoryId` 和上述选填字段中的任意子集。字段缺省保持原值，可选文本用 `null` 清空，`tagIds: []` 清空关联。编辑页展示原照片，首版换图发生在新增保存前。
- 校验失败为 `400 VALIDATION_ERROR`，无权访问或资源不存在为 `404 NOT_FOUND`。同一 `requestId` 提交不同内容为 `409 REQUEST_ID_CONFLICT`。同一上传被另一次创建消耗为 `409 UPLOAD_ALREADY_USED`。无法确认本次保存是否成功时，客户端按原请求重试。

## AI 识别与表单

- `POST /api/clothing/ai/recognize` 接收 `{ uploadId }`。成功返回 `200 { categoryId, color, style, season, material }`，无法给出某个建议时该值为 `null`。识别失败或响应异常为 `502 RECOGNITION_FAILED`，模型超时为 `504 RECOGNITION_TIMEOUT`。图片归属和过期沿用图片接口语义。
- 图片组件通过 `onUploaded({ uploadId, previewUrl })` 交给表单。选择新图时表单清空当前 `uploadId` 并临时禁用保存，直到新图上传成功。AI 组件接收当前 `uploadId`，通过 `onSuggest({ uploadId, suggestions })` 交付建议。表单只接收与当前图片匹配的建议，自动回填空且未编辑过的字段。材质由 AI 组件展示，标签从标签选项手动选择。
