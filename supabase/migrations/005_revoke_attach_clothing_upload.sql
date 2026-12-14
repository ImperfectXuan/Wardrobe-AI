-- 005_revoke_attach_clothing_upload.sql
-- 收回已被 004 保存事务替代的图片绑定入口。
-- create_clothing 已在事务内锁定并绑定 clothing_uploads；
-- 遗留 attach_clothing_upload 未校验目标衣物归属，禁止普通会话执行并移除。
-- 已应用 003 的库可直接升级。

REVOKE ALL ON FUNCTION public.attach_clothing_upload(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attach_clothing_upload(UUID, UUID) FROM authenticated;
REVOKE ALL ON FUNCTION public.attach_clothing_upload(UUID, UUID) FROM anon;
REVOKE ALL ON FUNCTION public.attach_clothing_upload(UUID, UUID) FROM service_role;

DROP FUNCTION IF EXISTS public.attach_clothing_upload(UUID, UUID);
