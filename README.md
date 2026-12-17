# Ledgerly Backend (`Finserv-backend`)

Production-ready multi-user personal finance backend for **Ledgerly**.  
All monetary values are stored in base currency **INR** (`Decimal(14, 2)` / `Decimal(18, 4)`).

## Tech Stack
- **Runtime**: Node.js LTS + TypeScript
- **Framework**: Express.js 5
- **Database & ORM**: PostgreSQL + Prisma (Prisma Migrate)
- **Validation & OpenAPI**: Zod + `@asteasolutions/zod-to-openapi` + `swagger-ui-express`
- **Auth**: JWT access tokens + rotating/revocable refresh tokens (SHA-256 stored + reuse detection) + bcrypt password hashing
- **Scheduler**: `node-cron` (`Asia/Kolkata` timezone)
- **Logging & Security**: `pino` / `pino-http` (sensitive field redaction), `helmet`, `cors`, `express-rate-limit`, input sanitization

---

## Quick Start

> For full-stack instructions running both PostgreSQL, `Finserv-backend`, and `Finance-Tracker-Application` together, see the root [README.md](../README.md).

### 1. Environment Configuration
Copy `.env.example` to `.env` and update secrets/connection string as needed:

```bash
cp .env.example .env
```

Note: The backend defaults to `PORT=4000` (avoiding macOS AirPlay Receiver on port `5000`) and allows `CORS_ORIGIN="http://localhost:5173"`.

Default database URL expects PostgreSQL database `finserv_db`:
```env
DATABASE_URL="postgresql://yogeshsharma@localhost:5432/finserv_db?schema=public"
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Run Prisma Migrations & Seed Demo Data
```bash
npx prisma migrate dev
npm run prisma:seed
```

Seeded demo login (matches Ledgerly frontend):
- **Email**: `alex.morgan@example.com`
- **Password**: `Password@123`

### 4. Start the Server
```bash
# Development (with watch & cron workers enabled via ENABLE_CRON_JOBS=true)
npm run dev

# Production build & run
npm run build
npm start
```

### 5. API Documentation & Health Check
- **Swagger UI**: http://localhost:4000/api-docs
- **OpenAPI JSON**: http://localhost:4000/api-docs.json
- **Health Check**: http://localhost:4000/health

---

## Testing & Verification

Run the automated Vitest + Supertest integration & unit test suite:

```bash
npm test
npm run typecheck
```

---

## Project Documentation
- [API Documentation](docs/API.md)
- [Database Schema & ER Diagram](docs/DATABASE.md)
- [Complex Queries & Performance](docs/QUERIES.md)
- [Architecture & Background Job Flows](docs/ARCHITECTURE.md)
