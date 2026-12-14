// C 线前端逻辑验证：在 nextjs/ 下执行 `node scripts/verify-clothing-entry.mjs`。
// 覆盖请求校验、AI 建议回填规则、DTO 映射与分页解析（不依赖网络与数据库）。

import assert from "node:assert/strict";
import {
  applySuggestions,
  parseCreateClothingBody,
  parsePage,
  parseUpdateClothingBody,
  toClothingItem,
} from "../lib/clothing/entries.ts";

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

const failed = results.filter((result) => !result.ok);
console.log("");
console.log(`verify-clothing-entry: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  process.exitCode = 1;
}
