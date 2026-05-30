import DOMPurify from "isomorphic-dompurify";

export function ManagedHtmlContent({ html }: { html: string }) {
  const safeHtml = DOMPurify.sanitize(html);

  return (
    <article
      className="rounded-[24px] border border-border bg-white p-6 text-[#334155] shadow-sm [&_a]:text-[#2563EB] [&_a]:underline [&_h1]:mb-4 [&_h1]:text-4xl [&_h1]:font-semibold [&_h2]:mb-3 [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-4 [&_p]:leading-7"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
