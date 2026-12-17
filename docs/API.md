# Ledgerly Backend — API Reference

Base URL: `http://localhost:4000`  
Interactive Swagger UI: `GET /api-docs`  
Raw OpenAPI 3.0.3 JSON: `GET /api-docs.json`  
Base Currency: **INR** (all monetary amounts are stored and returned as numbers in INR).

---

## Authentication & Headers

Protected routes require a short-lived JWT access token:

```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```

### Standard Error Response

All non-2xx responses follow a consistent shape (compatible with frontend `requestApi` reading `data.message`):

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Explicit consent is required under RBI guidelines before storing loan account or sanction numbers.",
  "details": {}
}
```

Common status codes: `400` Validation / RBI Consent Error, `401` Unauthorized / Token Expired / Refresh Token Reused, `404` Not Found, `409` Conflict (Duplicate Email), `429` Rate Limit Exceeded, `500` Internal Server Error.

---

## 1. Auth & Profile

### `POST /api/auth/register`
Creates a user account, hashes password with bcrypt, initializes 5 default `DashboardGoal` records, and issues tokens.
- **Body**: `{ "name": "Alex Morgan", "email": "alex@example.com", "password": "Password@123", "location": "Mumbai, India" }`
- **Response `201`**: `{ user, accessToken, refreshToken }`

### `POST /api/auth/login`
- **Body**: `{ "email": "alex@example.com", "password": "Password@123" }`
- **Response `200`**: `{ user, accessToken, refreshToken }`

### `POST /api/auth/refresh`
Validates stored SHA-256 hashed refresh token, rotates token pair, and detects replay reuse (revoking the entire token family if a revoked token is replayed).
- **Body**: `{ "refreshToken": "..." }`
- **Response `200`**: `{ accessToken, refreshToken }`

### `POST /api/auth/logout` *(Auth required)*
- **Body**: `{ "refreshToken"?: "...", "allDevices"?: false }`
- **Response `200`**: `{ "loggedOut": true }`

### `GET /api/profile` *(Auth required)*
- **Response `200`**: `{ id, name, email, role, initials, location, joined, accountCreatedAt, avatarUrl }`

### `PUT /api/profile` *(Auth required)*
- **Body**: `{ "name": "Alex Morgan", "email": "alex@example.com", "location": "Mumbai, India", "avatarUrl"?: null }`
- Recomputes `initials` and checks email uniqueness.

---

## 2. Investments

### `GET /api/investments` *(Auth required)*
- **Query Params**: `type` (`FD|STOCK|MF|PPF|NPS|<custom>`), `status` (`active|matured|closed`), `search` (matches name, notes, type, status, and type-specific identifiers like `symbol`, `schemeName`, `bankName`, `folioNumber`, `pran`, `accountNumber`), `startDateFrom`, `startDateTo`.
- **Response `200`**:
  ```json
  {
    "items": [],
    "summary": {
      "totalInvested": 0,
      "totalCurrentValue": 0,
      "totalReturns": 0,
      "returnPercentage": 0,
      "count": 0
    }
  }
  ```

### `GET /api/investments/:id` *(Auth required)*
Returns single investment with `contributions[]` sorted by `date` ascending (used by frontend XIRR calculation).

### `POST /api/investments` *(Auth required)*
Creates investment (`FD`, `STOCK`, `MF`, `PPF`, `NPS` validated via Zod discriminated schemas, plus custom types). Optionally accepts `initialContribution: { amount, date, note? }`.

### `PUT /api/investments/:id` *(Auth required)*
Partial update including `status` (`active | matured | closed`) and partial `details` merge-validated against the type schema.

### `DELETE /api/investments/:id` *(Auth required)*
Soft-deletes investment and its contributions (`deletedAt`).

### `POST /api/investments/:id/contributions` *(Auth required)*
- **Body**: `{ "amount": 15000, "date": "2026-12-05", "note": "Monthly SIP" }`
- Transactionally inserts `InvestmentContribution`, increments `investedAmount` & `currentValue`, and updates `PPF` (`currentBalance`, `financialYearContribution`), `NPS` (`currentCorpus`, `contributionAmount`), or `MF` (`units` at 4 decimals, `averagePurchaseNav`).

### `POST /api/investments/refresh-prices` *(Auth required, Rate-limited: 5 req/min)*
- **Body**: `{ "force"?: true, "investmentId"?: "<uuid>" }`
- Triggers immediate stock closing price and MF NAV sync for the authenticated user.

### `GET /api/investment-types` & `POST /api/investment-types` *(Auth required)*
- `POST` body: `{ "type": "SOVEREIGN_GOLD_BOND" }` -> `{ predefined, custom, all }`.

---

## 3. Earnings

### `GET /api/earnings` *(Auth required)*
- **Query Params**: `type`, `status` (`received|pending|cancelled`), `recurring` (`ALL|recurring|one-time`), `tag`, `search`, `dateFrom`, `dateTo`.
- **Summary rules**: `cancelled` items are excluded from `totalEarnings`, `thisMonthEarnings`, and `breakdownByType`; `pending` items are included in `totalEarnings` and `pendingAmount`.
- **Response `200`**: `{ items, summary, availableTypes, availableTags }`

### `GET /api/earnings/:id`, `POST /api/earnings`, `PUT /api/earnings/:id`, `DELETE /api/earnings/:id` *(Auth required)*
- `amount` allows negative values (e.g., `INTRADAY_TRADING` stop-loss entries).
- When `isRecurring === false`, `frequency` is automatically forced to `'one-time'`.

### `GET /api/earning-types` & `POST /api/earning-types` *(Auth required)*
- `POST` body: `{ "type": "DIVIDEND_INCOME" }` -> `{ predefined, custom, all }`.

---

## 4. Loans & RBI Consent

### `GET /api/loans` *(Auth required)*
- **Query Params**: `type`, `status` (`active|closed|foreclosed|defaulted`), `lender`, `outstandingMin`, `outstandingMax`, `search`.
- Sorted with `active` loans first, then `currentOutstanding` descending.
- **RBI Privacy**: `search` never searches `loanAccountNumber` or `loanNumber` when `consentGiven === false`.
- **Response `200`**: `{ items, summary: { totalOutstanding, totalMonthlyEmi, activeCount, overdueLoanCount, totalLoans }, availableTypes, availableLenders }`

### `GET /api/loans/:id`, `POST /api/loans`, `PUT /api/loans/:id`, `DELETE /api/loans/:id` *(Auth required)*
- **RBI Consent Rules**:
  - Including `loanAccountNumber` or `loanNumber` with `consentGiven !== true` returns `400 Bad Request` (`RBI_CONSENT_REQUIRED`).
  - Updating `consentGiven: false` purges `loanAccountNumber` & `loanNumber` (`null`) and sets `consentGivenAt = null`.
  - Every consent grant/revocation is recorded in `ConsentLog`.
  - Setting `status: 'closed' | 'foreclosed'` automatically zeroes `currentOutstanding` and `remainingTenureMonths`.

### `POST /api/loans/:id/payments` & `PUT /api/loans/:id/payments/:paymentId` *(Auth required)*
- Transactionally updates `currentOutstanding`, `totalPaidAmount`, `totalInterestPaid`, `remainingTenureMonths`, `outstandingAfterPayment`, and auto-closes the loan if `currentOutstanding` reaches `0`. Updating a payment reverses the prior settlement effect and applies the new state atomically.

### `GET /api/loan-types` & `POST /api/loan-types` *(Auth required)*

---

## 5. Expenses

### `GET /api/expenses` *(Auth required)*
- **Query Params**: `category`, `paymentMode`, `recurring` (`ALL|recurring|one-time`), `dateFrom`, `dateTo`, `search`.
- **Response `200`**:
  - `items`: flat list sorted by `date` desc
  - `months`: `ExpenseMonthGroup[]` (`monthKey`, `label`, `totalAmount`, `count`, `items`) ordered newest month first
  - `summary`: `{ thisMonthTotal, lastMonthTotal, averageMonthlyExpense, highestCategory, totalFilteredAmount, totalCount, monthCount }`
  - `availableCategories`: `string[]`

### `GET /api/expenses/:id`, `POST /api/expenses`, `PUT /api/expenses/:id`, `DELETE /api/expenses/:id` *(Auth required)*

### `GET /api/expense-categories` & `POST /api/expense-categories` *(Auth required)*

---

## 6. Dashboard

### `GET /api/dashboard` *(Auth required)*
Computes real-time data directly from PostgreSQL:
- `records`: monthly buckets (up to 48 months) + last 14 daily buckets (`id` contains `-day-`) across `earning`, `expense`, `investment`, `savings`, `loan`.
- `goals`: user's 5 monthly `DashboardGoal` items (`id` equals `kind`: `earning|investment|savings|expense|loan`).
- `kpis`: `{ thisMonthEarnings, thisMonthExpenses, thisMonthSavings, totalInvestmentsCurrentValue, totalInvested, totalInvestmentReturns, totalOutstandingLoans, totalMonthlyEmi, netWorth }`.

### `PUT /api/dashboard/goals` *(Auth required)*
- **Body**: `{ "goals": [{ "kind": "earning", "targetAmount": 120000 }] }`
- **Response `200`**: `{ goals }`
