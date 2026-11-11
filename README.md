# OpsFleet

OpsFleet is an open-source, simulation-first real-time fleet dispatch and optimization platform. It is intended to help teams model fleet operations, evaluate dispatch decisions, and incrementally introduce optimization capabilities on top of a reliable API foundation.

## Current phase

Phase 4 — Intelligent Dispatch Engine is complete. The project now provides deterministic, database-backed candidate ranking, transactional assignment, active-assignment constraints, and persistent dispatch idempotency.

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

Dispatch:

- `POST /api/v1/dispatch`
- `GET /api/v1/dispatch/:requestId`

Dispatch requests require an `Idempotency-Key` header and a body containing only a delivery `requestId`. The server selects the nearest eligible agent in the same fleet using Haversine straight-line distance. Candidates must be `AVAILABLE`, have both current coordinates, and have no `ACTIVE` assignment. Agents are ranked by ascending distance with agent ID as the deterministic tie-breaker.

Successful dispatch returns HTTP 201 with the request ID, assignment ID, selected agent ID, distance in kilometres, active assignment status, and `DISPATCHED` result. Reusing a completed key returns the original result; using a key for another request returns HTTP 409. If no eligible agent exists, the request remains `PENDING` and the operation returns `NO_ELIGIBLE_AGENT` with HTTP 409.

Dispatch locks the request and selected agent inside one PostgreSQL transaction, rechecks availability and active assignments, creates the assignment, marks the agent `BUSY`, marks the request `ASSIGNED`, and persists the idempotency outcome. Partial unique indexes prevent more than one `ACTIVE` assignment per agent or delivery request while preserving historical assignments.

The Haversine calculation uses Earth’s mean radius of approximately 6371 km. It measures straight-line distance, not road distance, route duration, traffic, or live GPS state. Coordinates are nullable for legacy records and are required for dispatch ranking.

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

The integration suite covers entity creation and retrieval, pagination and filtering, unique agent email, foreign keys, profile updates, assignment history, missing resources, status transitions, candidate selection, no-agent behavior, idempotency, and concurrent dispatch. It skips unless `TEST_DATABASE_URL` is explicitly provided, preventing accidental writes to a normal development database.

## Current limitations

- The schema contains only Fleet, Agent, DeliveryRequest, and Assignment foundations.
- Dispatch uses straight-line distance and does not provide road routing or travel-time estimation.
- Idempotency records are retained indefinitely in this phase; retention policies are not implemented.
- PostGIS, Redis GEO, GPS ingestion, Kafka, BullMQ, automatic reassignment, and frontend workflows are not implemented.
- No PostGIS integration is implemented.
- No authentication, authorization, observability, background workers, or real-time transport is implemented.
- The readiness endpoint checks PostgreSQL connectivity only; it does not validate application-level data or future infrastructure.
