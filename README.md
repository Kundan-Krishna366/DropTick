# OpsFleet

OpsFleet is an open-source, simulation-first real-time fleet dispatch and optimization platform. It is intended to help teams model fleet operations, evaluate dispatch decisions, and incrementally introduce optimization capabilities on top of a reliable API foundation.

## Current phase

Phase 0 — Project Foundation is complete. The project currently provides a minimal Next.js application and a liveness endpoint for the API.

## Technology stack

Implemented in this phase:

- Next.js App Router
- TypeScript
- Node.js
- Next.js Route Handlers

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

## Current limitations

- No database, cache, message broker, or background worker is configured.
- No fleet, vehicle, driver, dispatch, or optimization domain logic is implemented.
- The health endpoint is a liveness check only and does not perform dependency checks.
- Authentication, authorization, persistence, observability, and production deployment configuration are not implemented yet.
