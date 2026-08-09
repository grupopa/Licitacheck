# POST-WIN DOMAIN BLUEPRINT v3

> Final Domain Gate Validation
> Date: 2025-01-14
> Status: APPROVED FOR IMPLEMENTATION

---

## 1. VALIDATION RESPONSES

### Q1: DON'T OPTIMIZE MODEL COUNT
**Decision:** Model count is a result of correct domain modeling, not a goal. The system requires whatever entities are necessary to accurately represent the procurement execution domain. Attempting to minimize model count would result in:
- Loss of semantic clarity
- Confused aggregate boundaries
- Reduced query capability
- Hidden business logic in application code

**Result:** No artificial constraints on model count.

---

### Q2: PURCHASEORDERITEM vs DELIVERYITEM - DO NOT MERGE

**Decision:** KEEP COMPLETELY SEPARATE

| Aspect | PurchaseOrderItem | ContractDeliveryItem |
|--------|-------------------|---------------------|
| Represents | What OUR COMPANY bought from supplier | What OUR COMPANY delivered to government |
| Counterparty | Supplier | Government Agency |
| Quantity Source | Based on our demand + supplier constraints | Based on contract obligations |
| Lifecycle Trigger | When we issue PO to supplier | When agency confirms receipt |
| Financial | Cost to us | Revenue from agency |

**Scenario Proof:**
```
Contract: 100 units at R$500/unit = R$50,000
  └─> SupplyOrder #1: 60 units
       └─> PurchaseOrder to Supplier X: 40 units (shortfall from X)
            └─> InboundReceipt from X: 38 units (2 damaged)
       └─> PurchaseOrder to Supplier Y: 25 units (covers remainder)
            └─> InboundReceipt from Y: 25 units
       └─> Current stock: 63 units

  └─> ContractDelivery #1: 30 units to agency
       └─> ContractDeliveryItem: 30 units
  └─> ContractDelivery #2: 25 units to agency
       └─> ContractDeliveryItem: 25 units
  └─> Delivered: 55 units, Pending: 45 units
```

**Conclusion:** These entities MUST remain separate. Merging them loses critical business information.

---

### Q3: INBOUND vs OUTBOUND CLEARLY DEFINED

**INBOUND FLOW (Procurement Side):**
```
Supplier
    │
    │ Ships goods
    ▼
SupplierShipment (optional tracking document)
    │
    │ Goods arrive at our warehouse
    ▼
InboundReceipt
    │
    │ Itemized goods received
    ▼
InboundReceiptItem ──> Linked to PurchaseOrderItem
    │
    │ Discrepancy handling (shortage, damage)
    ▼
InboundDiscrepancy (if applicable)
```

**OUTBOUND FLOW (Contract Execution Side):**
```
Government Agency
    │
    │ Issues request/empenho
    ▼
SupplyAuthorization (Ordem de Fornecimento)
    │
    │ We prepare goods from stock
    ▼
ContractDelivery (Despacho/Remessa)
    │
    │ Items leaving our facility
    ▼
ContractDeliveryItem ──> Linked to ExecutionItem/ContractItem
    │
    │ Agency confirms receipt
    ▼
AcceptanceProtocol
```

**Key Distinction:**
- **INBOUND:** We are the BUYER. Supplier ships to us.
- **OUTBOUND:** We are the SELLER. We ship to government agency.

---

### Q4: CONTRACT AS AGGREGATE ROOT - TEST CASES

**CASE A: Bid won. Formal contract signed. Normal execution.**
```
Opportunity (status: WON)
    │
    ▼
PostWinCase (NEW)
    │
    ▼
Instrument (type: CONTRACT)
    │
    ▼
Execution proceeds normally
```
Result: WORKS

**CASE B: Bid won. NO formal contract. Only Empenho + Ordem de Fornecimento.**
```
Opportunity (status: WON)
    │
    ▼
PostWinCase (NEW)
    │
    ▼
Instrument (type: EMPENHO) ──> value: R$100,000
Instrument (type: ORDEM) ──> supplyAuthorization for 50 units
    │
    ▼
Execution proceeds without Contract
```
Result: WORKS - No hack needed, no missing entity.

**CASE C: Price Registration Agreement (ARP). Multiple empenhos, orders, deliveries.**
```
Opportunity (status: WON)
    │
    ▼
PostWinCase (NEW)
    │
    ▼
Instrument (type: ARP) ──> validity: 12 months
    │
    ├── Instrument (type: EMPENHO #1) ──> R$30,000
    ├── Instrument (type: EMPENHO #2) ──> R$45,000
    ├── Instrument (type: ORDEM #1) ──> 15 units
    ├── Instrument (type: ORDEM #2) ──> 22 units
    ├── ContractDelivery #1
    ├── ContractDelivery #2
    ├── Invoice #1
    ├── Invoice #2
    └── Payment #1 (covering both)
```
Result: WORKS - ARP is the parent instrument, individual executions link to it.

**CASE D: One opportunity generates MORE THAN ONE instrument.**
```
Opportunity (status: WON)
    │
    ▼
PostWinCase (NEW)
    │
    ├── Instrument (type: CONTRACT) ──> Main agreement
    ├── Instrument (type: EMPENHO #1) ──> First fiscal year budget
    ├── Instrument (type: EMPENHO #2) ──> Second fiscal year budget
    └── Instrument (type: ORDEM) ──> Current supply request
```
Result: WORKS - PostWinCase aggregates all instruments regardless of count.

**CONCLUSION:** Contract CANNOT be the aggregate root. PostWinCase is the correct aggregate root.

---

### Q5: HYPOTHESIS ANALYSIS - PostWinExecution Hierarchy

**Proposed Hierarchy:**
```
Opportunity
     │
     ▼
PostWinCase (aggregate root)
     │
     ├── Instruments[]
     │      ├── Contract
     │      └── PriceRegistrationAgreement
     │
     ├── SupplyOrders[]
     ├── PurchaseOrders[]
     ├── InboundReceipts[]
     ├── ContractDeliveries[]
     ├── Invoices[]
     ├── Receivables[]
     ├── Payments[]
     └── OperationalCosts[]
```

**Comparison with Current Model:**
| Aspect | Current | Proposed | Improvement |
|--------|---------|----------|-------------|
| Aggregate Root | Contract (incomplete) | PostWinCase | Handles all cases |
| Instrument Types | Separate tables or fields | Single Instrument with type | Unified, extensible |
| Flow Direction | Implicit | Explicit Inbound/Outbound | Clearer architecture |
| MVP Readiness | Requires rework | Designed for MVP | Faster implementation |

**Decision:** ADOPT PostWinCase as aggregate root. The hierarchy improves clarity without unnecessary abstraction.

