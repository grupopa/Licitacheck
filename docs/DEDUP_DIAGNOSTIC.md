# DEDUP DIAGNOSTIC — Preliminary Analysis

> **Date:** 2026-08-08
> **Status:** DIAGNOSTIC ONLY — No implementation
> **Objective:** Map how dedup currently works before designing merge logic

---

## 1. HOW STRONG IS DEFINED

### DuplicateMatchKind Enum
```typescript
type DuplicateMatchKind = "STRONG" | "PROBABLE" | "WEAK" | "NONE";
```

### Classification Logic (server/domain/radar/normalization.ts)

**STRONG (rank: 3-4):**
```typescript
if (sameAgency && sameModality && (sameProcess || sameNotice)) {
  return {
    kind: "STRONG",
    score: Math.max(0.9, objectScore),
    reason: "strong duplicate; same process/notice + same agency + same modality"
  };
}
```

**PROBABLE (rank: 2-3):**
```typescript
if (sameAgency && objectScore >= 0.5 && closeDate) {
  return {
    kind: "PROBABLE",
    score: objectScore,
    reason: "probable duplicate; same agency, similar object and close date"
  };
}
```

### Definitions

| Term | Definition |
|------|------------|
| sameAgency | agencyScore >= 0.55 (after normalization) |
| sameModality | exact match OR tokenOverlap >= 0.75 |
| sameProcess | normalized process numbers match exactly |
| sameNotice | normalized notice numbers match exactly |
| objectScore | token overlap between opportunity objects |
| closeDate | publication/opening dates within 10 days |

### Rank System
```typescript
// Higher rank = stronger match
STRONG = 3-4
PROBABLE = 2-3
WEAK = 1
NONE = 0
```

---

## 2. HOW STRONG IS USED

### In Ingestion Services

**state-portal-ingestion-service.ts:**
```typescript
// Line 156: Skip STRONG duplicates (don't insert)
if (duplicate.kind === "STRONG") {
  skipped++;
  continue;
}

// Line 162: Mark PROBABLE as candidate
if (duplicate.kind === "PROBABLE") {
  duplicateCandidatesMarked++;
  // Save to database as duplicateCandidate
}

// Line 377-380: Only PROBABLE is saved to DB
possibleDuplicateOf: duplicate.kind === "PROBABLE" ? duplicate.matchedId : null,
duplicateCandidate: duplicate.kind === "PROBABLE",
duplicateReason: duplicate.kind === "PROBABLE" ? duplicate.reason : null,
duplicateScore: duplicate.kind === "PROBABLE" ? duplicate.score : null,
```

**dou-inlabs-ingestion-service.ts:**
```typescript
// Line 164: Skip STRONG
// Line 176: Mark PROBABLE
// Line 737-740: Only PROBABLE saved
```

**licitanet-discovery-service.ts:**
```typescript
// Line 145: Skip STRONG
// Line 156: Mark PROBABLE
// Line 394-397: Only PROBABLE saved
```

---

## 3. WHAT HAPPENS WITH STRONG

### Current Behavior
1. **STRONG duplicates are detected but NOT saved to database**
2. They are skipped during ingestion (not inserted)
3. No record exists in DB for future reference
4. PROBABLE duplicates ARE saved as `duplicateCandidate = true`

### Problem Identified
```
STRONG duplicates:
  - Are detected ✓
  - Prevent duplicate insertion ✓
  - Are NOT saved to DB ✗
  - Are NOT merged ✗
  - Are NOT flagged for review ✗
```

### Why This Is a Problem
1. **No visibility**: User cannot see STRONG duplicates that were detected
2. **No recovery**: If wrong duplicate was detected, cannot recover
3. **No audit trail**: No history of STRONG detections
4. **Cross-session**: If another source later finds the same opportunity, it may be treated as new

---

## 4. SOURCES THAT GENERATE DUPLICATES

### Currently Active
| Source | File | Handles STRONG | Handles PROBABLE |
|--------|------|----------------|------------------|
| State Portals | state-portal-ingestion-service.ts | ✓ | ✓ |
| DOU/InLabs | dou-inlabs-ingestion-service.ts | ✓ | ✓ |
| Licitanet | licitanet-discovery-service.ts | ✓ | ✓ |
| PNCP | (implicit via existing logic) | ? | ? |

### Fields Used for Matching
```typescript
// From RadarOpportunityIndex
- agency / agencyNormalized
- modality / modalidadeNormalized
- processNumber / externalProcessNumber
- procurementNumber
- objectSummary / objetoCompra
- dataPublicacaoPncp / dataAberturaProposta
```

---

## 5. FIELDS THAT DIVERGE

### What Can Be Different Between Duplicates

| Field | Can Diverge? | Typical Scenario |
|-------|--------------|------------------|
| estimatedValue | YES | Price updated over time |
| status | YES | Status changed (published → closed) |
| objectSummary | MAYBE | Minor wording changes |
| items | YES | Item list may be incomplete in some sources |
| dates | YES | Publication date may vary by source |

