import DOMPurify from "isomorphic-dompurify";

const MAX_MANAGED_HTML_LENGTH = 120_000;

// Allowlist of tags and attributes safe for managed content pages.
const ALLOWED_TAGS = [
  "p", "br", "strong", "b", "em", "i", "u", "s",
  "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "a", "span", "div", "section", "article", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td",
  "img", "figure", "figcaption",
  "hr"
];

const ALLOWED_ATTR = [
  "href", "target", "rel",
  "src", "alt", "width", "height",
  "class", "id",
  "colspan", "rowspan"
];

function clampLength(value: string) {
  if (value.length <= MAX_MANAGED_HTML_LENGTH) {
    return value;
  }

  return value.slice(0, MAX_MANAGED_HTML_LENGTH);
}

export function sanitizeManagedHtml(rawHtml: string) {
  const clamped = clampLength(rawHtml.trim());

  return DOMPurify.sanitize(clamped, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    // Force all links to be safe.
    FORCE_BODY: true,
    // Prevent DOM clobbering.
    SANITIZE_DOM: true
  });
}