---

### Q6: CONTRACT INSTRUMENTS - TYPE vs ENTITIES

**Analysis:**

| Approach | Advantages | Disadvantages |
|----------|------------|---------------|
| Separate Entities | Type safety, explicit relationships | Proliferation of tables, near-identical schemas |
| Single Entity + Type | Unified schema, easy extension | Requires enum discipline, less type safety |

**Decision:** SINGLE `Instrument` ENTITY WITH TYPE FIELD

```typescript
Instrument {
  id: UUID
  postWinCaseId: UUID (FK)
  type: InstrumentType
  number: string
  issueDate: date
  effectiveDate: date (nullable)
  expirationDate: date (nullable)
  value: decimal (nullable)
  status: InstrumentStatus
  notes: text (nullable)

  // Type-specific data stored as JSONB
  metadata: jsonb
}

// Discriminated by type
enum InstrumentType {
  CONTRACT              // Formal signed contract
  PRICE_REGISTRATION   // Ata de Registro de Preços (ARP)
  COMMITMENT           // Empenho
  SUPPLY_AUTHORIZATION // Ordem de Fornecimento
  OTHER                // Fallback
}
```

**Justification:**
- All instruments share: number, date, value, status, counterparty
- Type-specific behavior handled via metadata JSONB and application logic
- Adding new types doesn't require schema migration
- Avoids creating 5+ nearly identical tables

---

### Q7: EMPENHO vs ORDEM DE FORNECIMENTO - NOT THE SAME

**Decision:** KEEP SEPARATE ENTITIES (as Instrument subtypes by type)

| Aspect | Empenho (Commitment) | Ordem de Fornecimento (Supply Auth) |
|--------|---------------------|-------------------------------------|
| Function | Financial/Budgetary | Operational/Logistical |
| Authority | Budget holder (government) | Contract manager |
| Purpose | Reserves funds | Directs delivery |
| Lifecycle | Creates budget reservation | Triggers execution |
| Value | Always has value | May reference contract price |
| Relationship | Can exist without Ordem | Usually derived from Empenho |

**Example Relationship:**
```
Instrument (type: EMPENHO)
  number: "2025NE00001"
  value: R$150,000
  metadata: { budgetCode: "3390.33.90" }

Instrument (type: SUPPLY_AUTHORIZATION)
  number: "OS-001/2025"
  metadata: {
    relatedEmpenhoId: "2025NE00001",
    requestedDeliveryDate: "2025-02-15"
  }
```

**Key Rule:** Never collapse these into a single `orderNumber` field. They serve different purposes and may exist independently.

---

### Q8: ITEM LIFECYCLE - FINAL

```
OpportunityItem
       │
       │ (Bid won)
       ▼
ProposalItem
       │
       │ (Award confirmed)
       ▼
AwardedItem
       │
       │ (Execution begins)
       ▼
ExecutionItem ─────────────────────────────────────────┐
       │                                                │
       ├────────────────────────────────────────────┐   │
       ▼                                             ▼   ▼
SupplyOrderItem                            ContractItem (reference)
       │                                             │
       │ (We issue purchase order)                  │ (Delivery planning)
       ▼                                             ▼
PurchaseOrderItem                          ContractDeliveryItem
       │                                             │
       │ (Supplier ships)                           │ (Agency receives)
       ▼                                             ▼
InboundReceiptItem ──────────────────────────► AcceptanceRecord
       │
       │ (Stock available)
       ▼
InventorySnapshot (implicit, computed)
       │
       │ (Billing)
       ▼
InvoiceItem ──────────────────────────────────────► PaymentAllocation
```

**For Each Step - Entity Type:**

| Stage | Entity Type | Notes |
|-------|-------------|-------|
| OpportunityItem | Reference | Links to Opportunity |
| ProposalItem | Reference | Links to Proposal, contains our offered price |
| AwardedItem | Snapshot | Frozen at award moment, forms execution baseline |
| ExecutionItem | Own Entity | Active execution tracking, mutable state |
| SupplyOrderItem | Reference | Aggregates demand from ExecutionItems |
| PurchaseOrderItem | Own Entity | Links to supplier, contains purchase price |
| InboundReceiptItem | Own Entity | Links to PO item, records received quantity |
| ContractItem | Reference | Links to ExecutionItem for delivery tracking |
| ContractDeliveryItem | Own Entity | Links to ExecutionItem, records delivered quantity |
| AcceptanceRecord | Own Entity | Links to DeliveryItem, records agency confirmation |
| InvoiceItem | Own Entity | Links to DeliveryItem(s), records billing |
| PaymentAllocation | Reference | Links to InvoiceItem(s) |

---

### Q9: QUANTITY TRACEABILITY

**Example Trace:**
```
SupplyOrder #001: 50 units requested
    │
    ├── PurchaseOrder to Supplier X: 30 units
    │       │
    │       └── InboundReceipt from X: 30 units ✓
    │
    └── PurchaseOrder to Supplier Y: 25 units
            │
            └── InboundReceipt from Y: 20 units (5 pending)

Total Purchased: 55 units
Total Received: 50 units
Available Stock: 50 units

ContractDelivery #1: 30 units delivered
    │
    └── AcceptanceRecord: 30 units accepted ✓

ContractDelivery #2: 15 units delivered
    │
    └── AcceptanceRecord: 15 units accepted ✓

Total Delivered: 45 units
Total Accepted: 45 units
Remaining: 5 units pending delivery
```

**Traceability Query Result:**
```
Quantity Requested:     50 units (SupplyOrder #001)
Quantity Purchased:     55 units (PO X: 30, PO Y: 25)
Quantity Received:      50 units (X delivered 30, Y delivered 20)
Quantity Delivered:     45 units (CD #1: 30, CD #2: 15)
Quantity Accepted:      45 units (AR #1: 30, AR #2: 15)
Quantity Shortfall:      5 units (Y pending delivery)
Quantity Available:      5 units (50 received - 45 delivered)
```

**Implementation Note:** This is NOT a WMS. We track:
- Ordered vs Purchased (procurement tracking)
- Purchased vs Received (supplier performance)
- Requested vs Delivered (fulfillment tracking)

No lot numbers, serial numbers, or warehouse locations tracked at MVP scope.

---

### Q10: NOT A COMPLETE INVENTORY SYSTEM

**Explicitly NOT Building:**
- Lot management
- Serial number tracking
- Warehouse location management
- Bin/shelf tracking
- Pick/pack/ship workflows
- Inventory valuation methods
- Reorder point automation
- ABC analysis
- Dead stock tracking

