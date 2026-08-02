# Import Rules — LicitaCheck Backend

> **Date**: 2026-07-31
> **Status**: Ratified
> **Enforcement**: Manual + ESLint (when configured)

---

## Rule 1: Domain Independence

**Rule**: Domain layer (`server/domain/`) cannot import from Infrastructure, Application, or Services.

**Check**:
```bash
grep -rn "from.*@/server/infra\|from.*@/server/application\|from.*@/server/services\|from.*@/server/http" server/domain/ --include='*.ts'
```

**Expected**: Zero results.

---

## Rule 2: Application → Domain Only

**Rule**: Application layer (`server/application/`) can import from Domain and Shared, but NOT from Infrastructure.

**Check**:
```bash
grep -rn "from.*@/server/infra" server/application/ --include='*.ts'
```

**Expected**: Zero results.

---

## Rule 3: Infrastructure → Domain (Types Only)

**Rule**: Infrastructure layer (`server/infra/`) can import types from Domain, but not business logic.

**Check**:
```bash
grep -rn "from.*@/server/domain" server/infra/ --include='*.ts'
```

**Expected**: Results should contain only type imports (`import type`).

---

## Rule 4: No Circular Imports

**Rule**: No circular import chains between any two modules.

**Check**:
```bash
# For each layer, verify no self-referencing cycles
for layer in domain application infra; do
  grep -rn "from.*@/server/$layer/" server/$layer/ --include='*.ts' | grep -v "from.*@/server/$layer/.*types"
done
```

**Expected**: Only type imports are permitted for cross-module communication.

---

## Rule 5: Prisma Only in Infrastructure

**Rule**: Prisma client is only imported from `server/infra/database/`.

**Check**:
```bash
grep -rn "from.*prisma\|@prisma/client" server/domain/ server/application/ --include='*.ts'
```

**Expected**: Zero results (except type imports from `@prisma/client`).

---

## Rule 6: HTTP Only in Interfaces

**Rule**: HTTP clients and request handling are only in Interfaces layer.

**Check**:
```bash
grep -rn "from.*@/server/http" server/domain/ server/application/ server/infra/ --include='*.ts'
```

**Expected**: Zero results.

---

## Rule 7: External APIs Only in Infrastructure

**Rule**: External API calls (PNCP, IBGE, AI Lab, etc.) are only in Infrastructure layer.

**Check**:
```bash
grep -rn "fetch\|axios\|got\|node-fetch" server/domain/ server/application/ --include='*.ts'
```

**Expected**: Zero results.

---

## Enforcement via ESLint (Recommended)

Add to `eslint.config.mjs`:

```javascript
// Conceptual rules (implement with eslint-plugin-import)
{
  "no-restricted-imports": [
    "error",
    {
      "paths": [
        { "from": "@/server/infra/*", "message": "Domain/Application cannot import Infrastructure" },
        { "from": "@/server/http/*", "message": "Domain/Application cannot import HTTP" },
        { "from": "@/server/services/*", "message": "Domain cannot import Services" }
      ]
    }
  ]
}
```

---

## Quick Validation Commands

```bash
# Full architecture check
grep -rn "from.*@/server/infra" server/domain/ --include='*.ts' && echo "FAIL: Domain imports Infrastructure"
grep -rn "from.*@/server/http" server/domain/ server/application/ --include='*.ts' && echo "FAIL: Domain/Application imports HTTP"
grep -rn "from.*prisma" server/domain/ --include='*.ts' && echo "FAIL: Domain imports Prisma"
grep -rn "from.*@/server/application" server/infra/ --include='*.ts' && echo "FAIL: Infrastructure imports Application"
```

---

**Fim das Regras de Importação.**
