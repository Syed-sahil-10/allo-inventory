# Allo Inventory — Take-Home Exercise

A Next.js inventory and reservation system with race-condition-safe stock holds.

## Stack

- **Next.js 15** (App Router) + TypeScript
- **Prisma** + PostgreSQL (Neon / Supabase / local Prisma Postgres)
- **ioredis** — distributed locking via Redis (Upstash in production)
- **Zod** — request validation
- **Tailwind CSS** + lucide-react — UI

---

## Running Locally

### 1. Environment variables

Create a `.env.local` file (or edit `.env`):

```env
# Postgres — Neon, Supabase, or local Prisma Postgres
DATABASE_URL="postgresql://..."

# Redis — Upstash or local Redis (optional but recommended)
REDIS_URL="redis://..."

# Vercel Cron protection (optional)
CRON_SECRET="your-secret"
```

> If `REDIS_URL` is not set, the app falls back to Postgres-level serialization
> (the transaction still prevents double-booking, just without the distributed lock).

### 2. Migrate and seed

```bash
cd allo-inventory
npx prisma migrate dev --name init
npx prisma db seed
```

### 3. Start

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/products` | List products with available stock per warehouse |
| GET | `/api/warehouses` | List warehouses |
| POST | `/api/reservations` | Reserve units — 409 if not enough stock |
| GET | `/api/reservations/:id` | Get reservation (lazy expiry on read) |
| POST | `/api/reservations/:id/confirm` | Confirm — 410 if expired |
| POST | `/api/reservations/:id/release` | Release early |
| GET | `/api/cron/expire` | Batch expiry (called by Vercel Cron) |

---

## How Concurrency is Handled

The reservation endpoint is the critical path. Two requests racing for the last unit must produce exactly one success and one 409.

**Two-layer approach:**

1. **Redis distributed lock** (`SET NX PX 10000`) — keyed on `lock:stock:{productId}:{warehouseId}`. Only one request holds the lock at a time. The second request gets a 503 and should retry. The lock is released in a `finally` block.

2. **Postgres transaction** — inside the lock, a `$transaction` reads `stock.total - stock.reserved`, checks availability, and increments `reserved` atomically. Even without Redis (e.g. if `REDIS_URL` is unset), the Postgres transaction serialization prevents a double-book because the `UPDATE` is row-level locked.

The combination means: Redis prevents concurrent DB reads from racing, and Postgres ensures correctness even if Redis is unavailable.

---

## Reservation Expiry

**In production (Vercel):** A Vercel Cron job hits `GET /api/cron/expire` every minute. It finds all `PENDING` reservations where `expiresAt < now`, decrements `stock.reserved`, and sets status to `RELEASED`. Protected by `CRON_SECRET`.

**Lazy cleanup on read:** `GET /api/reservations/:id` and `POST /api/reservations/:id/confirm` both check expiry on the fly and release the hold if expired. This means even without the cron, stock is freed the moment someone tries to interact with an expired reservation.

**Trade-off:** The cron runs every minute, so there's up to a 1-minute window where expired stock isn't visible to new shoppers. For tighter guarantees, the cron could run more frequently or a background worker (BullMQ, pg_cron) could be used.

---

## Idempotency (Bonus)

Both `POST /api/reservations` and `POST /api/reservations/:id/confirm` support an `Idempotency-Key` header.

On first request: the response is stored in the `IdempotencyRecord` table (key, status code, response body).

On retry with the same key: the stored response is returned immediately with an `Idempotency-Replayed: true` header — no side effects are repeated.

Keys are namespaced (`confirm:{key}` vs bare `{key}`) to avoid collisions between endpoints.

---

## Trade-offs & What I'd Do Differently

- **Lock TTL vs request timeout:** The Redis lock TTL is 10s. If a DB transaction takes longer (unlikely but possible under load), the lock expires and a second request could enter. A proper fix is to extend the lock TTL or use a Redlock-style approach.

- **Idempotency key expiry:** Records are stored forever. In production, add a TTL (e.g. 24h) and a cleanup job.

- **No auth:** Reservations aren't tied to a user session. In a real system, you'd attach a `userId` and only allow the owner to confirm/release.

- **Quantity > 1:** The UI always reserves 1 unit. The API supports arbitrary quantities — a quantity selector would be a small UI addition.

- **Optimistic UI:** The product list doesn't update available counts after a reservation without a page refresh. Adding a polling interval or WebSocket push would improve this.
