-- 003_clothing_uploads.sql
-- 单图上传记录：先登记再写对象，ready 后供预览/识别，attached 后长期保留

CREATE TABLE public.clothing_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size BIGINT NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  status TEXT NOT NULL DEFAULT 'uploading'
    CHECK (status IN ('uploading', 'ready', 'attached', 'deleting')),
  expires_at TIMESTAMPTZ,
  clothing_id UUID UNIQUE REFERENCES public.clothing_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- attached 必须绑定衣物；其余状态不得占用 clothing_id
  CONSTRAINT chk_upload_clothing_binding CHECK (
    (status = 'attached' AND clothing_id IS NOT NULL)
    OR (status <> 'attached')
  ),
  -- attached 长期保留；临时态必须带过期时间
  CONSTRAINT chk_upload_expires CHECK (
    (status = 'attached' AND expires_at IS NULL)
    OR (status <> 'attached' AND expires_at IS NOT NULL)
  )
);

CREATE INDEX idx_clothing_uploads_user_id ON public.clothing_uploads(user_id);
CREATE INDEX idx_clothing_uploads_status_expires ON public.clothing_uploads(status, expires_at);

ALTER TABLE public.clothing_uploads ENABLE ROW LEVEL SECURITY;

-- 用户只读本人上传；写入经服务端 API（service role）完成
CREATE POLICY "Users can view own uploads" ON public.clothing_uploads
  FOR SELECT USING (auth.uid() = user_id);

-- 供 C 线保存事务调用：仅允许本人、未过期、ready 的记录进入 attached
CREATE OR REPLACE FUNCTION public.attach_clothing_upload(
  p_upload_id UUID,
  p_clothing_id UUID
) RETURNS public.clothing_uploads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_upload public.clothing_uploads;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  UPDATE public.clothing_uploads
  SET status = 'attached',
      clothing_id = p_clothing_id,
      expires_at = NULL,
      updated_at = now()
  WHERE id = p_upload_id
    AND user_id = auth.uid()
    AND status = 'ready'
    AND expires_at > now()
  RETURNING * INTO v_upload;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UPLOAD_NOT_READY' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_upload;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_clothing_upload(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attach_clothing_upload(UUID, UUID) TO authenticated, service_role;
