import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";

export function LegalDocumentPage({
  children,
  description,
  eyebrow,
  isAuthenticated,
  title,
  version
}: {
  children: React.ReactNode;
  description: string;
  eyebrow: string;
  isAuthenticated: boolean;
  title: string;
  version: string;
}) {
  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#111827]">
      <SiteHeader isAuthenticated={isAuthenticated} />
      <main className="px-4 py-12 sm:px-6 lg:px-8">
        <article className="mx-auto max-w-4xl rounded-[14px] border border-[#E7DED0] bg-white p-6 shadow-sm sm:p-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B45309]">
            {eyebrow}
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#111827] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-7 text-[#4B5563]">{description}</p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7280]">
            Versão {version}
          </p>

          <div className="mt-8 space-y-8 text-sm leading-7 text-[#334155]">{children}</div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}

export function LegalSection({
  children,
  title
}: {
  children: React.ReactNode;
  title: string;
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-[#111827]">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
