---
name: object-item-improvements
description: Enhanced object and item extraction with PNCP prioritization and cleaning
metadata:
  type: project
---

## Phase 1: Object and Item Quality Improvements

### Current State Analysis
- Object extraction: Well implemented in `/lib/opportunity-object.ts` with normalization and classification
- Item extraction: Limited validation in `/server/services/proposal-item-validation.ts`, no dedicated extraction service
- Display: Objects shown in detail page but items lack source attribution and cleaning

### Files to Enhance

#### 1. `/lib/opportunity-object.ts` - Add Item Extraction Functions
Add new functions:
- `extractItemsFromPncp(opportunity)` - Extract items from PNCP structured data
- `normalizeItemDescription(item)` - Clean and normalize item descriptions
- `detectGarbageObjectTokens(text)` - Identify and remove random numbers/formatting artifacts
- `generateBusinessObjectSummary(opportunity, items)` - Generate comprehensive business summary

#### 2. `/server/services/item-extraction-service.ts` - New Service (Create)
New dedicated service for item extraction with:
- PNCP item parsing
- Description cleaning and normalization
- Quantity and unit validation
- Quality scoring

#### 3. `/components/radar/radar-opportunity-detail-page.tsx` - Enhanced Display
- Add source attribution for items (PNCP/Edital/Manual/Inferido)
- Show cleaned item descriptions with original available
- Add "Objeto resumido" vs "Objeto oficial PNCP" distinction
- Display item quality indicators

### Implementation Rules

1. **PNCP Priority**: Use official PNCP structured fields when available
2. **Fallback Strategy**: Use edital/PDF extraction only when PNCP missing
3. **Data Preservation**: Keep original raw data for audit/debug
4. **Cleaning Logic**: Remove random numbers, formatting artifacts, repeated codes
5. **Source Attribution**: Always show data source (PNCP/Edital/Manual/Inferido)

### UI Improvements

**Object Display:**
- Official raw object (with copy button)
- Clean business-readable object
- Object category and subtype
- Source attribution

**Item Display:**
- Item number and cleaned description
- Quantity and unit with validation
- Estimated values when available
- Source quality indicator
- "Fonte: PNCP / Edital / Manual / Inferido"

### Example Improvements

**Before:**
- Object: "24 - Aquisição de computadores, notebooks e periféricos..."
- Items: Generic descriptions, no source info

**After:**
- **Objeto resumido**: "Aquisição de computadores, notebooks e periféricos para atendimento da Secretaria Municipal"
- **Objeto oficial PNCP**: "24 - Aquisição de computadores, notebooks e periféricos..."
- **Fonte**: PNCP
- **Itens**: Clean descriptions with PNCP source, quantity, unit, estimated values

### Dependencies
- Existing `/lib/opportunity-object.ts` (preserve)
- New item extraction service
- Enhanced detail page display
- PNCP client integration