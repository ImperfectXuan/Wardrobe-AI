-- 004_clothing_entry_test.sql
-- 本地 PostgreSQL 验证：在 001 → 002 → 003 → 004 之后执行。
--   createdb wardrobe_c_test
--   psql -d wardrobe_c_test -f supabase/tests/local_auth_bootstrap.sql
--   psql -d wardrobe_c_test -f supabase/migrations/001_schema.sql
--   psql -d wardrobe_c_test -f supabase/migrations/002_clothing_categories.sql
--   psql -d wardrobe_c_test -f supabase/migrations/003_clothing_uploads.sql
--   psql -d wardrobe_c_test -f supabase/migrations/004_clothing_entry.sql
--   psql -d wardrobe_c_test -v ON_ERROR_STOP=1 -f supabase/tests/004_clothing_entry_test.sql
-- 覆盖：保存事务、requestId 幂等与冲突、标签失败回滚、下载复用、账号隔离、改类。

\set ON_ERROR_STOP on

BEGIN;

TRUNCATE public.clothing_tags, public.clothing_uploads, public.clothing_items,
         public.clothing_categories, public.tags, auth.users CASCADE;
DELETE FROM public.tags WHERE user_id IS NULL;
DELETE FROM public.clothing_categories WHERE owner_id IS NULL;

INSERT INTO public.clothing_categories (id, name, normalized_name, owner_id, sort_order)
VALUES
  ('a1000000-0000-4000-8000-000000000001', '上衣', '上衣', NULL, 1),
  ('a1000000-0000-4000-8000-000000000002', '裤子', '裤子', NULL, 2),
  ('a1000000-0000-4000-8000-000000000003', '外套', '外套', NULL, 3),
  ('a1000000-0000-4000-8000-000000000004', '鞋子', '鞋子', NULL, 4),
  ('a1000000-0000-4000-8000-000000000005', '配饰', '配饰', NULL, 5);

INSERT INTO public.tags (id, user_id, name, "group", is_system)
VALUES
  ('b1000000-0000-4000-8000-000000000001', NULL, '商务', '风格', true),
  ('b1000000-0000-4000-8000-000000000021', NULL, '春', '季节', true);

INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'a@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'b@example.test');

INSERT INTO public.clothing_categories (id, name, normalized_name, owner_id, sort_order)
VALUES
  ('41000000-0000-4000-8000-000000000001', '雨具', '雨具', '11111111-1111-4111-8111-111111111111', 100);