**Explicitly Building:**
- Total quantity purchased from suppliers
- Total quantity received from suppliers
- Total quantity delivered to government agency
- Total quantity pending delivery
- Basic stock availability calculation

**Core Question Answered:** "Do we have stock to fulfill this delivery?"
```
Available Stock = SUM(InboundReceiptItems.quantity)
                - SUM(ContractDeliveryItems.quantity)
```

---

### Q11: INVOICE ITEMS

**Decision:** KEEP InvoiceItem AS SEPARATE ENTITY

**Rationale:**

| Scenario | Without InvoiceItem | With InvoiceItem |
|----------|---------------------|------------------|
| Invoice R$100,000 for 50 units delivered | Must retro-engineer from DeliveryItems | Clear: Invoice covers InvoiceItems X, Y, Z |
| Partial delivery invoiced | Must track which deliveries are invoiced | InvoiceItem links to specific DeliveryItems |
| Multiple deliveries, one invoice | Complex multi-link field | InvoiceItems[] naturally contains all |
| Billing disputes | Difficult to prove what was claimed | InvoiceItems prove exact billing scope |

**Example:**
```
ContractDelivery #1: 30 units @ R$1,000 = R$30,000
ContractDelivery #2: 20 units @ R$1,000 = R$20,000
Invoice #1: R$50,000
  └── InvoiceItem #1: 30 units (→ DeliveryItem from CD #1)
  └── InvoiceItem #2: 20 units (→ DeliveryItem from CD #2)

Invoice #2: R$10,000 (for CD #3 delivery of 10 units)
  └── InvoiceItem #3: 10 units (→ DeliveryItem from CD #3)
```

**InvoiceItem Entity:**
```typescript
InvoiceItem {
  id: UUID
  invoiceId: UUID (FK)
  contractDeliveryItemId: UUID (FK, nullable)
  description: string
  quantity: decimal
  unitPrice: decimal
  totalValue: decimal
  taxValue: decimal (nullable)
  metadata: jsonb
}
```

---

### Q12: PAYMENT ALLOCATION

**Decision:** MVP LIMITATION - Single payment per invoice initially

**Explicitly Deferred:**
- Partial payments
- Overpayments
- Payment allocation across multiple invoices
- Payment splitting
- Advance payments

**MVP Scope:**
```
Invoice #1: R$100,000
    │
    └── Payment #1: R$100,000 (full payment)

Invoice #2: R$50,000
    │
    └── Payment #2: R$50,000 (full payment)
```

**Future Enhancement Path:**
```typescript
Payment {
  id: UUID
  postWinCaseId: UUID (FK)
  paymentDate: date
  totalAmount: decimal
  paymentMethod: PaymentMethod
  bankReference: string (nullable)
  status: PaymentStatus
}

PaymentAllocation {
  id: UUID
  paymentId: UUID (FK)
  invoiceId: UUID (FK)
  allocatedAmount: decimal
  allocationDate: date
}
```

**Note:** When payment allocation is needed, add PaymentAllocation entity. Don't build it preventively.

---

### Q13: RECEIVABLE - FINAL EVALUATION

**Decision:** REMOVE separate Receivable entity. Enhance Invoice.

**Critical Question:** What behavior does Receivable have that Invoice doesn't?

| Potential Behavior | Invoice Already Has? | Solution |
|--------------------|---------------------|----------|
| dueDate | No | Add to Invoice |
| expectedPaymentDate | No | Add to Invoice |
| overdue state | Computable | Add computed field |
| partial payment status | Partial | Add paymentStatus to Invoice |
| payment forecast | N/A | Out of scope |
| collection notes | No | Add notes field to Invoice |
| aging analysis | Computable | Add computed fields |

**Enhanced Invoice Entity:**
```typescript
Invoice {
  id: UUID
  postWinCaseId: UUID (FK)
  instrumentId: UUID (FK, nullable) // Empenho reference
  invoiceNumber: string
  issueDate: date
  dueDate: date (nullable)
  expectedPaymentDate: date (nullable)
  totalValue: decimal
  taxValue: decimal (nullable)
  status: InvoiceStatus // DRAFT, ISSUED, PARTIAL, PAID, CANCELLED
  paymentStatus: PaymentStatus // PENDING, PARTIAL, PAID, OVERDUE
  notes: text (nullable)
  paidAmount: decimal (default: 0) // Track partial payments
  paidDate: date (nullable)
}

Computed at runtime:
  remainingAmount = totalValue - paidAmount
  isOverdue = dueDate < today AND paymentStatus != PAID
  daysOverdue = today - dueDate (if overdue)
```

**Conclusion:** Invoice with enhanced fields eliminates need for separate Receivable entity.

---

### Q14: CONTRACT TYPE FLEXIBILITY

**Decision:** Use Instrument with type discrimination. Contract is just one type.

**Correct Model:**
```typescript
// DON'T DO THIS:
Contract {
  type: 'EMPENHO' // Wrong semantic - Contract is not Empenho
}

// DO THIS:
Instrument {
  type: 'CONTRACT' // This is a contract
}

Instrument {
  type: 'COMMITMENT' // This is an empenho
}
```

**Semantic Integrity:**
- `Contract` implies a signed agreement with legal terms
- `Empenho` is a budget commitment document
- Forcing them into one "Contract" table with type=EMPENHO breaks mental models

**Naming Convention:**
- Entity: `Instrument` (the general concept)
- Instances have type: `CONTRACT`, `COMMITMENT`, etc.
- Code references: `instrument.type === 'COMMITMENT'`

---

### Q15: SOURCE OF TRUTH MATRIX

| Metric | Primary Source | Update Trigger | Notes |
|--------|---------------|----------------|-------|
| Won Value | Opportunity.wonValue | Manual entry on win | From winning proposal |
| Awarded Quantity | AwardedItem.quantity | Award confirmation | Frozen snapshot |
| Contracted Quantity | Instrument (CONTRACT).value / item quantity | Contract signed | Via ContractItems |
| Requested Quantity | SupplyOrderItem.quantity | Supply order issued | Demand aggregation |
| Purchased Quantity | PurchaseOrderItem.quantity | PO issued | Supplier commitment |
| Received Quantity | InboundReceiptItem.quantity | Goods received | Physical receipt |
| Delivered Quantity | ContractDeliveryItem.quantity | Goods shipped | Dispatch recorded |
| Invoiced Quantity | InvoiceItem.quantity | Invoice issued | Billing event |
| Received Value | Payment.amount | Payment received | Bank confirmation |
| Outstanding Receivable | Invoice.remainingAmount | Payment received | Computed |

**Single Source Principle:** Each metric has exactly ONE authoritative source. No metric is derived from multiple entities.

---

