# OpsFleet

OpsFleet is an open-source, simulation-first real-time fleet dispatch and optimization platform. It is intended to help teams model fleet operations, evaluate dispatch decisions, and incrementally introduce optimization capabilities on top of a reliable API foundation.

## Current phase

Phase 2 — PostgreSQL and Prisma ORM is complete. The project now has a local PostgreSQL service, a Prisma 7 schema and migration, a lazy Prisma Client singleton using the PostgreSQL driver adapter, and a database readiness endpoint.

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

The integration suite covers entity creation and retrieval, unique agent email, foreign keys, and assignment history. It skips unless `TEST_DATABASE_URL` is explicitly provided, preventing accidental writes to a normal development database.

## Current limitations

- The schema contains only Fleet, Agent, DeliveryRequest, and Assignment foundations.
- No geographic fields or PostGIS integration are implemented.
- No authentication, authorization, observability, background workers, or real-time transport is implemented.
- The readiness endpoint checks PostgreSQL connectivity only; it does not validate application-level data or future infrastructure.
