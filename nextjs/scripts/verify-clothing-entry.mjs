// C 线前端逻辑验证：在 nextjs/ 下执行 `node scripts/verify-clothing-entry.mjs`。
// 覆盖请求校验、AI 建议回填/采用规则、保存重试标识、DTO 映射与分页解析（不依赖网络与数据库）。

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseClothingListFilters,
  parsePage,
  parseTagName,
  toClothingItem,
  wardrobeHref,
  parseCreateClothingBody,
  parseUpdateClothingBody,
  applySuggestions,
  canAdoptSuggestion,
} from "../lib/clothing/entries.ts";
import {
  buildCreateRequest,
  classifyCreateResponse,
} from "../lib/clothing/submission.ts";
import { avatarPreviewFor } from "../lib/avatar-preview.ts";

const results = [];

function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  ✗ ${name}`);
    console.log(error instanceof Error ? error.message : String(error));
  }
}

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "a1000000-0000-4000-8000-000000000003";
const UPLOAD_ID = "31000000-0000-4000-8000-000000000001";
const REQUEST_ID = "51000000-0000-4000-8000-000000000001";
const TAG_A = "b1000000-0000-4000-8000-000000000001";
const TAG_B = "42000000-0000-4000-8000-000000000001";

function createBody(overrides = {}) {
  return {
    name: "  黑色外套  ",
    categoryId: CATEGORY_ID,
    uploadId: UPLOAD_ID,
    requestId: REQUEST_ID,
    brand: "  示例品牌 ",
    color: "",
    style: null,
    season: "冬",
    notes: null,
    tagIds: [TAG_A, TAG_A, TAG_B],
    ...overrides,
  };
}

console.log("parseCreateClothingBody");

check("规范化名称与选填文本，标签去重", () => {
  const parsed = parseCreateClothingBody(createBody());
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.name, "黑色外套");
  assert.equal(parsed.value.brand, "示例品牌");
  assert.equal(parsed.value.color, null);
  assert.equal(parsed.value.style, null);
  assert.deepEqual(parsed.value.tagIds, [TAG_A, TAG_B]);
});

check("空白名称被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ name: "   " }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "name");
});

check("缺少分类被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ categoryId: undefined }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "categoryId");
});

check("缺少图片被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ uploadId: null }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "uploadId");
});

check("缺少 requestId 被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ requestId: "not-a-uuid" }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "requestId");
});

check("超长品牌被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ brand: "x".repeat(101) }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "brand");
});

check("非法标签被拒绝", () => {
  const parsed = parseCreateClothingBody(createBody({ tagIds: ["bad-tag"] }));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "tagIds");
});

check("非对象请求体被拒绝", () => {
  assert.equal(parseCreateClothingBody(null).ok, false);
  assert.equal(parseCreateClothingBody([]).ok, false);
  assert.equal(parseCreateClothingBody("x").ok, false);
});

console.log("parseUpdateClothingBody");

check("PATCH 只提交出现的字段，tagIds 空数组表示清空", () => {
  const parsed = parseUpdateClothingBody({ name: " 雨衣 ", tagIds: [] });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value.patch, { name: "雨衣" });
  assert.deepEqual(parsed.value.tagIds, []);
});

check("PATCH 未提交 tagIds 时为 undefined（保持原关联）", () => {
  const parsed = parseUpdateClothingBody({ color: "黑色" });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.tagIds, undefined);
  assert.deepEqual(parsed.value.patch, { color: "黑色" });
});

check("PATCH 空对象被拒绝", () => {
  assert.equal(parseUpdateClothingBody({}).ok, false);
});

check("PATCH 未知字段被拒绝", () => {
  const parsed = parseUpdateClothingBody({ uploadId: UPLOAD_ID });
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "uploadId");
});

check("PATCH 非法分类被拒绝", () => {
  const parsed = parseUpdateClothingBody({ categoryId: "abc" });
  assert.equal(parsed.ok, false);
  assert.equal(parsed.field, "categoryId");
});

console.log("applySuggestions（AI 建议回填）");

const baseTargets = { categoryId: "", color: "", style: "", season: "" };
const suggestions = {
  categoryId: CATEGORY_ID,
  color: "黑色",
  style: "商务",
  season: "冬",
};
const available = new Set([CATEGORY_ID]);

check("空且未编辑的字段被回填", () => {
  const merged = applySuggestions(baseTargets, new Set(), suggestions, available);
  assert.deepEqual(merged, {
    categoryId: CATEGORY_ID,
    color: "黑色",
    style: "商务",
    season: "冬",
  });
});

check("用户已编辑的字段不被覆盖", () => {
  const merged = applySuggestions(
    { ...baseTargets, color: "白色" },
    new Set(["color"]),
    suggestions,
    available
  );
  assert.equal(merged.color, "白色");
  assert.equal(merged.style, "商务");
});

check("非空字段即使未标记编辑也不覆盖", () => {
  const merged = applySuggestions(
    { ...baseTargets, style: "运动" },
    new Set(),
    suggestions,
    available
  );
  assert.equal(merged.style, "运动");
});

check("分类不在当前可选列表时忽略建议", () => {
  const merged = applySuggestions(baseTargets, new Set(), suggestions, new Set());
  assert.equal(merged.categoryId, "");
});

check("建议为 null 时保持原值", () => {
  const merged = applySuggestions(baseTargets, new Set(), {
    categoryId: null,
    color: null,
    style: null,
    season: null,
  }, available);
  assert.deepEqual(merged, baseTargets);
});

console.log("toClothingItem / parsePage");

check("已绑定上传时使用 uploadId 生成图片地址", () => {
  const dto = toClothingItem(
    {
      id: "10000000-0000-4000-8000-000000000001",
      user_id: USER_ID,
      name: "黑色外套",
      category_id: CATEGORY_ID,
      brand: null,
      color: "黑色",
      style: null,
      season: null,
      image_url: null,
      notes: null,
      is_deleted: false,
      created_at: "2026-12-14T01:00:00Z",
    },
    { id: CATEGORY_ID, name: "外套", isDefault: true },
    UPLOAD_ID,
    []
  );
  assert.equal(dto.imageUrl, `/api/clothing/uploads/${UPLOAD_ID}/image`);
  assert.equal(dto.category.name, "外套");
  assert.deepEqual(dto.tags, []);
});

check("历史记录无上传时回退 image_url，缺失为 null", () => {
  const row = {
    id: "10000000-0000-4000-8000-000000000002",
    user_id: USER_ID,
    name: "历史衣物",
    category_id: CATEGORY_ID,
    brand: null,
    color: null,
    style: null,
    season: null,
    image_url: "https://legacy.example.test/a.jpg",
    notes: null,
    is_deleted: false,
    created_at: "2026-12-14T01:00:00Z",
  };
  const category = { id: CATEGORY_ID, name: "外套", isDefault: true };
  assert.equal(toClothingItem(row, category, null, []).imageUrl, row.image_url);
  assert.equal(
    toClothingItem({ ...row, image_url: null }, category, null, []).imageUrl,
    null
  );
});

check("分页参数容错", () => {
  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage("0"), 1);
  assert.equal(parsePage("-3"), 1);
  assert.equal(parsePage("2.9"), 2);
  assert.equal(parsePage("abc"), 1);
});

console.log("C1 保存重试：冻结请求与结果分类");

check("创建请求包含 uploadId、requestId 与标签快照", () => {
  const snapshot = {
    name: "  黑色外套  ",
    categoryId: CATEGORY_ID,
    brand: "  示例 ",
    color: " 黑色 ",
    style: "",
    season: " 冬 ",
    notes: "   ",
    tagIds: [TAG_A, TAG_B],
    uploadId: UPLOAD_ID,
  };
  const request = buildCreateRequest(snapshot, REQUEST_ID);
  assert.equal(request.name, "黑色外套");
  assert.equal(request.brand, "示例");
  assert.equal(request.color, "黑色");
  assert.equal(request.style, null);
  assert.equal(request.season, "冬");
  assert.equal(request.notes, null);
  assert.equal(request.uploadId, UPLOAD_ID);
  assert.equal(request.requestId, REQUEST_ID);
  assert.deepEqual(request.tagIds, [TAG_A, TAG_B]);
});

check("冻结后修改表单内容不影响原请求", () => {
  const snapshot = {
    name: "黑色外套",
    categoryId: CATEGORY_ID,
    brand: "",
    color: "",
    style: "",
    season: "",
    notes: "",
    tagIds: [TAG_A],
    uploadId: UPLOAD_ID,
  };
  const request = buildCreateRequest(snapshot, REQUEST_ID);
  snapshot.name = "白色外套";
  snapshot.tagIds.push(TAG_B);
  snapshot.uploadId = "31000000-0000-4000-8000-0000000000ff";
  assert.equal(request.name, "黑色外套");
  assert.deepEqual(request.tagIds, [TAG_A]);
  assert.equal(request.uploadId, UPLOAD_ID);
  assert.equal(request.requestId, REQUEST_ID);
});

const RECORD_ID = "10000000-0000-4000-8000-000000000001";

check("成功且带有效记录 ID 视为已保存", () => {
  assert.equal(
    classifyCreateResponse({ ok: true, status: 201, recordId: RECORD_ID }),
    "saved"
  );
});

check("成功但响应体缺失/无有效 ID 进入未知确认", () => {
  assert.equal(classifyCreateResponse({ ok: true, status: 201, recordId: null }), "unknown");
  assert.equal(classifyCreateResponse({ ok: true, status: 200, recordId: "not-a-uuid" }), "unknown");
});

check("业务写入路径的明确拒绝可解除未知状态", () => {
  assert.equal(
    classifyCreateResponse({ ok: false, status: 400, errorCode: "VALIDATION_ERROR" }),
    "rejected"
  );
  assert.equal(
    classifyCreateResponse({ ok: false, status: 400, errorCode: "UPLOAD_ALREADY_USED" }),
    "rejected"
  );
  assert.equal(
    classifyCreateResponse({ ok: false, status: 409, errorCode: "REQUEST_ID_CONFLICT" }),
    "rejected"
  );
  assert.equal(
    classifyCreateResponse({ ok: false, status: 404, errorCode: "NOT_FOUND" }),
    "rejected"
  );
});

check("401/5xx/未知错误保留未知状态", () => {
  assert.equal(
    classifyCreateResponse({ ok: false, status: 401, errorCode: "AUTH_REQUIRED" }),
    "unknown"
  );
  assert.equal(classifyCreateResponse({ ok: false, status: 500 }), "unknown");
  assert.equal(classifyCreateResponse({ ok: false, status: 503 }), "unknown");
  assert.equal(
    classifyCreateResponse({ ok: false, status: 403, errorCode: "INTERNAL_ERROR" }),
    "unknown"
  );
});

console.log("C3 显式采用建议");

check("建议存在即可显式采用，不受手填值影响", () => {
  assert.equal(canAdoptSuggestion("蓝色"), true);
});

check("无建议时不可采用", () => {
  assert.equal(canAdoptSuggestion(null), false);
});

check("分类不在当前可选项时不可采用", () => {
  assert.equal(canAdoptSuggestion(CATEGORY_ID, new Set([CATEGORY_ID])), true);
  assert.equal(canAdoptSuggestion(CATEGORY_ID, new Set()), false);
});

console.log("列表筛选与标签名称");

check("组合筛选保留有效条件并解析分页", () => {
  const parsed = parseClothingListFilters({
    categoryId: CATEGORY_ID,
    q: "  外套  ",
    brand: "示例",
    season: "冬",
    style: "商务",
    tagId: TAG_A,
    page: "3",
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.deepEqual(parsed.value, {
    categoryId: CATEGORY_ID,
    q: "外套",
    brand: "示例",
    season: "冬",
    style: "商务",
    tagId: TAG_A,
    page: 3,
  });
});

check("非法标签与超长关键字被拒绝", () => {
  const tag = parseClothingListFilters({ tagId: "not-a-uuid", page: "1" });
  assert.equal(tag.ok, false);
  const query = parseClothingListFilters({ q: "名".repeat(201) });
  assert.equal(query.ok, false);
  assert.equal(parsePage(undefined), 1);
});

check("标签名称去空白并限制长度", () => {
  const parsed = parseTagName("  面试  ");
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.value, "面试");
  assert.equal(parseTagName("   ").ok, false);
  assert.equal(parseTagName("签".repeat(101)).ok, false);
});

check("筛选链接保留组合条件", () => {
  assert.equal(
    wardrobeHref("/wardrobe", {
      categoryId: CATEGORY_ID,
      q: "外套",
      brand: "示例",
      season: "冬",
      style: "商务",
      tagId: TAG_A,
      page: 2,
    }),
    `/wardrobe?categoryId=${CATEGORY_ID}&q=%E5%A4%96%E5%A5%97&brand=%E7%A4%BA%E4%BE%8B&season=%E5%86%AC&style=%E5%95%86%E5%8A%A1&tagId=${TAG_A}&page=2`
  );
});

check("按标签筛选与当前用户条件在同一条查询", () => {
  const source = readFileSync(new URL("../lib/clothing/entry-service.ts", import.meta.url), "utf8");
  const start = source.indexOf("export async function listClothing");
  const end = source.indexOf("export async function getClothing");
  const body = source.slice(start, end);
  assert.match(body, /clothing_tags!inner\(tag_id\)/);
  assert.match(body, /\.eq\("clothing_tags\.tag_id", options\.tagId\)/);
  assert.equal(body.includes('.from("clothing_tags")'), false);
});

check("统计只计已挂接上传并分页读取衣物", () => {
  const source = readFileSync(new URL("../lib/clothing/stats.ts", import.meta.url), "utf8");
  assert.match(source, /\.eq\("status", "attached"\)/);
  assert.match(source, /\.range\(offset, offset \+ POSTGREST_PAGE - 1\)/);
});

check("头像预览地址带对象版本且不暴露存储路径", () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const version = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const first = avatarPreviewFor(userId, `users/${userId}/avatars/${version}.png`);
  const second = avatarPreviewFor(userId, `users/${userId}/avatars/bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg`);
  assert.equal(first, `/api/auth/avatar?v=${version}`);
  assert.notEqual(first, second);
  assert.equal(first?.includes("users/"), false);
  assert.equal(avatarPreviewFor(userId, `users/22222222-2222-4222-8222-222222222222/avatars/${version}.png`), null);
});

const failed = results.filter((result) => !result.ok);
console.log("");
console.log(`verify-clothing-entry: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  process.exitCode = 1;
}