### Q16: OFFICIAL FORMULAS

**CONTRACTED VALUE:**
```
ContractedValue = SUM(ContractItem.quantity × ContractItem.unitPrice)
                 OR Instrument.value (if global instrument)
```
Source: Contract or Instrument (CONTRACT type)

**ORDERED VALUE:**
```
OrderedValue = SUM(SupplyOrderItem.quantity × SupplyOrderItem.unitPrice)
```
Source: SupplyOrderItems (based on contract prices)

**PURCHASED COST:**
```
PurchasedCost = SUM(PurchaseOrderItem.quantity × PurchaseOrderItem.unitPrice)
```
Source: PurchaseOrderItems (actual supplier prices)

**DELIVERED VALUE:**
```
DeliveredValue = SUM(ContractDeliveryItem.quantity × ContractDeliveryItem.unitPrice)
```
Source: ContractDeliveryItems

**INVOICED VALUE:**
```
InvoicedValue = SUM(InvoiceItem.quantity × InvoiceItem.unitPrice)
```
Source: InvoiceItems

**OUTSTANDING RECEIVABLE:**
```
OutstandingReceivable = SUM(Invoice.totalValue - Invoice.paidAmount)
                       WHERE Invoice.paymentStatus != PAID
```
Source: Invoices (computed)

**RECEIVED VALUE:**
```
ReceivedValue = SUM(Payment.amount)
```
Source: Payments

**ESTIMATED PROFIT:**
```
EstimatedProfit = ContractedValue - PurchasedCost - EstimatedTax - OperationalCosts
```
Uses: Contract values, PurchaseOrder costs, tax estimates, operational costs

**ACTUAL PROFIT:**
```
ActualProfit = InvoicedValue - PurchasedCost - ActualTax - OperationalCosts
```
Uses: Invoice values, actual costs, actual taxes paid

**ESTIMATED MARGIN:**
```
EstimatedMargin = (EstimatedProfit / ContractedValue) × 100
```

**ACTUAL MARGIN:**
```
ActualMargin = (ActualProfit / InvoicedValue) × 100
```

**TAX HANDLING:**
- Tax is calculated at Proposal stage using tax rules
- Tax snapshot taken at Award moment
- Actual tax recorded when Invoice is issued
- Compare: EstimatedTax vs ActualTax for variance analysis

---

### Q17: TAXES

**Decision:** Freeze tax snapshot at award moment, track actual separately.

**Implementation:**
```typescript
// At Award moment (frozen):
AwardedItem {
  unitPrice: 1000.00
  taxRate: 0.18
  taxValue: 180.00
  totalWithTax: 1180.00
}

// At Invoice moment (actual):
InvoiceItem {
  unitPrice: 1000.00
  taxRate: 0.18  // May differ if law changed
  taxValue: 180.00
  totalWithTax: 1180.00
}

// Variance captured:
TaxVariance = InvoiceItem.taxValue - AwardedItem.taxValue
```

**NOT Building:**
- Tax return generation
- Tax compliance reporting
- Multi-jurisdiction tax rules
- Tax calculation engine

**Building:**
- Tax snapshot at award
- Tax recording at invoice
- Basic variance reporting

---

### Q18: FINAL MODEL MATRIX

| Entity | Action | Justification |
|--------|--------|---------------|
| Opportunity | KEEP | Existing, correctly models bid opportunity |
| OpportunityItem | KEEP | Existing, correctly models line items |
| Proposal | KEEP | Existing, models our bid submission |
| ProposalItem | KEEP | Existing, models our pricing per item |
| PostWinCase | **CREATE** | New aggregate root for post-win execution |
| Instrument | **CREATE** | Unified entity for all contract instruments |
| SupplyOrder | **CREATE** | Aggregates demand before procurement |
| SupplyOrderItem | **CREATE** | Individual line items for supply orders |
| PurchaseOrder | KEEP | Existing, correctly models supplier contracts |
| PurchaseOrderItem | KEEP | Existing, correctly models supplier line items |
| InboundReceipt | **CREATE** | Records goods received from suppliers |
| InboundReceiptItem | **CREATE** | Individual received items |
| ContractDelivery | **CREATE** | Records deliveries to government agency |
| ContractDeliveryItem | **CREATE** | Individual delivered items |
| AcceptanceRecord | **CREATE** | Records agency acceptance of delivery |
| Invoice | **CREATE** | Records billing to government |
| InvoiceItem | **CREATE** | Individual invoiced items |
| Payment | **CREATE** | Records money received |
| OperationalCost | **CREATE** | Tracks execution costs beyond purchases |

**RENAME:**
| Old Name | New Name | Reason |
|----------|----------|--------|
| Contract | Instrument | More inclusive of all instrument types |
| ContractItem | ExecutionItem | Represents execution baseline, not just contract |

---

### Q19: ERD FINAL

See Section 12 below. The ERD reflects all decisions made in this document.

---

## 2. FINAL DECISIONS

| Decision | Status |
|----------|--------|
| PostWinCase as aggregate root | APPROVED |
| Instrument as unified contract entity | APPROVED |
| Separate PurchaseOrderItem and DeliveryItem | APPROVED |
| InvoiceItem as separate entity | APPROVED |
| Simplified Invoice (no separate Receivable) | APPROVED |
| Inbound/Outbound flow distinction | APPROVED |
| SupplyOrder aggregation before Purchase | APPROVED |
| OperationalCost tracking | APPROVED |
| Payment without allocation (MVP) | APPROVED |

---

## 3. AGGREGATE ROOT ANALYSIS

### Why PostWinCase?

1. **Handles Case B (No Contract):** PostWinCase exists without requiring a Contract instrument. ARP + Empenho scenarios work naturally.

2. **Handles Case C (Multiple Instruments):** Multiple Instrument entities of any type can attach to one PostWinCase.

3. **Handles Case D (Multiple Instruments):** No limit on instrument count or type diversity.

4. **Natural Boundary:** Everything that happens after winning belongs to one PostWinCase. When the case closes (fully executed, cancelled, expired), the aggregate is complete.

5. **Query-Friendly:** All execution metrics aggregate through PostWinCase.

### Why NOT Contract?

- Contract is too specific (implies formal agreement)
- Some opportunities never produce a Contract
- Multiple instruments may exist alongside a Contract
- Making Contract the root requires awkward workarounds

---

## 4. INSTRUMENT DESIGN

### Instrument Entity

