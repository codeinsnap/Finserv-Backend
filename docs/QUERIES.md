# Ledgerly Backend — Complex Aggregation Queries & Performance Notes

This document explains the core PostgreSQL aggregation and transactional queries executed by Ledgerly, along with index usage and `EXPLAIN` performance considerations.

---

## 1. Real-Time Dashboard Time-Series & Net Worth (`GET /api/dashboard`)

Rather than maintaining fragile denormalized summary counters that drift during edits/deletes, `dashboardService.getDashboard(userId)` fetches scoped projections in parallel via `Promise.all` over the 48-month lookback window:

1. **Earnings** (`deletedAt IS NULL AND status <> 'cancelled' AND date >= lookbackStart`) -> uses composite index `(userId, date, deletedAt)`.
2. **Expenses** (`deletedAt IS NULL AND date >= lookbackStart`) -> uses composite index `(userId, date, deletedAt)`.
3. **Investments + Contributions** (`deletedAt IS NULL`) -> uses `(userId, deletedAt)` and `(investmentId, date)`.
   - Monthly investment cashflow avoids double-counting by attributing each `InvestmentContribution` to its contribution month, and attributing only the residual initial principal `max(0, investedAmount - sum(contributions))` to `investment.startDate`.
   - `totalInvestmentsCurrentValue` and `totalInvested` sum non-closed investments (`status <> 'closed'`).
4. **Loans & LoanPayments** -> uses `(userId, deletedAt)` and `(loanId, paymentDate)` where `payment.status IN ('paid', 'partially-paid')`.
5. **Derived Metrics**:
   - Monthly `savings = max(0, monthlyEarnings - monthlyExpenses)`
   - `netWorth = totalInvestmentsCurrentValue - totalOutstandingLoans`

### Equivalent SQL & Index Scan Profile
```sql
EXPLAIN ANALYZE
SELECT date_trunc('month', "date") AS month_bucket, SUM("amount") AS total
FROM "Earning"
WHERE "userId" = $1
  AND "deletedAt" IS NULL
  AND "status" <> 'cancelled'
  AND "date" >= $2
GROUP BY month_bucket
ORDER BY month_bucket ASC;
```
- **Plan**: `Index Scan using Earning_userId_date_deletedAt_idx` (narrow range scan on single tenant + 48-month window).

---

## 2. Month-Wise Expense Grouping & Top Category (`GET /api/expenses`)

Expenses are queried with `(userId, date, deletedAt)` index ordered by `date DESC, createdAt DESC`, filtered in-memory for full-text search across `title`, `merchant`, `category`, `subcategory`, `paymentMode`, `notes`, and `tags`, then grouped into `YYYY-MM` buckets:

```sql
SELECT to_char("date", 'YYYY-MM') AS month_key,
       COUNT(*) AS count,
       SUM("amount") AS total_amount
FROM "Expense"
WHERE "userId" = $1
  AND "deletedAt" IS NULL
GROUP BY month_key
ORDER BY month_key DESC;
```
- Computes `thisMonthTotal`, `lastMonthTotal`, `averageMonthlyExpense`, and `highestCategory` (percentage share of current-month spend in IST).

---

## 3. Loan Outstanding, Overdue Check & Transactional Payment Math

### Payment Settlement & Reversal (`POST / PUT /api/loans/:id/payments`)
Executed inside `prisma.$transaction`:
1. Computes delta between prior settlement state (`wasSettled`) and target state (`willBeSettled`).
2. Reverses prior `principalComponent ?? emiAmount`, `interestComponent`, `emiAmount`, and `remainingTenureMonths` if `wasSettled`, then applies new values if `willBeSettled`.
3. Clamps `currentOutstanding >= 0` and automatically transitions `status = 'closed'` when `currentOutstanding === 0`.

### Overdue Detection (Daily Cron)
```sql
UPDATE "LoanPayment" lp
SET "status" = 'overdue'
FROM "Loan" l
WHERE lp."loanId" = l."id"
  AND l."deletedAt" IS NULL
  AND l."status" = 'active'
  AND lp."status" = 'pending'
  AND lp."paymentDate" < $1; -- today_ist - 3 days grace period
```
- Backed by `LoanPayment_loanId_status_idx` and `Loan_status_emiDueDate_deletedAt_idx`.

---

## 4. Portfolio Returns & XIRR Inputs (`GET /api/investments/:id`)

`GET /api/investments/:id` returns the investment with `contributions` ordered by `date ASC` using index `InvestmentContribution_investmentId_date_idx`. The frontend passes these cashflow pairs `(date, -amount)` plus `(today, +currentValue)` into its XIRR Newton-Raphson solver.

---

## 5. Idempotent Cron Execution Guard

Every automated recurring run attempts `INSERT INTO "RecurringExecutionLog" ("entityType", "sourceId", "scheduledDate", ...)` first inside the transaction. The unique index `RecurringExecutionLog_entityType_sourceId_scheduledDate_key` causes PostgreSQL to reject duplicate runs with `P2002`, guaranteeing zero duplicate cycles even under server restarts or concurrent workers.
