-- 004_clothing_entry.sql
-- C 线：衣物录入、查询与保存事务。
-- 依赖 001 业务表、002 分类表与回填、003 上传记录；按 002 → 003 → 004 顺序应用。
--
-- 交付内容：
--   1. 标签支持系统标签（无所有者）与用户标签，并预置风格/场景/季节系统标签。
--   2. 衣物新增 requestId 幂等键与规范化内容摘要。
--   3. create_clothing / update_clothing 事务入口：认领 requestId、校验分类/标签/图片归属，
--      在同一事务内创建衣物、绑定上传、写入标签关联；失败整体回滚。
--   4. 收紧 authenticated 对衣物与标签关联的直接写入，写入统一经事务入口。

-- ---------------------------------------------------------------------------
-- 1. 标签：系统标签 + 用户标签
-- ---------------------------------------------------------------------------

ALTER TABLE public.tags
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.tags
  ADD COLUMN is_system BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.tags
  ADD CONSTRAINT tags_system_owner_check CHECK (
    (is_system AND user_id IS NULL)
    OR (NOT is_system AND user_id IS NOT NULL)
  );

DROP INDEX IF EXISTS public.idx_tags_user_name;

CREATE UNIQUE INDEX tags_user_name_uidx
  ON public.tags (user_id, name)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX tags_system_name_uidx
  ON public.tags (lower(name))
  WHERE user_id IS NULL;

