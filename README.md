# OpsFleet

OpsFleet is an open-source, simulation-first real-time fleet dispatch and optimization platform. It is intended to help teams model fleet operations, evaluate dispatch decisions, and incrementally introduce optimization capabilities on top of a reliable API foundation.

## Current phase

Phase 3 — Fleet, Agent and Delivery Request Management is complete. The project now provides database-backed CRUD, pagination, filtering, profile updates, and guarded status transitions for the core fleet-management resources.

## Technology stack

- Next.js App Router
- TypeScript and Node.js
- Zod runtime validation
- Prisma ORM 7.10.1 with `prisma-client` generator
- PostgreSQL through `@prisma/adapter-pg` and `pg`
- Vitest

Not configured yet:

- PostGIS
- Redis
- Kafka
- Background job processing
- Real-time dispatch and optimization workflows

## Prerequisites

- Node.js 20 or newer
- npm
- Docker and Docker Compose

## Installation and environment

Install dependencies and create a local environment file:

```bash
npm install
cp .env.example .env
```

The example uses PostgreSQL on `127.0.0.1:5433` so it does not conflict with another local PostgreSQL service on port 5432. `.env` is ignored by Git and must not contain committed secrets.

## Local PostgreSQL

Start the local database:

```bash
npm run db:up
npm run db:status
```

The Compose service uses a persistent named volume and includes a PostgreSQL health check. Stop it with:

```bash
npm run db:down
```

View database logs with `npm run db:logs`.

## Prisma workflow

Generate the typed client after schema changes:

```bash
npm run prisma:generate
```

Create and apply a development migration:

```bash
npm run prisma:migrate -- --name describe_the_change
```

The initial migration is stored in `prisma/migrations`. Check migration state with:

```bash
npx prisma migrate status
```

Open Prisma Studio with:

```bash
npm run prisma:studio
```

The Prisma Client is generated under `src/generated/prisma` and is ignored because it is derived from `prisma/schema.prisma`.

## Development

Start the application:

```bash
npm run dev
```

## API endpoints

`GET /api/v1/health` is a liveness check. It does not check external services.

`GET /api/v1/health/ready` performs `SELECT 1` through Prisma and reports readiness only when PostgreSQL connectivity succeeds. Database errors return the standardized generic internal error response without connection details.

`POST /api/v1/examples/validate` remains a non-persistent validation architecture demonstration.

Fleet management:

- `POST /api/v1/fleets`
- `GET /api/v1/fleets?page=1&limit=20&search=urban`
- `GET /api/v1/fleets/:id`

Agent management:

- `POST /api/v1/agents`
- `GET /api/v1/agents?page=1&limit=20&fleetId=:fleetId&status=AVAILABLE&search=name`
- `GET /api/v1/agents/:id`
- `PATCH /api/v1/agents/:id` for name and email only
- `PATCH /api/v1/agents/:id/status` for guarded status changes

Delivery request management:

- `POST /api/v1/requests`
- `GET /api/v1/requests?page=1&limit=20&fleetId=:fleetId&status=PENDING`
- `GET /api/v1/requests/:id`
- `PATCH /api/v1/requests/:id/status` for guarded status changes

Collection responses include `page`, `limit`, `total`, and `totalPages` pagination metadata. Fleet details include agent and delivery-request counts; request details include assignment history when present.

Agent status transitions are restricted to `AVAILABLE`, `BUSY`, and `OFFLINE`, with no dispatch behavior implemented. Delivery request transitions are:

```text
PENDING -> ASSIGNING | CANCELLED
ASSIGNING -> PENDING | ASSIGNED | CANCELLED
ASSIGNED -> IN_PROGRESS | CANCELLED
IN_PROGRESS -> COMPLETED
```

Completed and cancelled requests are terminal states.

## Testing

Run lint and unit/endpoint tests:

```bash
npm run lint
npm test
```

Integration tests require an explicitly selected test database. For the included Compose database, create an isolated database and apply migrations before running them:

```bash
docker compose exec -T postgres createdb -U opsfleet opsfleet_test
TEST_DATABASE_URL="postgresql://opsfleet:change-me-locally@localhost:5433/opsfleet_test?schema=public" \
DATABASE_URL="postgresql://opsfleet:change-me-locally@localhost:5433/opsfleet_test?schema=public" npx prisma migrate deploy
TEST_DATABASE_URL="postgresql://opsfleet:change-me-locally@localhost:5433/opsfleet_test?schema=public" npm run test:integration
```

The integration suite covers entity creation and retrieval, pagination and filtering, unique agent email, foreign keys, profile updates, assignment history, missing resources, and status transitions. It skips unless `TEST_DATABASE_URL` is explicitly provided, preventing accidental writes to a normal development database.

## Current limitations

- The schema contains only Fleet, Agent, DeliveryRequest, and Assignment foundations.
- Assignment creation and dispatch behavior are intentionally not implemented.
- No geographic fields or PostGIS integration are implemented.
- No authentication, authorization, observability, background workers, or real-time transport is implemented.
- The readiness endpoint checks PostgreSQL connectivity only; it does not validate application-level data or future infrastructure.
