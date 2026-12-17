# Ledgerly Backend — Database Design (PostgreSQL + Prisma)

All tables use **UUID** (`@id @default(uuid())`) primary keys, **INR** monetary fields stored as `Decimal(14, 2)` (with `Decimal(18, 4)` for high-precision NAVs/prices), strict multi-tenant isolation via `userId`, and soft-deletes (`deletedAt DateTime?`) on primary user financial entities.

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ RefreshToken : owns
    User ||--o{ Investment : owns
    User ||--o{ Earning : owns
    User ||--o{ Loan : owns
    User ||--o{ Expense : owns
    User ||--o{ CustomTaxonomy : defines
    User ||--o{ DashboardGoal : configures
    User ||--o{ ConsentLog : records
    User ||--o{ AuditLog : triggers
    User ||--o{ RecurringExecutionLog : executes

    Investment ||--o{ InvestmentContribution : has
    Investment ||--o{ InvestmentPriceHistory : tracks
    Earning ||--o{ EarningHistoryEntry : logs
    Loan ||--o{ LoanPayment : schedules
    Loan ||--o{ ConsentLog : audits
```

---

## Table Specifications & Index Rationale

### 1. `User` & `RefreshToken`
- **`User`**: Stores authentication credentials (`email` unique, `passwordHash` bcrypt), profile fields (`name`, `role`, `initials`, `location`, `joined`, `accountCreatedAt`, `avatarUrl`).
  - Index: `@@index([email])` for fast login lookup.
- **`RefreshToken`**: Stores SHA-256 `tokenHash` (never raw JWT), `familyId` for token-family rotation & replay detection, `expiresAt`, `revokedAt`, `replacedByTokenId`, `ipAddress`, `userAgent`.
  - Indexes: `@@index([userId, revokedAt])`, `@@index([familyId])`, `@@index([expiresAt])`.

### 2. `Investment`, `InvestmentContribution`, `InvestmentPriceHistory`
- **`Investment`**: Tracks `FD`, `STOCK`, `MF`, `PPF`, `NPS`, and custom types. Stores `investedAmount`, `currentValue`, `startDate`, `status`, `isRecurring`, `recurringAmount`, `recurringDay`, `nextRunDate`, `lastProcessedDate`, `details` (`Json`), `lastPriceUpdateAt`, `lastPriceSlot`, and `deletedAt`.
  - Composite Indexes:
    - `[userId, deletedAt]` — base multi-tenant active-row listing.
    - `[userId, type, deletedAt]` & `[userId, status, deletedAt]` — filtered portfolio views.
    - `[userId, startDate]` — date-range filtering and dashboard attribution.
    - `[isRecurring, status, nextRunDate, deletedAt]` — daily recurring SIP cron scan.
- **`InvestmentContribution`**: Stores SIP/top-up cashflows (`date`, `amount`, `note`) for XIRR calculation and dashboard inflow attribution.
  - Indexes: `[investmentId, date]`, `[userId, date]`.
- **`InvestmentPriceHistory`**: Immutable audit trail of fetched stock closing prices (`YAHOO_FINANCE`) and MF NAVs (`MFAPI`), recording `slot`, `price`, `previousPrice`, `priceDate`, `fetchedAt`.
  - Indexes: `[investmentId, fetchedAt]`, `[symbolOrCode, priceDate]`, `[userId, fetchedAt]`.

### 3. `Earning` & `EarningHistoryEntry`
- **`Earning`**: Stores `amount` (`Decimal(14,2)`, allows negative values for intraday losses), `date`, `type`, `isRecurring`, `frequency`, `nextRunDate`, `tags` (`String[]`), `status` (`received|pending|cancelled`), `details` (`Json?`), `deletedAt`.
  - Composite Indexes: `[userId, deletedAt]`, `[userId, date, deletedAt]`, `[userId, status, deletedAt]`, `[userId, type, deletedAt]`, `[isRecurring, status, nextRunDate, deletedAt]`.
- **`EarningHistoryEntry`**: Stores cycle payout history (`date`, `amount`, `note`) linked to an `Earning`.

### 4. `Loan`, `LoanPayment`, `ConsentLog`
- **`Loan`**: One main entry per loan (`principalAmount`, `currentOutstanding`, `interestRate`, `emiAmount`, `emiDueDate`, `tenureMonths`, `remainingTenureMonths`, `status`, `totalPaidAmount`, `totalInterestPaid`, `consentGiven`, `consentGivenAt`, `loanAccountNumber?`, `loanNumber?`, `autoDebit`, `deletedAt`).
  - Composite Indexes: `[userId, deletedAt]`, `[userId, status, deletedAt]`, `[userId, type, deletedAt]`, `[userId, lender]`, `[status, emiDueDate, deletedAt]` (monthly EMI cron).
- **`LoanPayment`**: Stores monthly EMIs (`paymentDate`, `emiAmount`, `principalComponent`, `interestComponent`, `status`, `paymentMode`, `lateFee`, `outstandingAfterPayment`).
  - Indexes: `[loanId, paymentDate]`, `[loanId, status]`.
- **`ConsentLog`**: Immutable RBI compliance trail recording every `GRANTED` and `REVOKED` action with `fieldsCovered`, `ipAddress`, `userAgent`, `createdAt`.
  - Indexes: `[userId, createdAt]`, `[loanId, createdAt]`.

### 5. `Expense`
- **`Expense`**: Stores `title`, `amount`, `date`, `category`, `subcategory`, `paymentMode`, `isRecurring`, `frequency`, `nextRunDate`, `merchant`, `tags`, `status` (`paid|pending`), `deletedAt`.
  - Composite Indexes: `[userId, deletedAt]`, `[userId, date, deletedAt]`, `[userId, category, deletedAt]`, `[userId, status, deletedAt]`, `[isRecurring, nextRunDate, deletedAt]`.

### 6. `CustomTaxonomy`
- Stores user-defined `EARNING_TYPE`, `LOAN_TYPE`, `EXPENSE_CATEGORY`, `INVESTMENT_TYPE` values normalized to `UPPER_SNAKE_CASE`.
- Constraint: `@@unique([userId, kind, name])`.

### 7. `DashboardGoal`
- Stores per-user monthly targets (`earning`, `expense` with `isLimit: true`, `investment`, `savings`, `loan`).
- Constraint: `@@unique([userId, kind])`.

### 8. `RecurringExecutionLog`
- Guarantees **exactly-once** execution of recurring jobs per `(entityType, sourceId, scheduledDate)`.
- Unique Constraint: `@@unique([entityType, sourceId, scheduledDate])`.

### 9. `AuditLog`
- Records critical mutations (`REGISTER`, `LOGIN`, `REFRESH_TOKEN_REUSE_DETECTED`, `CREATED`, `UPDATED`, `DELETED`, `LOAN_CLOSED`, `CONTRIBUTION_ADDED`, `PAYMENT_ADDED`, `STOCK_SYNC_*`, `MF_SYNC_*`).
- Indexes: `[userId, createdAt]`, `[entityType, entityId]`.
