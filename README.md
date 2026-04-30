# HSRGP (High-Scale Report Generation Platform)

High-scale report generation system (PDF/Excel) with async job processing, RabbitMQ, and role-based access.

## Structure

| Folder        | Purpose |
|---------------|--------|
| `database/`   | PostgreSQL schema, Docker Compose for DB, seed script |
| `backend/`    | Node.js + Express + TypeScript API; own Dockerfile + docker-compose |
| `frontend/`   | React + TypeScript (Vite); own Dockerfile + docker-compose |
| `worker/`     | Worker service (to be implemented) |

## Quick start

### 1. Database (schema + seed)

```bash
# Start Postgres (schema applied on first run)
docker-compose -f database/docker-compose.yml up -d

# Seed data (run once DB is up)
cd database/seed && npm install && npm run seed
```

### 2. Backend

```bash
# Run API + Postgres via Docker
cd backend && docker-compose up -d

# Or run locally (expects Postgres on localhost:5432)
cd backend && npm install && npm run dev
```

### 3. Frontend

```bash
# Production build in Docker (served on port 80)
cd frontend && docker-compose up -d

# Or run dev server locally (port 5173)
cd frontend && npm install && npm run dev
```

## Docker Compose files

- **`database/docker-compose.yml`** – PostgreSQL only (schema in init script).
- **`backend/docker-compose.yml`** – Backend API + Postgres (schema mounted from `database/schema.sql`).
- **`frontend/docker-compose.yml`** – Frontend build served by nginx on port 80.

Each part can be run independently; use the same Postgres credentials (`reportuser` / `reportpass` / `reportdb`) when running backend or seed against the same DB.