### What Should NOT Diverge (for merge)
- processNumber (key identifier)
- procurementNumber (key identifier)
- agency (key identifier)
- modality (key identifier)

---

## 6. CANONICAL RECORD SELECTION

### Current Logic (Implicit)
```typescript
// When STRONG is detected:
// 1. Existing record is kept
// 2. New candidate is SKIPPED
// 3. No merge happens
```

### Canonical Selection Criteria (Implied)
1. **First one wins** (existing record is canonical)
2. **Source priority** (not implemented)
3. **Freshest data** (not implemented)

### Potential Issues
- Older record may have incomplete data
- Newer source may have better enrichment
- Different sources may have different field coverage

---

## 7. ITEMS MERGE ANALYSIS

### Current Item Handling
- Items are stored in `RadarOpportunityItem`
- Each item has `source` field (PNCP, DOU, etc.)
- No explicit merge logic for items

### If Merge Is Implemented
Questions to answer:
1. Should items from all sources be preserved?
2. Should items be deduplicated by normalizedDescription?
3. Should the best (most complete) item be kept?

### Item Merge Scenarios
```typescript
// Scenario 1: Same item, different sources
Opportunity A (PNCP): Item "Notebook Dell" - quantity 10
Opportunity B (DOU):   Item "Notebook Dell" - quantity 10
→ Merge: Keep both sources, dedupe by description

// Scenario 2: Same item, different data
Opportunity A: Item "Notebook" - quantity 10, unitPrice 5000
Opportunity B: Item "Notebook Dell" - quantity 10, unitPrice null
→ Merge: Prefer more complete data

// Scenario 3: Different items
Opportunity A: Item "Notebook" - quantity 10
Opportunity B: Item "Mouse" - quantity 20
→ Keep both items
```

---

## 8. HISTORY PRESERVATION

### What Should Be Preserved
1. **Original detection event** — when duplicate was found
2. **Source of both records** — where they came from
3. **Resolution** — merge, keep original, keep newer
4. **Timestamp** — when resolution happened
5. **User action** — if manual review was done

### What Should NOT Be Lost
1. Original creation dates
2. All enrichment data
3. All items (even if some are redundant)
4. All source URLs

---

## 9. POTENTIAL MERGE STRATEGIES

### Option A: Keep Original Only
```
- Discard newer record
- Keep original as-is
- PROS: Simple
- CONS: May lose fresher data
```

### Option B: Merge All Fields
```
- Keep all fields from original
- Fill gaps from newer record
- Preserve all items from both
- PROS: Maximum data preservation
- CONS: Complex, may introduce inconsistencies
```

### Option C: Source Priority Merge
```
- Define source priority (PNCP > DOU > others)
- Prefer fields from higher-priority source
- PROS: Predictable, configurable
- CONS: May not be optimal for all cases
```

### Option D: Manual Review
```
- Flag for user review when confidence is uncertain
- User decides which record to keep
- PROS: User has control
- CONS: Operational overhead
```

---

## 10. RECOMMENDATION FOR NEXT PHASE

### For MVP: Semi-Automated Merge
1. **STRONG duplicates**: Auto-merge (no user action needed)
2. **PROBABLE duplicates**: Flag for review (visible in UI)
3. **WEAK duplicates**: No action (just informational)

### Merge Logic for STRONG
```typescript
async function mergeStrongDuplicate(existingId: string, newCandidate: NewOpportunity) {
  // 1. Update status fields from newCandidate
  // 2. Add missing items from newCandidate
  // 3. Update estimatedValue if newer
  // 4. Log the merge event
  // 5. Delete newCandidate
}
```

### Required Data Model Changes
```prisma
// New table for merge history
model DuplicateMergeLog {
  id              String   @id @default(cuid())
  originalId      String
  mergedId        String
  mergeType       String   // "STRONG" | "PROBABLE"
  resolution      String   // "AUTO" | "MANUAL"
  mergedAt        DateTime @default(now())
  mergedBy        String?  // userId if manual
  originalData    Json?    // snapshot before merge
}
```

---

## 11. GATES FOR DEDUP IMPLEMENTATION

| Gate | Criteria | Status |
|------|----------|--------|
| Gate 1 | Canonical selection strategy defined | ⏳ Pending |
| Gate 2 | Merge logic documented and approved | ⏳ Pending |
| Gate 3 | History preservation requirements confirmed | ⏳ Pending |
| Gate 4 | User impact assessed (how many duplicates?) | ⏳ Pending |
| Gate 5 | Rollback strategy defined | ⏳ Pending |

---

## 12. NEXT STEPS

1. **Query actual duplicate counts** in staging
2. **Sample STRONG vs PROBABLE** to verify classification accuracy
3. **Define source priority** (if Option C chosen)
4. **Design merge UI** for PROBABLE duplicates
5. **Create migration** for DuplicateMergeLog

---

*This document is diagnostic only. No implementation decisions have been made.*
