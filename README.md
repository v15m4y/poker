# Private Poker Club

A real-time, virtual-chip-only multiplayer **No-Limit Texas Hold’em** cash game platform for private groups of friends.

> **Virtual Chips Only:** No real-money gambling, payments, deposits, withdrawals, or monetary rewards exist anywhere in this application.

## Architecture

Monorepo using npm workspaces with independently deployable frontend and backend:

- **`/shared`** (`@poker/shared`) — Shared TypeScript types, poker constants, and Zod validation schemas.
- **`/backend`** (`@poker/backend`) — Authoritative Node.js + Express + Socket.IO game server, CSPRNG poker engine, virtual chip ledger, session authentication, and Prisma PostgreSQL persistence.
- **`/frontend`** (`@poker/frontend`) — Next.js App Router + TypeScript + Tailwind CSS + Framer Motion + Zustand client.

## Key Security & Fairness Guarantees

- **Authoritative server-side engine:** All shuffling (`node:crypto.randomInt`), dealing, betting validation, side pots, showdowns, odd-chip distribution, and chip accounting execute solely on the backend.
- **Strict private card isolation:** Hole cards are emitted only to the owning player's private Socket.IO room (`room:<CODE>:player:<PLAYER_ID>`). Neither other players nor the **host** ever receive another player's hole cards or deck order.
- **Session-based anti-impersonation:** Joining generates a cryptographically random 32-byte session token (stored hashed with SHA-256). Refreshing or reconnecting restores the player's seat and hole cards without letting anyone hijack a username.
- **Auditable chip accounting:** Every buy-in, rebuy, blind, bet, call, raise, all-in, refund, and pot award is logged with before/after balances and reconciled after every completed hand.
- **Idempotency & rate limiting:** Duplicate `actionId`s, duplicate rebuy IDs, out-of-turn actions, and invalid raises are rejected server-side.

## Local Development

### Prerequisites
- Node.js 20+
- npm 10+
- Optional for local dev (required for production): PostgreSQL 14+

### 1. Install dependencies & build shared package
```bash
npm install
npm run build:shared
```

### 2. Configure environment variables
- Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` (optional in local dev — without `DATABASE_URL`, the backend logs a warning and uses an in-memory dev store; in `NODE_ENV=production`, `DATABASE_URL` is enforced).
- Copy `frontend/.env.example` to `frontend/.env.local` if the backend runs on a custom URL (defaults to `http://localhost:4000`).

### 3. Database setup (PostgreSQL + Prisma)
```bash
npm run db:generate
npm run db:migrate
```

### 4. Run tests
```bash
npm test
```
Runs Vitest unit tests for the hand evaluator, side pots, betting rules, game engine, and full Socket.IO multiplayer integration tests (private card isolation, anti-impersonation, duplicate action rejection, reconnect, simultaneous rooms).

### 5. Start dev servers
In two terminals:
```bash
npm run dev:backend   # http://localhost:4000
npm run dev:frontend  # http://localhost:3000
```

## Production Deployment (GitHub + Vercel + Render)

Because Socket.IO requires **long-lived WebSocket connections** and authoritative room state, deploy the two halves from the same GitHub repository:

- **Frontend (`/frontend`) → Vercel** (Next.js app, configured via [vercel.json](vercel.json))
- **Backend (`/backend`) → Render / Railway / Fly.io** (persistent Node.js + Socket.IO server, configured via [render.yaml](render.yaml))

### Step 1: Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit: Private Poker Club"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Step 2: Deploy Backend on Render (using `render.yaml`)
1. Go to [Render](https://render.com) → **New** → **Blueprint** → connect your GitHub repo.
2. Render automatically reads [render.yaml](render.yaml), builds `@poker/shared` + Prisma client + `@poker/backend`, and health-checks `GET /api/health`.
3. *(Optional / Recommended)* Add a PostgreSQL `DATABASE_URL` (from Neon, Supabase, or Render Postgres) and set `ALLOW_IN_MEMORY_PROD=false`. Run `npm run db:push --workspace=backend` once against your database to create tables.
4. Copy your backend URL (e.g. `https://private-poker-club-backend.onrender.com`).

### Step 3: Deploy Frontend on Vercel (using `vercel.json`)
1. Go to [Vercel](https://vercel.com) → **Add New Project** → import the same GitHub repo.
2. Keep **Root Directory** as the repo root (`.`) — [vercel.json](vercel.json) handles building `@poker/shared` and `@poker/frontend`.
3. Add Environment Variable:
   - `NEXT_PUBLIC_BACKEND_URL` = `https://private-poker-club-backend.onrender.com` *(no trailing slash)*
4. Deploy and copy your Vercel URL (e.g. `https://your-poker-club.vercel.app`).

### Step 4: Connect CORS
- On Render, set `CORS_ORIGIN` = `https://your-poker-club.vercel.app` (comma-separated if you have multiple domains).
- `ALLOW_VERCEL_PREVIEWS=true` in [render.yaml](render.yaml) automatically allows Vercel preview URLs (`*.vercel.app`).

### Horizontal Scaling (Future)
Attach `@socket.io/redis-adapter` and shared Redis state coordination for multi-instance deployments.
