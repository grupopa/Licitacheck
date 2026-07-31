# Developer Guide — LicitaCheck Backend

> **Date**: 2026-07-31
> **Status**: Official

---

## 1. Where to Put Things

### Business Rules
→ `server/domain/`
- Pure functions, no dependencies
- Value objects, entities, domain services
- Port interfaces (contracts for infrastructure)

### Use Cases / Orchestration
→ `server/application/`
- Workflow coordination
- Multi-step operations
- Application services

### External Integrations
→ `server/infra/`
- `providers/` — API clients (PNCP, TCU, CEIS, IBGE)
- `clients/` — External service clients (AI Lab, Notion, WhatsApp)
- `security/` — Rate limiting, throttling
- `logging/` — Logger
- `notifications/` — Email
- `database/` — Prisma
- `analysis/` — AnalysisPort adapter

### Route Handlers
→ `app/api/` (Next.js App Router)
- Thin controllers only
- Request → Validation → Service → Response
- No business logic, no queries, no transforms

### Pure Utilities
→ `server/shared/`
- Validation schemas
- Hash utilities
- Common types

---

## 2. Creating a New Module

### Step 1: Define the Domain

```typescript
// server/domain/new-module/types.ts
export type NewModuleEntity = { ... };
export interface NewModulePort { ... }
```

### Step 2: Create Application Layer

```typescript
// server/application/new-module/use-case.ts
import { NewModulePort } from "@/server/domain/new-module/types";
export function executeNewModuleUseCase(input: ...) { ... }
```

### Step 3: Implement Infrastructure

```typescript
// server/infra/new-module/adapter.ts
import { NewModulePort } from "@/server/domain/new-module/types";
export class NewModuleAdapter implements NewModulePort { ... }
```

### Step 4: Wire in Routes

```typescript
// app/api/new-module/route.ts
import { executeNewModuleUseCase } from "@/server/application/new-module/use-case";
export async function POST(request: Request) {
  const input = validateRequest(request);
  const result = await executeNewModuleUseCase(input);
  return Response.json(result);
}
```

---

## 3. Import Convention

```typescript
// ✅ CORRECT
import { someFunction } from "@/server/domain/radar/normalization";
import { someService } from "@/server/application/radar/search";
import { someProvider } from "@/server/infra/providers/pncp/client";

// ❌ WRONG
import { someFunction } from "@/server/infra/database/db"; // in domain
import { fetchJson } from "@/server/infra/providers/shared/http-client"; // in application
import { prisma } from "@/server/infra/database/db"; // in domain
```

---

## 4. Testing

### Domain Tests
- No external dependencies
- Pure functions only
- Fast, deterministic

### Application Tests
- Mock infrastructure layer
- Test use case logic
- Verify orchestration

### Integration Tests
- Test full stack
- Real infrastructure connections
- Slower, run in CI

---

## 5. Common Patterns

### Port Pattern (Dependency Inversion)
```typescript
// Domain defines the port
interface EmailSenderPort {
  send(to: string, subject: string, body: string): Promise<void>;
}

// Infrastructure implements it
class SmtpEmailSender implements EmailSenderPort { ... }
```

### Factory Pattern
```typescript
// Infrastructure creates instances
function createEmailSender(): EmailSenderPort {
  return new SmtpEmailSender(config);
}
```

### Composition Root
```typescript
// At application startup, wire dependencies
const emailSender = createEmailSender();
const useCase = new SendNotificationUseCase(emailSender);
```

---

## 6. Anti-Patterns to Avoid

| Anti-Pattern | Why It's Bad |
|---|---|
| Domain importing Prisma | Couples domain to database |
| Application importing HTTP | Couples use cases to transport |
| Infrastructure importing Application | Creates circular dependency |
| Direct API calls in use cases | Skips infrastructure layer |
| Business logic in routes | Makes testing impossible |
| Shared importing from other layers | Shared should be a leaf node |

---

**Fim do Guia do Desenvolvedor.**
