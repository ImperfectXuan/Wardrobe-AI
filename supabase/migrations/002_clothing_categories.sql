-- 分类表、五个默认分类，以及旧 clothing_items.category 回填。
-- 默认分类 ID 与 nextjs/lib/categories/defaults.ts 保持一致。

CREATE TABLE public.clothing_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(50) NOT NULL,
  normalized_name TEXT NOT NULL,
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX clothing_categories_default_name_uidx
  ON public.clothing_categories (normalized_name)
  WHERE owner_id IS NULL;

CREATE UNIQUE INDEX clothing_categories_owner_name_uidx
  ON public.clothing_categories (owner_id, normalized_name)
  WHERE owner_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.prepare_clothing_category()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  cleaned text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.owner_id IS NULL THEN
    IF NEW.name IS DISTINCT FROM OLD.name
      OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
      OR NEW.normalized_name IS DISTINCT FROM OLD.normalized_name
      OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'default category is read only' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  cleaned := btrim(NEW.name);
  IF cleaned IS NULL OR char_length(cleaned) < 1 OR char_length(cleaned) > 50 THEN
    RAISE EXCEPTION 'invalid category name' USING ERRCODE = '23514';
  END IF;

  NEW.name := cleaned;
  NEW.normalized_name := lower(cleaned);

  IF NEW.owner_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.clothing_categories AS defaults
    WHERE defaults.owner_id IS NULL
      AND defaults.normalized_name = NEW.normalized_name
  ) THEN
    RAISE EXCEPTION 'category name reserved by default' USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER clothing_categories_prepare
  BEFORE INSERT OR UPDATE OF name, normalized_name, owner_id
  ON public.clothing_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_clothing_category();

CREATE OR REPLACE FUNCTION public.prevent_default_category_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.owner_id IS NULL THEN
    RAISE EXCEPTION 'default category is read only' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER clothing_categories_no_default_delete
  BEFORE DELETE ON public.clothing_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_default_category_delete();

INSERT INTO public.clothing_categories (id, name, normalized_name, owner_id, sort_order)
VALUES
  ('a1000000-0000-4000-8000-000000000001', '上衣', '上衣', NULL, 1),
  ('a1000000-0000-4000-8000-000000000002', '裤子', '裤子', NULL, 2),
  ('a1000000-0000-4000-8000-000000000003', '外套', '外套', NULL, 3),
  ('a1000000-0000-4000-8000-000000000004', '鞋子', '鞋子', NULL, 4),
  ('a1000000-0000-4000-8000-000000000005', '配饰', '配饰', NULL, 5);

ALTER TABLE public.clothing_items
  ADD COLUMN category_id UUID;

UPDATE public.clothing_items AS items
SET category_id = categories.id
FROM public.clothing_categories AS categories
WHERE categories.owner_id IS NULL
  AND categories.name = items.category
  AND items.category_id IS NULL;

DO $$
DECLARE
  unmapped integer;
BEGIN
  SELECT count(*) INTO unmapped
  FROM public.clothing_items
  WHERE category_id IS NULL;

  IF unmapped > 0 THEN
    RAISE EXCEPTION 'category backfill left % clothing_items unmapped', unmapped;
  END IF;
END $$;

ALTER TABLE public.clothing_items
  ALTER COLUMN category_id SET NOT NULL;

ALTER TABLE public.clothing_items
  ADD CONSTRAINT clothing_items_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES public.clothing_categories(id) ON DELETE RESTRICT;

ALTER TABLE public.clothing_items
  ALTER COLUMN category DROP NOT NULL;

CREATE INDEX clothing_items_category_id_idx ON public.clothing_items (category_id);

CREATE OR REPLACE FUNCTION public.enforce_clothing_category_access()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.clothing_categories AS categories
    WHERE categories.id = NEW.category_id
      AND (categories.owner_id IS NULL OR categories.owner_id = NEW.user_id)
  ) THEN
    RAISE EXCEPTION 'clothing category is not available to this user'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clothing_items_category_access
  BEFORE INSERT OR UPDATE OF category_id, user_id
  ON public.clothing_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_clothing_category_access();

ALTER TABLE public.clothing_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Categories are readable by owner or as defaults"
  ON public.clothing_categories
  FOR SELECT
  USING (owner_id IS NULL OR auth.uid() = owner_id);

CREATE POLICY "Users insert own categories"
  ON public.clothing_categories
  FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users update own categories"
  ON public.clothing_categories
  FOR UPDATE
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Users delete own categories"
  ON public.clothing_categories
  FOR DELETE
  USING (auth.uid() = owner_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clothing_categories TO authenticated, service_role;