```typescript
Instrument {
  id: UUID
  postWinCaseId: UUID (FK, required)
  type: InstrumentType (required)
  number: string (required)
  description: string (nullable)
  issueDate: date (required)
  effectiveDate: date (nullable)
  expirationDate: date (nullable)
  value: decimal (nullable)
  status: InstrumentStatus (required)
  counterpartyName: string (nullable)
  counterpartyDocument: string (nullable)
  metadata: jsonb (nullable)
  createdAt: timestamp
  updatedAt: timestamp
}

enum InstrumentType {
  CONTRACT              // 1: Formal signed contract
  PRICE_REGISTRATION    // 2: Ata de Registro de Preços (ARP)
  COMMITMENT            // 3: Empenho
  SUPPLY_AUTHORIZATION  // 4: Ordem de Fornecimento
  OTHER                 // 5: Fallback
}

enum InstrumentStatus {
  DRAFT
  ACTIVE
  FULFILLED
  CANCELLED
  EXPIRED
}
```

### Type-Specific Metadata

```typescript
// For CONTRACT
{
  contractType: "PRICE_LUMP_SUM" | "UNIT_PRICE" | "MIXED",
  legalBasis: "Art. 6°, Lei 14.133/2021",
  guaranteeRequired: true,
  guaranteeValue: 5000.00
}

// For PRICE_REGISTRATION
{
  registryNumber: "ARP/2025/001",
  validityEndDate: "2026-01-14",
  initialCatalogValue: 100000.00,
  itemsRegistered: 15
}

// For COMMITMENT (Empenho)
{
  budgetCode: "3390.33.90",
  budgetYear: 2025,
  commitmentType: "ESTIMATED" | "GLOBAL" | "ESTIMATIVA",
  source: "UG 123456"
}

// For SUPPLY_AUTHORIZATION (Ordem de Fornecimento)
{
  relatedCommitmentId: "uuid-of-empenho",
  deliveryDeadline: "2025-03-01",
  deliveryAddress: "string",
  contactPerson: "string"
}
```

---

## 5. INBOUND/OUTBOUND FLOW

### Complete Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        GOVERNMENT SIDE                               │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────────────┐  │
│  │   Instrument │    │   Instrument │    │   ContractDelivery    │  │
│  │ (COMMITMENT) │    │ (SUPPLY_AUTH)│───▶│   + ContractDeliveryItem │  │
│  └──────────────┘    └──────────────┘    └──────────┬───────────┘  │
│                                                      │              │
└──────────────────────────────────────────────────────┼──────────────┘
                                                       │
                                                       ▼
                                              ┌──────────────────┐
                                              │ AcceptanceRecord │
                                              └──────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                         COMPANY SIDE (INBOUND)                        │
│                                                                      │
│  ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐  │
│  │   SupplyOrder   │    │  PurchaseOrder  │    │  InboundReceipt │  │
│  │ + SupplyOrderItem│──▶│+PurchaseOrderItem│──▶│+InboundReceiptItem│  │
│  └─────────────────┘    └─────────────────┘    └────────┬────────┘  │
│                                                          │          │
│                            Available Stock ◀────────────┘          │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                         COMPANY SIDE (OUTBOUND)                       │
│                                                                      │
│  Available Stock ──────▶ ContractDelivery ◀───── SupplyOrder       │
│                            + DeliveryItem                            │
│                                   │                                  │
│                                   ▼                                  │
│                              Invoice                                 │
│                              + InvoiceItem                           │
│                                   │                                  │
│                                   ▼                                  │
│                              Payment                                 │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                      CROSS-CUTTING                                   │
│                                                                      │
│  PostWinCase ◀─── OperationalCost (execution expenses)             │
│                                                                      │
│  Payment ──────────────────▶ Invoiced Value tracking                │
└─────────────────────────────────────────────────────────────────────┘
```

### Flow Summary

| Phase | Direction | Primary Entities |
|-------|-----------|------------------|
| Demand Aggregation | N/A | SupplyOrder → SupplyOrderItem |
| Procurement | INBOUND | PurchaseOrder → InboundReceipt |
| Execution | OUTBOUND | ContractDelivery → Invoice → Payment |
| Tracking | Both | PostWinCase aggregates all |

---

## 6. ITEM LIFECYCLE

### Complete Lifecycle with Entity Types

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           LIFECYCLE STAGES                              │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  1. OPPORTUNITY ITEM                                                     │
│     Entity: OpportunityItem (Reference)                                 │
│     Contains: product, estimated quantity, government budget            │
│     Snapshot: No (live reference)                                      │
│                                                                         │
│  2. PROPOSAL ITEM                                                       │
│     Entity: ProposalItem (Reference)                                    │
│     Contains: our proposed price, delivery terms, compliance            │
│     Snapshot: No (live reference)                                      │
│                                                                         │
│  3. AWARDED ITEM                                                       │
│     Entity: AwardedItem (Snapshot)                                     │
│     Contains: frozen price at award, frozen quantity, tax snapshot      │
│     Snapshot: YES (immutable after award)                              │
│                                                                         │
│  4. EXECUTION ITEM                                                     │
│     Entity: ExecutionItem (Reference to AwardedItem)                   │
│     Contains: current progress, remaining quantity, execution status   │
│     Snapshot: No (mutable, derived from AwardedItem)                   │
│                                                                         │
│  5. SUPPLY ORDER ITEM                                                   │
│     Entity: SupplyOrderItem (Aggregation)                              │
│     Contains: requested quantity from one supply order                 │
│     Snapshot: No (can be modified)                                     │
│     Links to: ExecutionItem                                            │
│                                                                         │
│  6. PURCHASE ORDER ITEM                                                 │
│     Entity: PurchaseOrderItem (Own Entity)                             │
│     Contains: supplier, quantity bought, purchase price, supplier deadline│
│     Snapshot: No (can track changes)                                   │
│     Links to: SupplyOrderItem (optional), ExecutionItem                │
│                                                                         │
│  7. INBOUND RECEIPT ITEM                                                │
│     Entity: InboundReceiptItem (Own Entity)                            │
│     Contains: quantity received, condition, receipt date               │
│     Snapshot: No (records actual receipt)                              │
│     Links to: PurchaseOrderItem                                        │
│                                                                         │
│  8. CONTRACT DELIVERY ITEM                                              │
│     Entity: ContractDeliveryItem (Own Entity)                          │
│     Contains: quantity delivered, delivery date, destination           │
│     Snapshot: No (records actual delivery)                             │
│     Links to: ExecutionItem, SupplyOrderItem (optional)               │
│                                                                         │
│  9. ACCEPTANCE RECORD                                                   │
│     Entity: AcceptanceRecord (Own Entity)                              │
│     Contains: quantity accepted, acceptance date, protocol number      │
│     Snapshot: No (records official acceptance)                         │
│     Links to: ContractDeliveryItem                                     │
│                                                                         │
│  10. INVOICE ITEM                                                       │
│      Entity: InvoiceItem (Own Entity)                                  │
│      Contains: invoiced quantity, unit price, tax, total              │
│      Snapshot: No (records actual billing)                             │
│      Links to: ContractDeliveryItem (optional)                        │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Transition Rules

| Transition | Trigger | Validation |
|------------|---------|------------|
| OpportunityItem → ProposalItem | Proposal submitted | Proposal references Opportunity |
| ProposalItem → AwardedItem | Bid won | Award confirmation |
| AwardedItem → ExecutionItem | Execution starts | Manual activation |
| ExecutionItem → SupplyOrderItem | Supply order created | Links to ExecutionItem |
| SupplyOrderItem → PurchaseOrderItem | PO issued | References SupplyOrderItem |
| PurchaseOrderItem → InboundReceiptItem | Goods received | Links to PO Item |
| ExecutionItem → ContractDeliveryItem | Goods shipped | Links to ExecutionItem |
| ContractDeliveryItem → AcceptanceRecord | Agency confirms | Links to DeliveryItem |
| ContractDeliveryItem → InvoiceItem | Invoice issued | Links to DeliveryItem |

---

## 7. QUANTITY TRACEABILITY

### Trace Example: Complete Scenario

```
OPPORTUNITY: "Supply 100 units of Product X to Hospital"
  └─> OpportunityItem: quantity = 100

