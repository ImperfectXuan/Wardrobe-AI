import { BrandLink } from "@/components/wardrobe/brand-link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b bg-card">
        <div className="wardrobe-container flex min-h-16 items-center">
          <BrandLink />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-lg justify-items-center px-4 py-8 sm:px-8 sm:py-14">
        {children}
      </main>
    </>
  );
}
