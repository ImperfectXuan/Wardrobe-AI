-- 空库首次初始化只准备 auth schema。
-- search_path 必须以 auth 开头。GoTrue 有的迁移用不带 schema 的 CREATE TYPE，
-- 后面的迁移再引用 auth.factor_type；若 public 排在前面，类型会建错地方。
-- 业务 SQL 都写了 public. 前缀。业务迁移在 GoTrue 健康之后执行。
CREATE SCHEMA IF NOT EXISTS auth;

ALTER DATABASE wardrobe SET search_path TO auth, public;

-- CREATE ROLE 不能放进迁移事务。角色在这里按语句提交，000 只做授权和函数。
DO $$
BEGIN
  CREATE ROLE anon NOLOGIN NOINHERIT;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE ROLE authenticated NOLOGIN NOINHERIT;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