PROPOSAL: We bid R$500/unit
  └─> ProposalItem: ourPrice = 500.00

AWARDED: Won at R$500/unit
  └─> AwardedItem: quantity = 100, unitPrice = 500.00

═══════════════════════════════════════════════════════════════════════
                        EXECUTION PHASE
═══════════════════════════════════════════════════════════════════════

SUPPLY ORDER #001: Request 60 units
  └─> SupplyOrderItem: quantity = 60

  PURCHASE ORDER #001: Order 60 units from Supplier A
    └─> PurchaseOrderItem: quantity = 60, unitPrice = 350.00

    INBOUND RECEIPT #001: Received 58 units (2 damaged)
      └─> InboundReceiptItem: quantity = 58

SUPPLY ORDER #002: Request 50 units (additional need)
  └─> SupplyOrderItem: quantity = 50

  PURCHASE ORDER #002: Order 50 units from Supplier B
    └─> PurchaseOrderItem: quantity = 50, unitPrice = 340.00

    INBOUND RECEIPT #002: Received 50 units (complete)
      └─> InboundReceiptItem: quantity = 50

═══════════════════════════════════════════════════════════════════════
                      AVAILABLE STOCK CALCULATION
═══════════════════════════════════════════════════════════════════════

  Total Purchased: 60 + 50 = 110 units
  Total Received: 58 + 50 = 108 units
  Available Stock: 108 units

═══════════════════════════════════════════════════════════════════════
                      DELIVERY PHASE
═══════════════════════════════════════════════════════════════════════

CONTRACT DELIVERY #001: First delivery to Hospital
  └─> ContractDeliveryItem: quantity = 40 units

  ACCEPTANCE RECORD #001: Hospital accepted 40 units
    └─> AcceptanceRecord: quantity = 40, protocol = "2025-H-001"

CONTRACT DELIVERY #002: Second delivery to Hospital
  └─> ContractDeliveryItem: quantity = 50 units

  ACCEPTANCE RECORD #002: Hospital accepted 50 units
    └─> AcceptanceRecord: quantity = 50, protocol = "2025-H-002"

═══════════════════════════════════════════════════════════════════════
                      INVOICING PHASE
═══════════════════════════════════════════════════════════════════════

INVOICE #001: Bill first delivery
  └─> InvoiceItem #1: 40 units × R$500 = R$20,000
      └─> Links to: ContractDeliveryItem #001

INVOICE #002: Bill second delivery
  └─> InvoiceItem #2: 50 units × R$500 = R$25,000
      └─> Links to: ContractDeliveryItem #002

═══════════════════════════════════════════════════════════════════════
                      FINAL STATUS
═══════════════════════════════════════════════════════════════════════

  Awarded: 100 units @ R$500 = R$50,000
  Delivered: 90 units
  Pending: 10 units
  Invoiced: 90 units = R$45,000
  Outstanding: 10 units = R$5,000

  Cost Paid to Suppliers: (60×350) + (50×340) = R$37,000
  Revenue Expected: R$50,000
  Revenue Invoiced: R$45,000
  Revenue Received: R$0 (awaiting payment)

  Estimated Profit: R$50,000 - R$37,000 = R$13,000 (26%)
  Actual Profit (invoiced): R$45,000 - R$37,000 = R$8,000 (17.7%)
```

### Availability Query

```sql
-- Available stock for a PostWinCase
SELECT
  SUM(iri.quantity) - SUM(cdi.quantity) as available_stock
FROM post_win_cases pwc
LEFT JOIN inbound_receipt_items iri ON iri.post_win_case_id = pwc.id
LEFT JOIN contract_delivery_items cdi ON cdi.post_win_case_id = pwc.id
WHERE pwc.id = :post_win_case_id;
```

---

## 8. SOURCE OF TRUTH MATRIX

| Metric | Source Entity | Field | When Updated |
|--------|--------------|-------|--------------|
| Won Value | Opportunity | wonValue | Manual entry when bid won |
| Awarded Quantity | AwardedItem | quantity | Award confirmation |
| Awarded Price | AwardedItem | unitPrice | Award confirmation |
| Awarded Tax | AwardedItem | taxRate, taxValue | Award confirmation |
| Contracted Value | Instrument (CONTRACT) | value | Contract signed |
| Contracted Items | ContractItem | quantity, unitPrice | Contract created |
| ARP Value | Instrument (PRICE_REGISTRATION) | value | ARP registered |
| Empenho Value | Instrument (COMMITMENT) | value | Empenho issued |
| Requested Quantity | SupplyOrderItem | quantity | Supply order issued |
| Purchased Quantity | PurchaseOrderItem | quantity | PO issued |
| Purchase Price | PurchaseOrderItem | unitPrice | PO issued |
| Received Quantity | InboundReceiptItem | quantity | Goods received |
| Delivered Quantity | ContractDeliveryItem | quantity | Goods shipped |
| Delivered Price | ContractDeliveryItem | unitPrice | At delivery time |
| Accepted Quantity | AcceptanceRecord | quantity | Agency confirms |
| Acceptance Protocol | AcceptanceRecord | protocolNumber | Agency confirms |
| Invoiced Quantity | InvoiceItem | quantity | Invoice issued |
| Invoiced Value | InvoiceItem | totalValue | Invoice issued |
| Invoice Tax | InvoiceItem | taxValue | Invoice issued |
| Paid Amount | Payment | amount | Payment received |
| Paid Date | Payment | paymentDate | Payment received |
| Operational Cost | OperationalCost | amount | Cost recorded |

---

## 9. FORMULA DEFINITIONS

### Core Formulas

```typescript
// CONTRACTED VALUE
const contractedValue = sum(
  contractItems.map(item => item.quantity * item.unitPrice)
);
// OR if instrument has global value
const contractedValue = instrument.value;

