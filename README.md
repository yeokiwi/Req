# Req — Requirement Management

A self-hosted requirement management tool inspired by Requirement Yogi, built as a
standalone web application. Projects contain requirements with auto-generated keys
(`REQ-001`), typed traceability links with a coverage matrix, full version history
with named baselines and diffs, and Excel/CSV import/export. Multi-user with
per-project role-based access control.

## Features

- **Requirements** — auto-numbered keys per project (`DEMO-042`), rich-text
  descriptions, custom attributes (text/number/select/multi-select/date/boolean),
  enforced status workflow `DRAFT → APPROVED → IMPLEMENTED → VERIFIED` (+ `OBSOLETE`)
- **Traceability** — typed links (*depends on / implements / verifies / relates to*),
  matrix view with gap highlighting and coverage percentage
- **Versioning & baselines** — every edit snapshots a new immutable version with
  change notes; baselines pin the exact version of every requirement; compare
  baseline ↔ baseline or baseline ↔ current with field-level diffs
- **Import/export** — Excel/CSV import with a column-mapping wizard, per-row
  validation, and create-or-update by key; export live requirements or a frozen
  baseline to xlsx/csv; downloadable import template
- **Multi-user** — JWT auth, global admins, per-project roles
  (viewer / editor / admin), audit log

## Stack

pnpm monorepo — `apps/server` (Fastify 5, Prisma, PostgreSQL, zod),
`apps/web` (React 18, Vite, Mantine 8, TanStack Query), `packages/shared`
(zod schemas + constants shared by both).

## Development

Prerequisites: Node 22+, pnpm 10+, Docker (or a local PostgreSQL 16+).

```bash
cp .env.example .env          # adjust if needed
docker compose up -d          # postgres on :5432 (dev) and :5433 (tests)
pnpm install
pnpm --filter @req/server db:migrate   # apply migrations
pnpm db:seed                  # admin@example.com / admin1234 + demo project
pnpm dev                      # API on :3000, web on :5173 (proxies /api)
```

Open http://localhost:5173 and sign in with `admin@example.com` / `admin1234`,
or register a new account (the first registered user becomes a global admin).

### Tests

```bash
pnpm test                     # shared unit tests + 31 API integration tests
```

Integration tests run against the `req_test` database (`TEST_DATABASE_URL`),
applying migrations automatically. They cover auth/RBAC, key-generation
concurrency, versioning, traceability, baselines, and import/export round trips.

## Production deployment

```bash
cat > .env <<'ENV'
POSTGRES_PASSWORD=<strong password>
JWT_SECRET=<long random string>
ALLOW_REGISTRATION=true
HTTP_PORT=80
ENV
docker compose -f docker-compose.prod.yml up -d --build
```

This starts PostgreSQL, the API (which applies migrations on boot), and an
nginx container serving the SPA and proxying `/api` — all on one port.

## API

REST under `/api/v1` with JWT bearer auth. Main resources:

| Resource | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me` |
| Projects | CRUD + `GET/PUT/DELETE /projects/:id/members/:userId` |
| Attributes | CRUD under `/projects/:id/attributes` |
| Requirements | CRUD, list filters (`status`, `search`, paging, sorting), `/versions`, `/diff?from&to`, `/links` |
| Links | `POST/DELETE /projects/:id/links`, `GET /projects/:id/traceability-matrix` |
| Baselines | CRUD + `GET /baselines/:a/compare/:b\|current` (+ per-requirement diff) |
| Import/export | `POST /import/preview`, `POST /import/commit`, `GET /export?format=xlsx\|csv[&baselineId=…][&template=1]` |

## Project layout

```
apps/server/   Fastify API; prisma/schema.prisma is the data model
apps/web/      React SPA
packages/shared/  zod schemas, statuses, link types, role helpers
```

Roadmap ideas: Word/PDF export, comments & mentions, link graph visualization,
SSO, webhooks, CI pipeline.
