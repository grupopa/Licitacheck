# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| latest  | yes       |

## Reporting a Vulnerability

If you discover a security vulnerability in LicitaCheck, please report it responsibly.

**Do not open a public GitHub issue for security vulnerabilities.**

Contact us at: contato@licitacheck.com.br

Please include:
- A description of the vulnerability and its potential impact
- Steps to reproduce the issue
- Any relevant logs, screenshots, or proof-of-concept code

You can expect an acknowledgment within 3 business days and a status update within 10 business days.
If the vulnerability is accepted, we will work on a fix and coordinate disclosure with you.
If declined, we will explain why.

## Security Measures

- Passwords hashed with scrypt (Node.js native) with random salt
- Session tokens stored as SHA-256 hashes only (opaque token pattern)
- Rate limiting and exponential lockout on all authentication endpoints
- CSRF protection via Origin/Referer/Sec-Fetch-Site verification
- Security headers applied on all responses (CSP, HSTS, X-Frame-Options, etc.)
- Webhook signatures verified with HMAC-SHA256 (Stripe) and timing-safe token comparison (Asaas)
- All inputs validated with Zod schemas before processing
- Prisma ORM with parameterized queries (no raw SQL interpolation in production paths)
