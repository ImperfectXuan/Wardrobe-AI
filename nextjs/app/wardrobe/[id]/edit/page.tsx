import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClothingForm } from "@/components/wardrobe/clothing-form";
import { isUuid } from "@/lib/clothing/entries";
import { getClothing, getSessionUserId } from "@/lib/clothing/entry-service";

export const dynamic = "force-dynamic";

interface EditPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditClothingPage({ params }: EditPageProps) {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/auth/login");
  }

  const { id } = await params;
  const item = isUuid(id) ? await getClothing(userId, id) : null;
  if (!item) {
    notFound();
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <Link
          href={`/wardrobe/${item.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← 返回详情
        </Link>
        <h1 className="text-2xl font-bold">编辑衣物</h1>
        <p className="text-sm text-muted-foreground">
          修改名称、分类、文字信息和标签；保存后按新分类筛选即可找回。
        </p>
      </header>
      <ClothingForm mode="edit" item={item} />
    </main>
  );
}