INSERT INTO public.tags (id, user_id, name, "group", is_system)
VALUES
  ('b1000000-0000-4000-8000-000000000001', NULL, '商务', '风格', true),
  ('b1000000-0000-4000-8000-000000000002', NULL, '休闲', '风格', true),
  ('b1000000-0000-4000-8000-000000000003', NULL, '运动', '风格', true),
  ('b1000000-0000-4000-8000-000000000004', NULL, '极简', '风格', true),
  ('b1000000-0000-4000-8000-000000000005', NULL, '工装', '风格', true),
  ('b1000000-0000-4000-8000-000000000006', NULL, '优雅', '风格', true),
  ('b1000000-0000-4000-8000-000000000011', NULL, '通勤', '场景', true),
  ('b1000000-0000-4000-8000-000000000012', NULL, '约会', '场景', true),
  ('b1000000-0000-4000-8000-000000000013', NULL, '旅行', '场景', true),
  ('b1000000-0000-4000-8000-000000000021', NULL, '春', '季节', true),
  ('b1000000-0000-4000-8000-000000000022', NULL, '夏', '季节', true),
  ('b1000000-0000-4000-8000-000000000023', NULL, '秋', '季节', true),
  ('b1000000-0000-4000-8000-000000000024', NULL, '冬', '季节', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users can view own tags" ON public.tags;
CREATE POLICY "Users can view own tags or system tags" ON public.tags
  FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 2. 衣物：requestId 幂等键与内容摘要
-- ---------------------------------------------------------------------------

ALTER TABLE public.clothing_items
  ADD COLUMN request_id UUID;

ALTER TABLE public.clothing_items
  ADD COLUMN request_hash TEXT;

ALTER TABLE public.clothing_items
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX clothing_items_user_request_uidx
  ON public.clothing_items (user_id, request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX clothing_items_user_created_idx
  ON public.clothing_items (user_id, created_at DESC, id DESC);

-- ---------------------------------------------------------------------------
-- 3. 事务入口：创建
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_clothing(
  p_name TEXT,
  p_category_id UUID,
  p_upload_id UUID,
  p_request_id UUID,
  p_brand TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL,
  p_style TEXT DEFAULT NULL,
  p_season TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_tag_ids UUID[] DEFAULT '{}'
)
RETURNS TABLE (item JSONB, replayed BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_name TEXT := btrim(coalesce(p_name, ''));
  v_brand TEXT := nullif(btrim(coalesce(p_brand, '')), '');
  v_color TEXT := nullif(btrim(coalesce(p_color, '')), '');
  v_style TEXT := nullif(btrim(coalesce(p_style, '')), '');
  v_season TEXT := nullif(btrim(coalesce(p_season, '')), '');
  v_notes TEXT := nullif(btrim(coalesce(p_notes, '')), '');
  v_tags UUID[];
  v_hash TEXT;
  v_existing public.clothing_items;
  v_upload public.clothing_uploads;
  v_item public.clothing_items;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'CLOTHING_AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'CLOTHING_REQUEST_ID_REQUIRED' USING ERRCODE = '22023';
  END IF;

  IF v_name = '' OR char_length(v_name) > 200 THEN
    RAISE EXCEPTION 'CLOTHING_NAME_INVALID' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(v_brand, '')) > 100 THEN
    RAISE EXCEPTION 'CLOTHING_BRAND_INVALID' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(v_color, '')) > 50 THEN
    RAISE EXCEPTION 'CLOTHING_COLOR_INVALID' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(v_style, '')) > 50 THEN
    RAISE EXCEPTION 'CLOTHING_STYLE_INVALID' USING ERRCODE = '22023';
  END IF;
  IF char_length(coalesce(v_season, '')) > 20 THEN
    RAISE EXCEPTION 'CLOTHING_SEASON_INVALID' USING ERRCODE = '22023';
  END IF;

  v_tags := ARRAY(
    SELECT DISTINCT tag_id FROM unnest(coalesce(p_tag_ids, '{}'::UUID[])) AS tag_id
    ORDER BY tag_id
  );

  v_hash := md5(
    jsonb_build_object(
      'name', v_name,
      'categoryId', p_category_id,
      'uploadId', p_upload_id,
      'brand', v_brand,
      'color', v_color,
      'style', v_style,
      'season', v_season,
      'notes', v_notes,
      'tagIds', to_jsonb(v_tags)
    )::TEXT
  );

  -- 已成功的键先判断重放，再检查图片状态。
  SELECT * INTO v_existing
  FROM public.clothing_items
  WHERE user_id = v_user AND request_id = p_request_id;

  IF FOUND THEN
    IF v_existing.request_hash = v_hash THEN
      RETURN QUERY SELECT to_jsonb(v_existing), true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'CLOTHING_REQUEST_ID_CONFLICT' USING ERRCODE = 'P0001';
  END IF;

  IF p_category_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.clothing_categories AS categories
    WHERE categories.id = p_category_id
      AND (categories.owner_id IS NULL OR categories.owner_id = v_user)
  ) THEN
    RAISE EXCEPTION 'CLOTHING_CATEGORY_INVALID' USING ERRCODE = '22023';
  END IF;

  IF array_length(v_tags, 1) IS NOT NULL THEN
    IF (
      SELECT count(*)
      FROM public.tags AS tags
      WHERE tags.id = ANY(v_tags)
        AND (tags.is_system OR tags.user_id = v_user)
    ) <> array_length(v_tags, 1) THEN
      RAISE EXCEPTION 'CLOTHING_TAGS_INVALID' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- 以唯一约束认领 (user_id, request_id)：并发重放等待首个事务结束后回读。
  BEGIN
    INSERT INTO public.clothing_items (
      user_id, name, category_id, brand, color, style, season, notes,
      request_id, request_hash
    )
    VALUES (
      v_user, v_name, p_category_id, v_brand, v_color, v_style, v_season, v_notes,
      p_request_id, v_hash
    )
    RETURNING * INTO v_item;
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_item
    FROM public.clothing_items
    WHERE user_id = v_user AND request_id = p_request_id;

    IF NOT FOUND THEN
      RAISE;
    END IF;
    IF v_item.request_hash = v_hash THEN
      RETURN QUERY SELECT to_jsonb(v_item), true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'CLOTHING_REQUEST_ID_CONFLICT' USING ERRCODE = 'P0001';
  END;

  -- 锁住上传记录：同一图片只能绑定一件衣物。
  SELECT * INTO v_upload
  FROM public.clothing_uploads
  WHERE id = p_upload_id
  FOR UPDATE;

  IF NOT FOUND OR v_upload.user_id <> v_user THEN
    RAISE EXCEPTION 'CLOTHING_UPLOAD_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_upload.status = 'attached' THEN
    RAISE EXCEPTION 'CLOTHING_UPLOAD_ALREADY_USED' USING ERRCODE = 'P0001';
  END IF;

  IF v_upload.status <> 'ready'
    OR v_upload.expires_at IS NULL
    OR v_upload.expires_at <= now() THEN
    RAISE EXCEPTION 'CLOTHING_UPLOAD_UNAVAILABLE' USING ERRCODE = '22023';
  END IF;

  UPDATE public.clothing_uploads
  SET status = 'attached',
      clothing_id = v_item.id,
      expires_at = NULL,
      updated_at = now()
  WHERE id = v_upload.id;

  IF array_length(v_tags, 1) IS NOT NULL THEN
    INSERT INTO public.clothing_tags (clothing_id, tag_id)
    SELECT v_item.id, tag_id FROM unnest(v_tags) AS tag_id;
  END IF;

  RETURN QUERY SELECT to_jsonb(v_item), false;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. 事务入口：更新
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_clothing(
  p_id UUID,
  p_patch JSONB,
  p_tag_ids UUID[] DEFAULT NULL
)
RETURNS TABLE (item JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_item public.clothing_items;
  v_name TEXT;
  v_category_id UUID;
  v_text TEXT;
  v_tags UUID[];
  v_key TEXT;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'CLOTHING_AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'CLOTHING_PATCH_INVALID' USING ERRCODE = '22023';
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_patch)
  LOOP
    IF v_key NOT IN ('name', 'categoryId', 'brand', 'color', 'style', 'season', 'notes') THEN
      RAISE EXCEPTION 'CLOTHING_PATCH_INVALID' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT * INTO v_item
  FROM public.clothing_items
  WHERE id = p_id AND user_id = v_user AND is_deleted = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CLOTHING_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF p_patch ? 'name' THEN
    IF jsonb_typeof(p_patch -> 'name') <> 'string' THEN
      RAISE EXCEPTION 'CLOTHING_NAME_INVALID' USING ERRCODE = '22023';
    END IF;
    v_name := btrim(p_patch ->> 'name');
    IF v_name = '' OR char_length(v_name) > 200 THEN
      RAISE EXCEPTION 'CLOTHING_NAME_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.name := v_name;
  END IF;

  IF p_patch ? 'categoryId' THEN
    IF jsonb_typeof(p_patch -> 'categoryId') <> 'string'
      OR NOT (p_patch ->> 'categoryId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'CLOTHING_CATEGORY_INVALID' USING ERRCODE = '22023';
    END IF;
    v_category_id := (p_patch ->> 'categoryId')::UUID;
    IF NOT EXISTS (
      SELECT 1
      FROM public.clothing_categories AS categories
      WHERE categories.id = v_category_id
        AND (categories.owner_id IS NULL OR categories.owner_id = v_user)
    ) THEN
      RAISE EXCEPTION 'CLOTHING_CATEGORY_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.category_id := v_category_id;
  END IF;

  IF p_patch ? 'brand' THEN
    v_text := nullif(btrim(coalesce(p_patch ->> 'brand', '')), '');
    IF char_length(coalesce(v_text, '')) > 100 THEN
      RAISE EXCEPTION 'CLOTHING_BRAND_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.brand := v_text;
  END IF;

  IF p_patch ? 'color' THEN
    v_text := nullif(btrim(coalesce(p_patch ->> 'color', '')), '');
    IF char_length(coalesce(v_text, '')) > 50 THEN
      RAISE EXCEPTION 'CLOTHING_COLOR_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.color := v_text;
  END IF;

  IF p_patch ? 'style' THEN
    v_text := nullif(btrim(coalesce(p_patch ->> 'style', '')), '');
    IF char_length(coalesce(v_text, '')) > 50 THEN
      RAISE EXCEPTION 'CLOTHING_STYLE_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.style := v_text;
  END IF;

  IF p_patch ? 'season' THEN
    v_text := nullif(btrim(coalesce(p_patch ->> 'season', '')), '');
    IF char_length(coalesce(v_text, '')) > 20 THEN
      RAISE EXCEPTION 'CLOTHING_SEASON_INVALID' USING ERRCODE = '22023';
    END IF;
    v_item.season := v_text;
  END IF;

  IF p_patch ? 'notes' THEN
    v_item.notes := nullif(btrim(coalesce(p_patch ->> 'notes', '')), '');
  END IF;

  UPDATE public.clothing_items
  SET name = v_item.name,
      category_id = v_item.category_id,
      brand = v_item.brand,
      color = v_item.color,
      style = v_item.style,
      season = v_item.season,
      notes = v_item.notes,
      updated_at = now()
  WHERE id = v_item.id
  RETURNING * INTO v_item;

  IF p_tag_ids IS NOT NULL THEN
    v_tags := ARRAY(
      SELECT DISTINCT tag_id FROM unnest(p_tag_ids) AS tag_id
      ORDER BY tag_id
    );

    IF array_length(v_tags, 1) IS NOT NULL THEN
      IF (
        SELECT count(*)
        FROM public.tags AS tags
        WHERE tags.id = ANY(v_tags)
          AND (tags.is_system OR tags.user_id = v_user)
      ) <> array_length(v_tags, 1) THEN
        RAISE EXCEPTION 'CLOTHING_TAGS_INVALID' USING ERRCODE = '22023';
      END IF;
    END IF;

    DELETE FROM public.clothing_tags WHERE clothing_id = v_item.id;

    IF array_length(v_tags, 1) IS NOT NULL THEN
      INSERT INTO public.clothing_tags (clothing_id, tag_id)
      SELECT v_item.id, tag_id FROM unnest(v_tags) AS tag_id;
    END IF;
  END IF;

  RETURN QUERY SELECT to_jsonb(v_item);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. 权限：写入只经事务入口
-- ---------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.clothing_items, public.clothing_tags, public.tags,
     public.clothing_categories, public.clothing_uploads
  TO service_role;

GRANT SELECT
  ON public.clothing_items, public.clothing_tags, public.tags,
     public.clothing_categories, public.clothing_uploads
  TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.clothing_items FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.clothing_tags FROM authenticated, anon;

REVOKE ALL ON FUNCTION public.create_clothing(
  TEXT, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID[]
) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.update_clothing(UUID, JSONB, UUID[]) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_clothing(
  TEXT, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID[]
) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.update_clothing(UUID, JSONB, UUID[]) TO authenticated, service_role;
