import Link from "next/link";
import { ArrowLeftIcon, CheckCircleIcon, CircleStackIcon, CloudIcon, KeyIcon, SparklesIcon } from "@heroicons/react/24/outline";

const steps = [
  { title: "Neon Postgres", description: "Create a Neon project and paste its pooled Postgres connection string into DATABASE_URL.", icon: CircleStackIcon },
  { title: "Neon Auth", description: "Enable Neon Auth, then add its Auth URL and a random 32+ character cookie secret.", icon: KeyIcon },
  { title: "Gemini", description: "Create a Gemini API key. It powers document embeddings and grounded answers.", icon: SparklesIcon },
  { title: "Neon Object Storage", description: "The private `assets` bucket is declared in neon.ts. Run `neon deploy` to provision it and pull the S3 credentials into your local environment.", icon: CloudIcon },
];

export default function SetupPage() {
  return (
    <main className="mx-auto h-dvh w-full max-w-3xl overflow-y-auto overscroll-contain px-5 py-10 sm:px-8 sm:py-16">
      <Link href="/" className="mb-10 inline-flex items-center gap-2 text-sm text-[#817b89] transition hover:text-[#302c38]">
        <ArrowLeftIcon className="size-4" /> Back to workspace
      </Link>
      <div className="mb-8">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#8a78c2]">Workspace setup</p>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[#27232f] sm:text-4xl">Connect your services</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-[#817b89]">Atlas stores your library and private files in Neon, then uses Gemini to find and answer from the right passages.</p>
      </div>
      <div className="surface-card divide-y divide-[#eeebf2] overflow-hidden rounded-2xl">
        {steps.map(({ title, description, icon: Icon }, index) => (
          <div className="flex gap-4 p-5 sm:p-6" key={title}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#eae7ef] bg-[#f5f2f8] text-[#7866b6]"><Icon className="size-5" /></span>
            <div>
              <div className="flex items-center gap-2"><span className="text-[10px] font-semibold text-[#a19ba9]">0{index + 1}</span><h2 className="text-sm font-semibold text-[#302c38]">{title}</h2></div>
              <p className="mt-1.5 text-xs leading-5 text-[#817b89]">{description}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-2xl border border-[#e4dbef] bg-[#f5f2f8] p-5">
        <div className="flex gap-3">
          <CheckCircleIcon className="mt-0.5 size-5 shrink-0 text-[#7866b6]" />
          <div>
            <h2 className="text-sm font-semibold text-[#66539f]">Finish the local setup</h2>
            <p className="mt-1.5 text-xs leading-5 text-[#817b89]">Copy <code className="rounded bg-[#eeeafa] px-1.5 py-0.5 text-[#66539f]">.env.example</code> to <code className="rounded bg-[#eeeafa] px-1.5 py-0.5 text-[#66539f]">.env.local</code>, add your database, auth, and Gemini values, then run <code className="rounded bg-[#eeeafa] px-1.5 py-0.5 text-[#66539f]">neon deploy</code> to provision the bucket and pull storage credentials. The app creates its tables and pgvector index the first time you sign in and make a request.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
