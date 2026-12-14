-- 006_mvp_completion_test.sql
-- 在 000 → 006 之后执行。覆盖软删除归属、稳定错误码，以及 authenticated 仍不能直写衣物。

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'mvp-a@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'mvp-b@example.test');

INSERT INTO public.clothing_uploads (id, user_id, object_key, media_type, byte_size, status, expires_at)
VALUES
  ('61000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'users/a/uploads/mvp-1.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour'),
  ('61000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'users/a/uploads/mvp-2.jpg', 'image/jpeg', 1024, 'ready', now() + interval '1 hour');

DO $$
DECLARE
  v_row record;
  v_id UUID;
  v_deleted BOOLEAN;
  v_updated TIMESTAMPTZ;
  v_before TIMESTAMPTZ;
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.delete_clothing(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'assert: authenticated must execute delete_clothing';
  END IF;
  IF has_function_privilege('anon', 'public.delete_clothing(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'assert: anon must not execute delete_clothing';
  END IF;
  IF has_table_privilege('authenticated', 'public.clothing_items', 'INSERT')
     OR has_table_privilege('authenticated', 'public.clothing_items', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.clothing_items', 'DELETE') THEN
    RAISE EXCEPTION 'assert: authenticated must not write clothing_items';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'Users can insert own profiles'
      AND cmd = 'INSERT'
      AND with_check = '(auth.uid() = id)'
  ) THEN
    RAISE EXCEPTION 'assert: profiles insert policy missing';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

  SELECT * INTO v_row
  FROM public.create_clothing(
    p_name := '软删除样例',
    p_category_id := 'a1000000-0000-4000-8000-000000000001',
    p_upload_id := '61000000-0000-4000-8000-000000000001',
    p_request_id := '71000000-0000-4000-8000-000000000001'
  );
  v_id := (v_row.item ->> 'id')::uuid;

  UPDATE public.clothing_items
  SET updated_at = now() - interval '1 day'
  WHERE id = v_id;
  SELECT updated_at INTO v_before FROM public.clothing_items WHERE id = v_id;

  PERFORM public.delete_clothing(v_id);

  SELECT is_deleted, updated_at INTO v_deleted, v_updated
  FROM public.clothing_items
  WHERE id = v_id;

  IF v_deleted IS NOT TRUE THEN
    RAISE EXCEPTION 'assert: delete_clothing must soft-delete';
  END IF;
  IF v_updated <= v_before THEN
    RAISE EXCEPTION 'assert: delete_clothing must refresh updated_at';
  END IF;

  BEGIN
    PERFORM public.delete_clothing(v_id);
    RAISE EXCEPTION 'assert: expected CLOTHING_NOT_FOUND for deleted item';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_NOT_FOUND' THEN
      RAISE;
    END IF;
  END;

  SELECT * INTO v_row
  FROM public.create_clothing(
    p_name := '跨账号样例',
    p_category_id := 'a1000000-0000-4000-8000-000000000001',
    p_upload_id := '61000000-0000-4000-8000-000000000002',
    p_request_id := '71000000-0000-4000-8000-000000000002'
  );
  v_id := (v_row.item ->> 'id')::uuid;

  PERFORM set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
  BEGIN
    PERFORM public.delete_clothing(v_id);
    RAISE EXCEPTION 'assert: expected CLOTHING_NOT_FOUND for cross-account delete';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_NOT_FOUND' THEN
      RAISE;
    END IF;
  END;

  IF EXISTS (
    SELECT 1 FROM public.clothing_items WHERE id = v_id AND is_deleted
  ) THEN
    RAISE EXCEPTION 'assert: cross-account delete must not change the row';
  END IF;

  BEGIN
    PERFORM public.delete_clothing('00000000-0000-4000-8000-000000000099');
    RAISE EXCEPTION 'assert: expected CLOTHING_NOT_FOUND for missing item';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_NOT_FOUND' THEN
      RAISE;
    END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.delete_clothing(v_id);
    RAISE EXCEPTION 'assert: expected CLOTHING_AUTH_REQUIRED';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'CLOTHING_AUTH_REQUIRED' THEN
      RAISE;
    END IF;
  END;
END $$;

ROLLBACK;

\echo '006_mvp_completion_test: all assertions passed'
