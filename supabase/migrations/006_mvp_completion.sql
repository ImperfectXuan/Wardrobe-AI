-- 006_mvp_completion.sql
-- MVP 补齐：衣物软删除事务入口、设置页首次写入 profiles。
-- 不修改 000–005。authenticated 对 clothing_items 的直写权限保持收回。
--
-- 迁移应用到已运行的 PostgREST 后执行：
--   NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 1. 软删除：仅本人、且尚未删除的衣物
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_clothing(p_clothing_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_owner UUID;
  v_deleted BOOLEAN;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'CLOTHING_AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  SELECT items.user_id, COALESCE(items.is_deleted, false)
  INTO v_owner, v_deleted
  FROM public.clothing_items AS items
  WHERE items.id = p_clothing_id
  FOR UPDATE;

  -- 不存在、已删除、跨账号使用同一错误码，避免泄露他人数据。
  IF NOT FOUND OR v_owner IS DISTINCT FROM v_user OR v_deleted THEN
    RAISE EXCEPTION 'CLOTHING_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.clothing_items
  SET is_deleted = true,
      updated_at = now()
  WHERE id = p_clothing_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_clothing(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_clothing(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_clothing(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. profiles：设置页首次 upsert 需要 INSERT
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Users can insert own profiles'
  ) THEN
    CREATE POLICY "Users can insert own profiles" ON public.profiles
      FOR INSERT
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- 本文件不授予 authenticated 对 clothing_items 的 INSERT/UPDATE/DELETE。
