# Architecture Guardrails — LicitaCheck Backend

> **Date**: 2026-07-31
> **Status**: Ratified
> **Purpose**: Prevent future architectural regressions

---

## 1. Automated Validation Commands

### Pre-commit Hook (Recommended)

Add to `.git/hooks/pre-commit`:

```bash
#!/bin/bash

# Architecture validation
echo "Checking architecture violations..."

# 1. Domain cannot import Infrastructure
VIOLATIONS=$(grep -rn "from.*@/server/infra" server/domain/ --include='*.ts' 2>/dev/null | wc -l)
if [ "$VIOLATIONS" -gt 0 ]; then
  echo "❌ FAIL: Domain imports Infrastructure"
  exit 1
fi

# 2. Domain cannot import HTTP
VIOLATIONS=$(grep -rn "from.*@/server/http" server/domain/ --include='*.ts' 2>/dev/null | wc -l)
if [ "$VIOLATIONS" -gt 0 ]; then
  echo "❌ FAIL: Domain imports HTTP"
  exit 1
fi

# 3. Domain cannot import Prisma
VIOLATIONS=$(grep -rn "from.*prisma" server/domain/ --include='*.ts' 2>/dev/null | wc -l)
if [ "$VIOLATIONS" -gt 0 ]; then
  echo "❌ FAIL: Domain imports Prisma"
  exit 1
fi

echo "✅ Architecture checks passed"
```

### CI Pipeline Validation

Add to CI:

```bash
# Full architecture audit
./scripts/validate-architecture.sh
```

---

## 2. Layer Rules Summary

| Layer | Can Import | Cannot Import |
|---|---|---|
| Domain | Shared | Infra, HTTP, Prisma, Services, Application |
| Application | Domain, Shared | Infra, HTTP, Prisma |
| Infrastructure | Domain (types), Shared | Application |
| Interfaces | Application, Infrastructure, Shared | — |
| Shared | Nothing | Everything |

---

## 3. Risk Areas to Monitor

| Area | Risk | Mitigation |
|---|---|---|
| `server/services/` | Mixed responsibilities | Incremental migration to layers |
| `server/http/` | Tight coupling to routes | Document, defer refactoring |
| Circular imports | Create cycles | ESLint rules |
| Application → Infra | Violates DIP | Extract repositories |

---

## 4. Future Development Checklist

Before merging any PR:

- [ ] Domain layer has no infrastructure imports
- [ ] Application layer has no infrastructure imports
- [ ] No circular imports introduced
- [ ] New external integrations go in `server/infra/`
- [ ] New business rules go in `server/domain/`
- [ ] New use cases go in `server/application/`
- [ ] Routes are thin controllers only

---

## 5. Documentation Links

| Document | Purpose |
|---|---|
| `ADR-001` | Architecture decision record |
| `DEPENDENCY-DIAGRAM.md` | Visual dependency graph |
| `IMPORT-RULES.md` | Import validation rules |
| `DEVELOPER-GUIDE.md` | Where to put things |
| `ARCHITECTURE-VIOLATIONS.md` | Current violations |
| `DEPENDENCY-MATRIX.md` | Detailed dependency analysis |

---

## 6. Escalation Path

If architecture violation is discovered:

1. Document in `ARCHITECTURE-VIOLATIONS.md`
2. Assess severity (Low/Medium/High)
3. Create issue for tracking
4. Fix in next sprint (Low) or immediately (High)

---

**Fim do Documento de Guardrails.**
