import DOMPurify from "isomorphic-dompurify";

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "br", "hr", "strong", "em", "u", "s", "del", "ins",
    "ul", "ol", "li", "a", "img", "figure", "figcaption",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "blockquote", "pre", "code", "span", "div"
  ],
  ALLOWED_ATTR: [
    "href", "src", "alt", "title", "width", "height",
    "class", "id", "target", "rel"
  ],
  ALLOW_DATA_ATTR: false
} as const satisfies DOMPurify.Config;

export function ManagedHtmlContent({ html }: { html: string }) {
  const safeHtml = DOMPurify.sanitize(html, SANITIZE_CONFIG);

  return (
    <article
      className="rounded-[24px] border border-neutral-200 bg-white p-6 text-neutral-900 shadow-sm [&_a]:text-primary [&_a]:underline [&_h1]:mb-4 [&_h1]:text-4xl [&_h1]:font-semibold [&_h2]:mb-3 [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-xl [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-4 [&_p]:leading-7"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
