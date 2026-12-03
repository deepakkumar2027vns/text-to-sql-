import { AuthView } from "@neondatabase/auth-ui";
import { authViewPaths } from "@neondatabase/auth-ui/server";
import Link from "next/link";

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.values(authViewPaths).map((path) => ({ path }));
}

export default async function AuthPage({ params }: { params: Promise<{ path: string }> }) {
  const { path } = await params;
  if (!process.env.NEXT_PUBLIC_NEON_AUTH_URL) {
    return (
      <main className="flex h-dvh items-start justify-center overflow-y-auto overscroll-contain px-5 py-8 sm:items-center sm:py-12">
        <div className="surface-card w-full max-w-md rounded-3xl p-7">
          <p className="text-sm font-semibold text-[#302c38]">Neon Auth is not connected yet.</p>
          <p className="mt-2 text-xs leading-5 text-[#817b89]">Add your Neon Auth URL and cookie secret to <code className="text-[#7866b6]">.env.local</code>, then restart the app.</p>
          <Link href="/setup" className="mt-5 inline-flex text-xs font-semibold text-[#7866b6] hover:text-[#66539f]">Open setup guide →</Link>
        </div>
      </main>
    );
  }
  return (
    <main className="flex h-dvh items-start justify-center overflow-y-auto overscroll-contain px-5 py-8 sm:items-center sm:py-12">
      <div className="surface-card w-full max-w-md rounded-3xl p-5 sm:p-8">
        <Link href="/" className="mb-7 flex items-center gap-3 text-sm font-semibold text-[#302c38]">
          <span className="grid size-9 place-items-center rounded-xl bg-[#7866b6] text-white">A</span>
          Atlas workspace
        </Link>
        <AuthView path={path} />
      </div>
    </main>
  );
}
