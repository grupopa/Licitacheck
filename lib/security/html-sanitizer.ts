const MAX_MANAGED_HTML_LENGTH = 120_000;

function clampLength(value: string) {
  if (value.length <= MAX_MANAGED_HTML_LENGTH) {
    return value;
  }

  return value.slice(0, MAX_MANAGED_HTML_LENGTH);
}

export function sanitizeManagedHtml(rawHtml: string) {
  let sanitized = clampLength(rawHtml.trim());

  // Remove active executable blocks.
  sanitized = sanitized.replace(
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    ""
  );
  sanitized = sanitized.replace(
    /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
    ""
  );
  sanitized = sanitized.replace(
    /<(object|embed)\b[^<]*(?:(?!<\/\1>)<[^<]*)*<\/\1>/gi,
    ""
  );

  // Remove inline event handlers and javascript: URLs.
  sanitized = sanitized.replace(/\son[a-z-]+\s*=\s*(["']).*?\1/gi, "");
  sanitized = sanitized.replace(/\son[a-z-]+\s*=\s*[^\s>]+/gi, "");
  sanitized = sanitized.replace(
    /\s(href|src|formaction)\s*=\s*(["'])\s*javascript:[^"']*\2/gi,
    ' $1="#"'
  );

  return sanitized.trim();
}
