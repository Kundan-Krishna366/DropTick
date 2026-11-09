# OpsFleet

OpsFleet is an open-source, simulation-first real-time fleet dispatch and optimization platform. It is intended to help teams model fleet operations, evaluate dispatch decisions, and incrementally introduce optimization capabilities on top of a reliable API foundation.

## Current phase

Phase 1 — Backend Architecture and API Foundation is complete. The project now provides reusable API response and error handling, Zod validation, a transport-independent service layer, and demonstration endpoint tests.

## Technology stack

Implemented in this phase:

- Next.js App Router
- TypeScript
- Node.js
- Next.js Route Handlers
- Zod runtime validation
- Vitest

Planned for later phases, but not configured yet:

- PostgreSQL
- Redis
- Kafka
- Background job processing
- Real-time dispatch and optimization workflows

## Prerequisites

- Node.js 20 or newer
- npm

## Installation

Install the existing project dependencies:

```bash
npm install
```

## Development

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in a browser.

## Health API

`GET /api/v1/health` is a liveness check for the running application. It does not check external services or claim that databases and queues are healthy.

Example response:

```json
{
  "success": true,
  "data": {
    "service": "opsfleet-api",
    "status": "healthy",
    "timestamp": "2026-11-07T10:00:00.000Z"
  }
}
```

The timestamp is generated dynamically in ISO 8601 format for each request.

## Validation example API

`POST /api/v1/examples/validate` demonstrates the backend architecture without persisting data.

Request:

```json
{
  "name": "Example Agent",
  "email": "agent@example.com"
}
```

Successful requests return HTTP 200 with the validated data. Invalid JSON or input returns a standardized error response with HTTP 400 and structured validation details.

Run the test suite with:

```bash
npm test
```

## Current limitations

- No database, cache, message broker, or background worker is configured.
- No fleet, vehicle, driver, dispatch, or optimization domain logic is implemented.
- The health endpoint is a liveness check only and does not perform dependency checks.
- Authentication, authorization, persistence, observability, and production deployment configuration are not implemented yet.
- The validation endpoint is an architecture demonstration, not an agent registration feature.