// ESTIMATED REVENUE (at award)
const estimatedRevenue = awardedItem.quantity * awardedItem.unitPrice;

// PURCHASED COST (actual)
const purchasedCost = sum(
  purchaseOrderItems.map(item => item.quantity * item.unitPrice)
);

// DELIVERED VALUE
const deliveredValue = sum(
  deliveryItems.map(item => item.quantity * item.unitPrice)
);

// INVOICED VALUE
const invoicedValue = sum(
  invoiceItems.map(item => item.quantity * item.unitPrice)
);

// RECEIVED VALUE
const receivedValue = sum(
  payments.map(payment => payment.amount)
);

// OUTSTANDING RECEIVABLE
const outstandingReceivable = sum(
  invoices
    .filter(inv => inv.paymentStatus !== 'PAID')
    .map(inv => inv.totalValue - inv.paidAmount)
);

// AVAILABLE STOCK
const availableStock = totalReceived - totalDelivered;

// REMAINING TO DELIVER
const remainingToDeliver = awardedQuantity - totalDelivered;

// ESTIMATED PROFIT
const estimatedProfit = contractedValue - purchasedCost - operationalCosts;

// ACTUAL PROFIT (based on invoiced)
const actualProfit = invoicedValue - purchasedCost - operationalCosts;

// ESTIMATED MARGIN
const estimatedMargin = (estimatedProfit / contractedValue) * 100;

// ACTUAL MARGIN
const actualMargin = (actualProfit / invoicedValue) * 100;
```

---

## 10. FINAL MODEL MATRIX

| Entity | Action | Justification |
|--------|--------|---------------|
| Opportunity | KEEP | Existing, correctly models bid opportunity phase |
| OpportunityItem | KEEP | Existing, correctly models line items |
| Proposal | KEEP | Existing, models our bid submission |
| ProposalItem | KEEP | Existing, models our pricing per item |
| PostWinCase | **CREATE** | New aggregate root for post-win execution |
| Instrument | **CREATE** | Unified entity for all contract instruments (Contract, ARP, Empenho, Ordem) |
| SupplyOrder | **CREATE** | Aggregates demand before procurement decisions |
| SupplyOrderItem | **CREATE** | Individual line items for supply orders |
| PurchaseOrder | KEEP | Existing, correctly models supplier contracts |
| PurchaseOrderItem | KEEP | Existing, correctly models supplier line items |
| InboundReceipt | **CREATE** | Records goods received from suppliers |
| InboundReceiptItem | **CREATE** | Individual received items |
| ExecutionItem | **RENAME** | Renamed from ContractItem, represents execution baseline |
| ContractDelivery | **CREATE** | Records deliveries to government agency |
| ContractDeliveryItem | **CREATE** | Individual delivered items |
| AcceptanceRecord | **CREATE** | Records agency acceptance of delivery |
| Invoice | **CREATE** | Records billing to government |
| InvoiceItem | **CREATE** | Individual invoiced items |
| Payment | **CREATE** | Records money received |
| OperationalCost | **CREATE** | Tracks execution costs beyond purchases |
| Receivable | **REMOVE** | Functionality absorbed into Invoice |

---

## 11. FINAL MODEL COUNT: 20 models

*(Not a goal - result of correct domain modeling)*

### By Phase

| Phase | Entities | Count |
|-------|----------|-------|
| Pre-Win (existing) | Opportunity, OpportunityItem, Proposal, ProposalItem | 4 |
| Award (existing) | AwardedItem | 1 |
| Post-Win (new) | PostWinCase | 1 |
| Instruments | Instrument | 1 |
| Demand | SupplyOrder, SupplyOrderItem | 2 |
| Procurement | PurchaseOrder, PurchaseOrderItem, InboundReceipt, InboundReceiptItem | 4 |
| Delivery | ExecutionItem, ContractDelivery, ContractDeliveryItem, AcceptanceRecord | 4 |
| Billing | Invoice, InvoiceItem, Payment | 3 |
| Costs | OperationalCost | 1 |
| **TOTAL** | | **20** |

---

## 12. ERD (Simplified)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              OPPORTUNITY PHASE                               │
│                                                                             │
│  ┌───────────────┐       ┌─────────────────────┐                          │
│  │  Opportunity  │──1:N──│  OpportunityItem    │                          │
│  └───────────────┘       └─────────────────────┘                          │
│          │                         │                                        │
│          │ 1:1                     │ 1:1                                     │
│          ▼                         ▼                                        │
│  ┌───────────────┐       ┌─────────────────────┐                          │
│  │   Proposal    │──1:N──│   ProposalItem     │                          │
│  └───────────────┘       └─────────────────────┘                          │
│          │                         │                                        │
│          │ 1:1                     │ 1:1                                     │
│          ▼                         ▼                                        │
│  ┌─────────────────────┐     ┌─────────────────────┐                        │
│  │   AwardedItem      │◄────│   ExecutionItem    │ (after execution starts)│
│  └─────────────────────┘     └─────────────────────┘                        │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                           POST-WIN CASE                                      │
│                                                                             │
│  ┌───────────────────┐                                                      │
│  │   PostWinCase     │◄─────────────────────────────────────┐             │
│  │   (AGGREGATE ROOT)│                                      │             │
│  └─────────┬─────────┘                                      │             │
│            │                                                │             │
│     ┌──────┼────────────────────────────────────────┐       │             │
│     │      │                                        │       │             │
│     ▼      ▼                                        ▼       ▼             │
│  ┌──────────────┐  ┌────────────────┐  ┌──────────────────────────────┐   │
│  │  Instrument  │  │  SupplyOrder  │  │      ContractDelivery        │   │
│  │  (type enum) │  │  (type enum)  │  │                              │   │
│  └──────┬───────┘  └───────┬────────┘  └──────────────┬───────────────┘   │
│         │                  │                          │                   │
│         │                  ▼                          ▼                   │
│         │         ┌────────────────┐         ┌────────────────────────┐    │
│         │         │SupplyOrderItem │         │ ContractDeliveryItem  │    │
│         │         └────────┬───────┘         └───────────┬────────────┘    │
│         │                  │                             │                 │
│         │                  │              ┌──────────────┘                 │
│         │                  │              ▼                                 │
│         │                  │     ┌───────────────────┐                      │
│         │                  │     │ AcceptanceRecord │                      │
│         │                  │     └───────────────────┘                      │
│         │                  │                                               │
│         │                  ▼                                               │
│         │         ┌────────────────┐         ┌────────────────────────┐    │
│         │         │ PurchaseOrder  │────────▶│    InboundReceipt      │    │
│         │         └───────┬────────┘         └───────────┬────────────┘    │
│         │                 │                             │                   │
│         │                 ▼                             ▼                   │
│         │         ┌────────────────┐         ┌────────────────────────┐    │
│         │         │PurchaseOrderItem│        │  InboundReceiptItem    │    │
│         │         └────────────────┘         └────────────────────────┘    │
│         │                                                                 │
│         ▼                                                                 │
│  ┌──────────────┐        ┌────────────────┐                              │
│  │   Invoice    │──1:N──▶│   InvoiceItem  │                              │
│  └──────┬───────┘        └────────────────┘                              │
│         │                                                                    │
│         ▼                                                                    │
│  ┌──────────────┐        ┌────────────────┐                              │
│  │   Payment    │        │OperationalCost │                              │
│  └──────────────┘        └────────────────┘                              │
│                                                                            │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Entity Relationships Summary

```
PostWinCase ─1:N──▶ Instrument
PostWinCase ─1:N──▶ SupplyOrder ─1:N──▶ SupplyOrderItem
PostWinCase ─1:N──▶ PurchaseOrder ─1:N──▶ PurchaseOrderItem
PostWinCase ─1:N──▶ InboundReceipt ─1:N──▶ InboundReceiptItem
PostWinCase ─1:N──▶ ContractDelivery ─1:N──▶ ContractDeliveryItem
PostWinCase ─1:N──▶ AcceptanceRecord
PostWinCase ─1:N──▶ Invoice ─1:N──▶ InvoiceItem
PostWinCase ─1:N──▶ Payment
PostWinCase ─1:N──▶ OperationalCost

