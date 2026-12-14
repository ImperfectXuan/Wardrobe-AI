import Link from "next/link";
import { redirect } from "next/navigation";
import { ClothingForm } from "@/components/wardrobe/clothing-form";
import { getSessionUserId } from "@/lib/clothing/entry-service";

export const dynamic = "force-dynamic";

export default async function NewClothingPage() {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/auth/login");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <Link href="/wardrobe" className="text-sm text-muted-foreground hover:underline">
          ← 返回衣柜
        </Link>
        <h1 className="text-2xl font-bold">新增衣物</h1>
        <p className="text-sm text-muted-foreground">
          上传照片，填写名称并选择分类即可保存；品牌、颜色、风格、季节、标签和备注可选。
        </p>
      </header>
      <ClothingForm mode="create" />
    </main>
  );
}
