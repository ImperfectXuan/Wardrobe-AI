import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  DEFAULT_CATEGORY_NAMES,
  conflictsWithDefaultName,
  mapCategoryDatabaseError,
  namesConflict,
  validateCategoryName,
} from "./rules.ts";

test("分类名去掉首尾空格后比较，大小写视为重名", () => {
  assert.equal(namesConflict("  Coat ", "coat"), true);
  assert.equal(namesConflict(" 雨具 ", "雨具"), true);
  assert.equal(namesConflict("雨具", "围巾"), false);
});

test("空白、超长分类名被拒绝，50 字名称可以保留", () => {
  assert.equal(validateCategoryName("   ").ok, false);
  assert.equal(validateCategoryName(null).ok, false);
  assert.equal(validateCategoryName("衣".repeat(51)).ok, false);

  const accepted = validateCategoryName(`  ${"衣".repeat(50)}  `);
  assert.equal(accepted.ok, true);
  if (accepted.ok) {
    assert.equal(accepted.value.name, "衣".repeat(50));
  }
});

test("与五个默认分类重名会被拒绝，改名沿用同一规则", () => {
  const sql = fs.readFileSync(
    new URL("../../../supabase/migrations/002_clothing_categories.sql", import.meta.url),
    "utf8"
  );
  const defaults = fs.readFileSync(new URL("./defaults.ts", import.meta.url), "utf8");
  for (const name of DEFAULT_CATEGORY_NAMES) {
    assert.match(sql, new RegExp(name));
  }
  assert.match(defaults, /a1000000-0000-4000-8000-000000000001/);
  assert.match(sql, /a1000000-0000-4000-8000-000000000001/);
  assert.equal(conflictsWithDefaultName(" 上衣 "), true);
  assert.equal(conflictsWithDefaultName("COAT"), false);
  const renamed = validateCategoryName("  雨具  ");
  assert.equal(renamed.ok, true);
  if (renamed.ok) {
    assert.equal(conflictsWithDefaultName(renamed.value.name), false);
  }
});

test("空分类删除成功，有引用或默认分类分别映射为占用和只读", () => {
  assert.deepEqual(mapCategoryDatabaseError("23503"), {
    status: 409,
    code: "CATEGORY_IN_USE",
    message: "请先处理该分类下的衣物",
  });
  assert.equal(mapCategoryDatabaseError("42501")?.code, "DEFAULT_CATEGORY_READ_ONLY");
  assert.equal(mapCategoryDatabaseError("23505")?.code, "CATEGORY_NAME_EXISTS");
  assert.equal(mapCategoryDatabaseError(undefined), null);
});
