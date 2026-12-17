# Ledgerly Backend — Architecture & Operational Flows

## 1. Layered Architecture

```
HTTP Request
   │
   ▼
[ Security & Observability Middlewares ]
  helmet -> cors -> express.json(1mb) -> sanitizeInput -> pino-http (redaction) -> rateLimiter
   │
   ▼
[ Routes (src/routes/*) ]
  authenticate (JWT Bearer) -> validate (Zod body/query/params)
   │
   ▼
[ Controllers (src/controllers/*) ]
  Extract req.user.id, validated payloads, and request metadata (IP / User-Agent)
   │
   ▼
[ Services (src/services/*) ]
  Business rules, RBI consent checks, summaries, tax/category normalization, audit logs
   │
   ▼
[ Repositories (src/repositories/*) ]
  Multi-tenant Prisma queries (userId scoped, deletedAt: null, DB $transaction)
   │
   ▼
[ PostgreSQL (finserv_db) ]
```

---

## 2. Folder Structure

```
Finserv-backend/
├── prisma/
│   ├── schema.prisma          # PostgreSQL models, enums, composite indexes
│   ├── migrations/            # Prisma Migrate SQL history
│   └── seed.ts                # Idempotent INR demo data (alex.morgan@example.com)
├── src/
│   ├── config/                # env.ts (Zod), logger.ts (Pino), prisma.ts, swagger.ts
│   ├── constants/             # Predefined taxonomies & default dashboard goals
│   ├── errors/                # AppError hierarchy
│   ├── middlewares/           # auth, validate, errorHandler, rateLimiter, sanitize, requestLogger
│   ├── utils/                 # IST date helpers, Decimal math, JWT, password, normalization
│   ├── schemas/               # Zod + OpenAPI schemas
│   ├── repositories/          # Prisma data access & transactions
│   ├── services/              # Domain logic, dashboard, recurring, price sync
│   ├── controllers/           # Thin HTTP adapters
│   ├── routes/                # Express routers mounted at /api
│   ├── jobs/                  # node-cron schedulers (Asia/Kolkata timezone)
│   ├── app.ts                 # Express application factory
│   └── server.ts              # Process entrypoint + graceful shutdown
├── tests/                     # Vitest + Supertest integration & unit tests
└── docs/                      # API.md, DATABASE.md, QUERIES.md, ARCHITECTURE.md
```

---

## 3. Recurring Transactions Idempotency Flow (00:15 IST Daily)

```mermaid
flowchart TD
    A["00:15 IST Daily Cron Trigger"] --> B["Query due Earnings / Expenses / SIPs / Active Loans"]
    B --> C["Start Prisma $transaction"]
    C --> D["INSERT RecurringExecutionLog (entityType, sourceId, scheduledDate)"]
    D -->|Unique violation P2002| E["Skip cleanly (already executed)"]
    D -->|Inserted| F["Create cycle Earning / Expense / Contribution / LoanPayment"]
    F --> G["Update balances & advance nextRunDate"]
    G --> H["Commit transaction"]
    H --> I["Mark pending LoanPayments past 3-day grace as overdue"]
```

- **Why this is crash-safe**: Because `RecurringExecutionLog` has `@@unique([entityType, sourceId, scheduledDate])` inside the **same ACID transaction** as the financial mutation, either both the execution log and the created transaction commit together, or neither does.

---

## 4. Automated Stock & Mutual Fund Price Sync Flow

```mermaid
flowchart LR
    M["09:00 IST Stock Job"] --> Check{"lastPriceSlot == EVENING_1600 AND updated since yesterday 15:30 IST?"}
    Check -->|Yes| Skip["Skip morning fetch (avoid redundant stale update)"]
    Check -->|No| FetchStock["Fetch yesterday close via Yahoo Finance (.NS / .BO)"]
    E["16:00 IST Stock Job"] --> FetchStock
    FetchStock --> UpdateInv["Update details.currentPrice & currentValue + insert InvestmentPriceHistory"]

    MF["23:00 IST MF Job"] --> FetchMF["Fetch latest AMFI NAV via api.mfapi.in"]
    FetchMF --> UpdateMF["Update details.nav & currentValue + insert InvestmentPriceHistory"]
```

- Manual trigger is also available at `POST /api/investments/refresh-prices` (authenticated and rate-limited).

---

## 5. RBI Consent Security Flow (Loans)

1. **Pre-storage validation**: Any `POST /api/loans` or `PUT /api/loans/:id` payload containing `loanAccountNumber` or `loanNumber` while `consentGiven !== true` is rejected with `400 RBI_CONSENT_REQUIRED`.
2. **Revocation purge**: Updating `consentGiven: false` atomically sets `loanAccountNumber = null`, `loanNumber = null`, and `consentGivenAt = null`.
3. **Immutable audit**: Both `GRANTED` and `REVOKED` transitions insert a `ConsentLog` row (`userId`, `loanId`, `action`, `fieldsCovered`, `ipAddress`, `userAgent`).
4. **Search & serialization guard**: `loanAccountNumber` and `loanNumber` are excluded from API responses and search indexing whenever `consentGiven === false`, and redacted from Pino HTTP logs.

---

## 6. Real-Time Dashboard Consistency Design

All dashboard cards, charts (`7d`, `14d`, `1m`, `2m`, `3m`, `6m`, `1y`, `lifetime`), monthly goals, and KPIs (`netWorth`, `thisMonthSavings`, etc.) are computed directly from PostgreSQL source tables (`Earning`, `Expense`, `Investment`, `InvestmentContribution`, `Loan`, `LoanPayment`, `DashboardGoal`) at read time—ensuring immediate consistency after any create, edit, soft-delete, contribution, or EMI payment.