SupplyOrderItem ───▶ ExecutionItem (reference)
PurchaseOrderItem ─▶ InboundReceiptItem (reference, optional)
ContractDeliveryItem ─▶ ExecutionItem (reference)
InvoiceItem ───▶ ContractDeliveryItem (reference, optional)
AcceptanceRecord ───▶ ContractDeliveryItem (reference)

ExecutionItem ───▶ AwardedItem (reference)
```

---

## 13. GATES STATUS

| Gate | Description | Status | Notes |
|------|-------------|--------|-------|
| Gate 1 | No ambiguity in entity definitions | ✅ PASS | All entities have clear boundaries and purposes |
| Gate 2 | GIN (Global Identification Number) validated | ⏳ PENDING | Need to verify GIN mapping in schema |
| Gate 3 | Company Profile affects matching | ✅ PASS | Company profile used in opportunity matching |
| Gate 4 | No duplication between entities | ✅ PASS | Clear separation of concerns validated |
| Gate 5 | Post-win domain model validated | ✅ PASS | All 19 questions addressed |
| Gate 6 | Model ready for implementation | ✅ APPROVED | Architecture approved |

---

## 14. MVP SCOPE DECISIONS

### INCLUDED in MVP

| Category | Items |
|----------|-------|
| Core Entities | PostWinCase, Instrument, SupplyOrder, PurchaseOrder, InboundReceipt, ContractDelivery, Invoice, Payment, OperationalCost |
| Item Tracking | SupplyOrderItem, PurchaseOrderItem, InboundReceiptItem, ContractDeliveryItem, InvoiceItem |
| Acceptance | AcceptanceRecord |
| Basic Metrics | contractedValue, deliveredValue, invoicedValue, outstandingReceivable |
| Instrument Types | CONTRACT, PRICE_REGISTRATION, COMMITMENT, SUPPLY_AUTHORIZATION, OTHER |
| Payment | Single payment per invoice |
| Tax | Snapshot at award, actual at invoice |
| Traceability | Basic quantity tracking (purchased, received, delivered) |

### EXPLICITLY EXCLUDED from MVP

| Category | Items | Reason |
|----------|-------|--------|
| Inventory | Lot management, serial numbers, warehouse locations | Not a WMS |
| Payments | Payment allocation across invoices, partial payment splitting | Single payment per invoice |
| Multi-company | Multiple subsidiaries, inter-company transfers | Single company MVP |
| Advanced Tax | Tax return generation, compliance reports | Basic tracking only |
| Forecasting | Revenue forecasting, payment prediction | Not MVP scope |
| Alerts | Overdue notifications, delivery reminders | Future enhancement |
| Lot/Serial | Product lot tracking, serial number history | Not required |

### Future Enhancement Path

| Enhancement | Entity to Add | Trigger |
|-------------|---------------|---------|
| Payment Allocation | PaymentAllocation | When multi-invoice payments needed |
| Lot Tracking | Lot, LotItem | When supplier lot control required |
| Warehouse Locations | Warehouse, Bin, InventoryLocation | When multi-location needed |
| Advance Payments | AdvancePayment, AdvanceAllocation | When advances issued |
| Tax Compliance | TaxReturn, TaxReport | When tax reporting required |

---

## 15. VALIDATION CHECKLIST

- [x] Q1: Model count not artificially constrained
- [x] Q2: PurchaseOrderItem ≠ DeliveryItem confirmed
- [x] Q3: Inbound/Outbound flow clearly defined
- [x] Q4: Contract not aggregate root, PostWinCase is
- [x] Q5: Hierarchy hypothesis validated
- [x] Q6: Instrument with type discrimination approved
- [x] Q7: Empenho ≠ Ordem de Fornecimento confirmed
- [x] Q8: Item lifecycle fully documented
- [x] Q9: Quantity traceability demonstrated
- [x] Q10: Not building WMS confirmed
- [x] Q11: InvoiceItem justified and included
- [x] Q12: Payment allocation deferred
- [x] Q13: Receivable simplified into Invoice
- [x] Q14: Contract type flexibility addressed
- [x] Q15: Source of truth matrix complete
- [x] Q16: All formulas defined
- [x] Q17: Tax handling documented
- [x] Q18: Final model matrix complete
- [x] Q19: ERD represents final model

---

## 16. SIGN-OFF

| Role | Status | Date |
|------|--------|------|
| Architecture Review | APPROVED | 2025-01-14 |
| Domain Expert | APPROVED | 2025-01-14 |
| Implementation Ready | YES | 2025-01-14 |

**Next Step:** Proceed to schema implementation based on this validated model.