INSERT INTO public.tags (id, user_id, name, "group", is_system)
VALUES
  ('42000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '面试', '自定义', false);

INSERT INTO public.clothing_uploads (id, user_id, object_key, media_type, byte_size, status, expires_at)
VALUES
  ('31000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'users/a/uploads/1.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour'),
  ('31000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'users/a/uploads/2.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour'),
  ('31000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'users/a/uploads/3.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour'),
  ('31000000-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222', 'users/b/uploads/1.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour');

-- ---------------------------------------------------------------------------
-- 1. 创建 + 重放幂等
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_row record;
  v_item jsonb;
  v_replayed boolean;
  v_first_id uuid;
  v_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);

  SELECT * INTO v_row
  FROM public.create_clothing(
    p_name := '  黑色外套  ',
    p_category_id := 'a1000000-0000-4000-8000-000000000003',
    p_upload_id := '31000000-0000-4000-8000-000000000001',
    p_request_id := '51000000-0000-4000-8000-000000000001',
    p_color := '黑色',
    p_tag_ids := ARRAY[
      'b1000000-0000-4000-8000-000000000001',
      '42000000-0000-4000-8000-000000000001'
    ]::uuid[]
  );

  v_item := v_row.item;
  v_replayed := v_row.replayed;

  IF v_replayed IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'assert: first create must not be replay';
  END IF;
  IF v_item ->> 'name' <> '黑色外套' THEN
    RAISE EXCEPTION 'assert: name should be trimmed, got %', v_item ->> 'name';
  END IF;
  IF v_item -> 'request_hash' IS NULL OR v_item ->> 'request_id' IS NULL THEN
    RAISE EXCEPTION 'assert: request id/hash must be stored';
  END IF;
  v_first_id := (v_item ->> 'id')::uuid;

  -- 同一 requestId 与同一内容：返回同一条记录，不新增。
  SELECT * INTO v_row
  FROM public.create_clothing(
    p_name := '黑色外套',
    p_category_id := 'a1000000-0000-4000-8000-000000000003',
    p_upload_id := '31000000-0000-4000-8000-000000000001',
    p_request_id := '51000000-0000-4000-8000-000000000001',
    p_color := '黑色',
    p_tag_ids := ARRAY[
      'b1000000-0000-4000-8000-000000000001',
      '42000000-0000-4000-8000-000000000001'
    ]::uuid[]
  );

  v_item := v_row.item;
  v_replayed := v_row.replayed;

  IF v_replayed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'assert: second create with same requestId must be replay';
  END IF;
  IF (v_item ->> 'id')::uuid <> v_first_id THEN
    RAISE EXCEPTION 'assert: replay must return the original item';
  END IF;

  SELECT count(*) INTO v_count FROM public.clothing_items
  WHERE user_id = '11111111-1111-4111-8111-111111111111';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'assert: expected 1 item, got %', v_count;
  END IF;

  IF (SELECT status FROM public.clothing_uploads WHERE id = '31000000-0000-4000-8000-000000000001') <> 'attached' THEN
    RAISE EXCEPTION 'assert: upload must be attached';
  END IF;
  IF (SELECT clothing_id FROM public.clothing_uploads WHERE id = '31000000-0000-4000-8000-000000000001') <> v_first_id THEN
    RAISE EXCEPTION 'assert: upload must bind the created item';
  END IF;
  IF (SELECT count(*) FROM public.clothing_tags WHERE clothing_id = v_first_id) <> 2 THEN
    RAISE EXCEPTION 'assert: expected 2 tag links';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. 同一 requestId 不同内容 → REQUEST_ID_CONFLICT
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '白色外套',
      p_category_id := 'a1000000-0000-4000-8000-000000000003',
      p_upload_id := '31000000-0000-4000-8000-000000000001',
      p_request_id := '51000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_REQUEST_ID_CONFLICT';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_REQUEST_ID_CONFLICT' THEN
      RAISE;
    END IF;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 3. 标签关联失败 → 衣物与图片绑定整体回滚
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '回滚测试',
      p_category_id := 'a1000000-0000-4000-8000-000000000003',
      p_upload_id := '31000000-0000-4000-8000-000000000002',
      p_request_id := '51000000-0000-4000-8000-000000000002',
      p_tag_ids := ARRAY['99999999-9999-4999-8999-999999999999']::uuid[]
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_TAGS_INVALID';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_TAGS_INVALID' THEN
      RAISE;
    END IF;
  END;

  SELECT count(*) INTO v_count FROM public.clothing_items WHERE name = '回滚测试';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'assert: item must roll back, got %', v_count;
  END IF;
  IF (SELECT status FROM public.clothing_uploads WHERE id = '31000000-0000-4000-8000-000000000002') <> 'ready' THEN
    RAISE EXCEPTION 'assert: upload must stay ready after rollback';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.clothing_items
    WHERE user_id = '11111111-1111-4111-8111-111111111111'
      AND request_id = '51000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'assert: failed transaction must not consume requestId';
  END IF;

  -- 失败后可用同一图片与同一 requestId 重试成功。
  PERFORM * FROM public.create_clothing(
    p_name := '回滚测试',
    p_category_id := 'a1000000-0000-4000-8000-000000000003',
    p_upload_id := '31000000-0000-4000-8000-000000000002',
    p_request_id := '51000000-0000-4000-8000-000000000002'
  );
  IF (SELECT status FROM public.clothing_uploads WHERE id = '31000000-0000-4000-8000-000000000002') <> 'attached' THEN
    RAISE EXCEPTION 'assert: retry must attach the upload';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. 同一上传被另一次创建消耗 → UPLOAD_ALREADY_USED
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '复用图片',
      p_category_id := 'a1000000-0000-4000-8000-000000000003',
      p_upload_id := '31000000-0000-4000-8000-000000000001',
      p_request_id := '51000000-0000-4000-8000-000000000003'
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_UPLOAD_ALREADY_USED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_UPLOAD_ALREADY_USED' THEN
      RAISE;
    END IF;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 5. 账号隔离：分类、图片、衣物
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);

  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '越权分类',
      p_category_id := '41000000-0000-4000-8000-000000000001', -- A 的自定义分类
      p_upload_id := '31000000-0000-4000-8000-000000000004',
      p_request_id := '52000000-0000-4000-8000-000000000001'
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_CATEGORY_INVALID';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_CATEGORY_INVALID' THEN
      RAISE;
    END IF;
  END;

  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '越权图片',
      p_category_id := 'a1000000-0000-4000-8000-000000000003',
      p_upload_id := '31000000-0000-4000-8000-000000000003', -- A 的上传
      p_request_id := '52000000-0000-4000-8000-000000000002'
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_UPLOAD_NOT_FOUND';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_UPLOAD_NOT_FOUND' THEN
      RAISE;
    END IF;
  END;

  BEGIN
    PERFORM * FROM public.update_clothing(
      p_id := (SELECT id FROM public.clothing_items WHERE user_id = '11111111-1111-4111-8111-111111111111' LIMIT 1),
      p_patch := '{"name":"被篡改"}'::jsonb
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_NOT_FOUND';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_NOT_FOUND' THEN
      RAISE;
    END IF;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 6. 编辑改类 + 标签替换
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_row record;
  v_item jsonb;
  v_id uuid;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
  SELECT id INTO v_id FROM public.clothing_items
  WHERE user_id = '11111111-1111-4111-8111-111111111111' AND name = '黑色外套';

  SELECT * INTO v_row FROM public.update_clothing(
    p_id := v_id,
    p_patch := '{"name":"雨衣","categoryId":"41000000-0000-4000-8000-000000000001","color":null,"brand":"示例"}'::jsonb,
    p_tag_ids := ARRAY['b1000000-0000-4000-8000-000000000021']::uuid[]
  );

  v_item := v_row.item;

  IF (v_item ->> 'category_id')::uuid <> '41000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'assert: category not updated';
  END IF;
  IF v_item -> 'color' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'assert: null must clear optional text';
  END IF;
  IF v_item ->> 'brand' <> '示例' THEN
    RAISE EXCEPTION 'assert: brand not updated';
  END IF;
  IF (SELECT count(*) FROM public.clothing_tags WHERE clothing_id = v_id) <> 1 THEN
    RAISE EXCEPTION 'assert: tags must be replaced';
  END IF;

  -- 缺省字段保持原值；空数组清空标签。
  SELECT * INTO v_row FROM public.update_clothing(
    p_id := v_id,
    p_patch := '{}'::jsonb,
    p_tag_ids := '{}'::uuid[]
  );
  v_item := v_row.item;

  IF v_item ->> 'name' <> '雨衣' OR v_item ->> 'brand' <> '示例' THEN
    RAISE EXCEPTION 'assert: omitted fields must keep values';
  END IF;
  IF EXISTS (SELECT 1 FROM public.clothing_tags WHERE clothing_id = v_id) THEN
    RAISE EXCEPTION 'assert: empty tagIds must clear links';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 7. 必填校验
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
  BEGIN
    PERFORM * FROM public.create_clothing(
      p_name := '   ',
      p_category_id := 'a1000000-0000-4000-8000-000000000003',
      p_upload_id := '31000000-0000-4000-8000-000000000003',
      p_request_id := '51000000-0000-4000-8000-000000000009'
    );
    RAISE EXCEPTION 'assert: expected CLOTHING_NAME_INVALID';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_NAME_INVALID' THEN
      RAISE;
    END IF;
  END;
END $$;

ROLLBACK;

\echo '004_clothing_entry_test: all assertions passed'
