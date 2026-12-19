# DropTick technical guide

DropTick is a local fleet dispatch simulator. Operators launch a fleet from the map and follow assignments. The API also supports direct fleet creation, rider registration and order submission. PostgreSQL owns delivery state. Redis holds recent positions, and separate processes handle scheduled jobs and event delivery.

## Local setup

Use Node 24, npm, Docker and Docker Compose. From the repository root run:

```sh
cp .env.example .env
docker compose --profile full up -d --build
docker compose exec app npm run seed:operator -- --demo
```

Open http://localhost:3000 and select **Sign in**. The local demo uses **go@demo.io** and **Ride42** for all dashboard views. For host development, create the same account with `npm run seed:operator -- --demo` after applying migrations. The containers publish local ports 3000 (app), 3001 (gateway), 5433 (PostGIS), 6380 (Redis) and 9092 (Kafka). Set matching local database credentials in the environment file before initializing a new volume. Existing volumes retain their original password.

For host development use `docker compose up -d postgres redis`, `npm ci`, `npm run prisma:generate`, `npx prisma migrate deploy`, then `npm run dev`. For event streaming start `docker compose --profile full up -d kafka` and run `npm run worker`, `npm run events` and `npm run gateway` in separate terminals. Stop Compose with `docker compose --profile full down`. Named volumes persist.

## Neighborhood order workflow

Use **Start simulation** on the empty map, then **Manage runs** to pause, resume, stop or create another run. API clients can submit customer coordinates to `POST /api/v1/requests`. DropTick selects the nearest of its three demo stores within a 2 km service area. In Deliveries, mark the order packed to release it for automatic dispatch. A rider confirms pickup, travels to the stored customer location and completes delivery. Orders can be cancelled during packing. In a simulation the worker advances packing at the next tick and performs rider handoff and delivery. Existing pickup-only API clients retain their original workflow.

Dispatch scoring and simulated travel run locally.

## Pickup rescue

In **Deliveries**, choose **Rescue pickup** on a store order with an assigned rider. The comparison uses the last PostgreSQL location snapshots. PostGIS shortlists up to eight available riders in the same fleet within the dispatch radius. A* compares directed street routes to the warehouse. Travel estimates use the simulation speed or 20 km/h for manual fleets and exclude live traffic.

A dispatcher can confirm a switch when the fastest mapped backup saves at least 60 seconds. The server rechecks the assignment, pickup status, rider availability and routes inside one transaction. It cancels the original assignment, releases that rider and reserves the backup. The order remains assigned and the previous attempt stays in its history. Stale changes return HTTP 409. The dashboard includes the active assignment ID when confirming pickup.

To demonstrate this through the fleet and agent APIs, register a rider at 28.405, 77.322019, place an order at 28.396, 77.321 and mark it packed. Once assigned, register another rider near the Sector 15 warehouse at 28.3972251, 77.322019. Open **Rescue pickup** before confirming collection.

## AI insights

Select one fleet and open **AI insights**. The dashboard refreshes every 5 seconds using `GET /api/v1/insights?fleetId=...`. All calculations run locally and leave dispatch decisions unchanged.

- **Delivery watch** shows assigned orders immediately. Initial estimates use straight-line distances and configured speed (20 km/h for manual fleets). After 10 eligible completed store trips it compares warehouse identity and straight-line pickup and drop distances to find seven nearest neighbors. Remaining time averages only trips that lasted longer than the current assignment has already run. Alerts use a 10-minute demo target measured from order placement.
- **Warehouse demand** shows queues immediately and projects the observed rate after 30 seconds. After five minutes it uses exponential smoothing (35% weight on the newest minute). After 30 minutes it compares smoothing, a 15-minute moving average and the last five minutes of arrivals for each warehouse. Each historical check uses the previous 15 minutes to predict the following five. The lowest mean absolute error across the latest 3–9 non-overlapping forecast windows wins. The reported error is for model selection, so it can be optimistic. Idle and paused minutes count as zero arrivals.
- **Rider staffing planner** estimates how many local riders could cover the queue and five-minute forecast. Pick a warehouse and try a 25%, 50% or 100% surge. The scenario changes projected arrivals only. Select Normal demand to reset it.
- Each available rider is counted at the nearest warehouse within 2 km using the fleet’s PostgreSQL location snapshot. Each order consumes one rider. The planner reserves local capacity and allocates spare riders to shortfalls in ascending A* road travel time, up to five minutes. It uses configured speed (20 km/h by default for manual fleets), without travel to the source warehouse, traffic, or returning riders. This is an advisory estimate. No assignments or rider locations change.
- **Model evaluation** in the insights API compares mean absolute error at assignment against a fleet-average estimate for up to 50 recent trips. Each prediction uses only trips completed before that assignment began.

The report considers up to 500 recent completed and the oldest 500 active store assignments with distance and destination data. Times use the wall clock, so pauses or manual completions can distort estimates. These are simulation estimates without live traffic data.

## Operational APIs

All paths below start with `/api/v1`. The liveness, database readiness and login routes are public. Login sets an eight-hour HTTP-only same-site session cookie. Session tokens are hashed at rest and passwords use salted scrypt. FleetAccess records associate managers and observers with specific fleets. Observers can read, managers can also write within their granted scope, and administrators can create fleets and run simulations.

| Resource | Operations |
|---|---|
| auth/logout | POST revokes the current session and expires its cookie. Repeating the request is safe. |
| auth/login, auth/me | POST credentials to log in. GET the current role and accessible fleets from auth/me. |
| fleets, agents, requests | POST create, GET list or GET by ID |
| agents/:id | PATCH profile or coordinate pair |
| agents/:id/status, requests/:id/status | PATCH status |
| dispatch | POST requestId with Idempotency-Key |
| dispatch/:requestId | GET assignment history |
| assignments/:id | PATCH status COMPLETED, FAILED or CANCELLED |
| locations, locations/batch | POST agentId, longitude, latitude and ISO timestamp, or an updates array |
| simulations | POST name and configuration, GET runs, PATCH id and action |
| assignments/{id}/rescue | GET comparison, POST with `backupId` to switch before pickup |
| overview, metrics | GET a consistent database snapshot with Redis positions or Prometheus metrics. Active trips are fetched separately from the 100 newest orders, up to 10,000 trips. |
| health, health/ready | GET process liveness or PostgreSQL connectivity |

## Architecture

```mermaid
flowchart LR
  Browser --> Next
  Next --> PostgreSQL
  Next --> Redis
  Redis --> Worker
  Worker --> PostgreSQL
  PostgreSQL --> OutboxPublisher --> Kafka --> Gateway --> Browser
```

1. **API** Next route handlers parse input with Zod. Services use a lazy Prisma client. Versioned migrations live in `prisma/migrations`.
2. **Assignment integrity** A fleet owns agents and delivery requests. Assignments reference both. A row lock serializes dispatch per request, a unique key identifies retries, and two partial unique indexes enforce one active assignment per agent and request.
3. **Dispatch scoring** Generated geography columns derive longitude/latitude points for existing and new rows. GiST indexes support radius searches with ST_DWithin. ST_Distance ranks candidates in kilometres. Neighborhood dispatch starts at 1.5 km and expands to 3 km by default. Weighted ranking balances pickup distance, location freshness and recent assignments. New simulations use three Faridabad store locations and nearby customer stops snapped to the street network. Set DISPATCH_MAX_RADIUS_KM above the initial radius to double the search distance on empty results up to that ceiling. Agent ID breaks ties. Weighted mode (DISPATCH_STRATEGY=weighted) adds configurable penalties for location age in minutes and assignments in the previous hour. Dispatch scores use straight-line distances. Simulated travel uses street distance.
4. **Live positions** A Lua operation atomically records coordinates, heartbeat and timestamp in a fleet-specific Redis namespace. Older packets are rejected. The worker removes stale GEO entries and periodically snapshots coordinates into PostgreSQL.
5. **Background jobs** BullMQ queue `operations` schedules sweeps, simulation ticks and dispatch jobs. Dispatch retries use exponential backoff and stop after five attempts. A failed assignment returns the request to PENDING and marks the agent offline. Completion releases the agent.
6. **Event delivery** Database triggers insert event rows within the originating transaction. The publisher sends them to Kafka keyed by entity, then marks the rows published. A crash between these steps can redeliver an event. Topics are `opsfleet.agent.v1`, `opsfleet.request.v1`, `opsfleet.assignment.v1`, `opsfleet.dispatch.v1` and `opsfleet.simulation.v1`. The gateway validates events and authenticated room subscriptions. The dashboard refreshes its REST snapshot on an operation event or polling interval.
7. **Simulation** Simulations own dedicated fleets. A seed drives movement, failures and skipped heartbeats. Configure agents, intervalMs, speedKmh, requestsPerMinute, completionSeconds, failureProbability and disconnectProbability. Reset deletes the selected simulation fleet and its dependent database records.
8. **Dashboard** The Next dashboard uses Leaflet and OpenStreetMap tiles and Lucide. Operational metrics use a single database snapshot for the selected fleet. The delivered percentage includes all orders in the denominator, including open and cancelled orders. Failed rider attempts are counted separately. The map snapshot contains up to 10,000 agents and the latest 100 requests. See `e2e/` for browser verification, `processes/` for the three daemons and `scripts/` for local tools.

### Business records

```mermaid
erDiagram
  Fleet ||--o{ Agent : owns
  Fleet ||--o{ DeliveryRequest : receives
  DeliveryRequest ||--o{ Assignment : tracks
  Agent ||--o{ Assignment : fulfills
  DeliveryRequest ||--o{ DispatchIdempotency : records
  Operator ||--o{ FleetAccess : holds
  Fleet ||--o{ FleetAccess : grants
  Operator ||--o{ OperatorSession : opens
```

### Dispatch transaction

```mermaid
flowchart LR
  APIorWorker --> LockRequest --> FindCandidate{Eligible agent?}
  FindCandidate -->|Yes| LockAgent --> CreateAssignment --> Commit
  FindCandidate -->|No| StoreConflict --> Commit
```

### Location updates

```mermaid
flowchart LR
  APIorSimulator --> Lua{Newer timestamp?}
  Lua -->|Yes| RedisGEO --> PubSub --> Gateway --> FleetRoom
  Lua -->|No| Ignore
  RedisGEO --> Sweep --> PostgresSnapshot
  PostgresSnapshot -->|Fresh snapshot after cache loss| RedisGEO
```

### Assignment outcomes

```mermaid
stateDiagram-v2
  [*] --> ACTIVE
  ACTIVE --> COMPLETED
  ACTIVE --> CANCELLED
  ACTIVE --> FAILED
```

Each retry creates a separate assignment, preserving earlier outcomes.

### Event publication

```mermaid
sequenceDiagram
  participant DB as PostgreSQL
  participant P as Publisher
  participant K as Kafka
  participant G as Gateway
  DB->>DB: Commit record and outbox row together
  P->>DB: Read unpublished rows
  P->>K: Publish event keyed by entity ID
  K-->>P: Acknowledge
  P->>DB: Mark published
  K->>G: Deliver to consumer group
  G->>G: Broadcast to authorized fleet room
```

### Failure and reassignment

```mermaid
flowchart LR
  ExpiredHeartbeat --> FailAssignment
  OperatorOrSimulator --> FailAssignment
  FailAssignment --> OfflineAgent
  FailAssignment --> PendingRequest --> Sweep --> DispatchJob --> Replacement
```

### Simulation

```mermaid
flowchart LR
  Administrator --> CreateRun --> DedicatedFleet
  Scheduler --> ClaimDueRun --> AdvanceTick
  AdvanceTick --> RedisLocations
  AdvanceTick --> CreateRequests
  AdvanceTick --> AssignmentOutcomes
```

## Verification

Use an isolated database named opsfleet_test. Create it once with `docker compose exec postgres createdb -U opsfleet opsfleet_test`. Set TEST_DATABASE_URL with that database's credentials and TEST_REDIS_URL=redis://localhost:6380/15.

```sh
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm run lint
npx tsc --noEmit
npm test
npm run test:integration
npm run test:live
npm run build -- --webpack
npx playwright install chromium
npx playwright test
npm run bench:spatial
npm run bench:locations
```

The live test requires a dedicated local Kafka broker and the test database and Redis URLs above. It launches worker, publisher and gateway processes, uses port 3091, and exercises socket subscription, snapshot restoration, location delivery, automatic dispatch, failure, reassignment and completion.

On Linux with a Ryzen 7 6800HS, 30 timed searches over deterministic positions within a one-degree square and a 5 km radius gave the following milliseconds. Timings include the client round trip and application processing. The benchmark uses temporary tables and rolls back.

| Agents | Haversine p50 / p95 / p99 | PostGIS p50 / p95 / p99 |
|---:|---:|---:|
| 100 | 0.31 / 0.58 / 0.59 | 0.29 / 0.48 / 0.58 |
| 1,000 | 1.08 / 2.12 / 2.68 | 0.39 / 0.47 / 0.52 |
| 5,000 | 4.25 / 5.45 / 8.30 | 0.89 / 1.28 / 1.30 |
| 10,000 | 7.96 / 9.78 / 15.79 | 1.28 / 1.62 / 1.79 |

On the same CPU with Node 24.18.0, four concurrent 100-update ingestion batches achieved the following service-layer throughput. Timing includes the PostgreSQL agent lookup, Lua writes and Redis publication. HTTP transport, authentication and websocket delivery are outside this benchmark. All updates were accepted. Redis GEO latency uses 100 timed 5 km searches per fleet.

| Agents | Location updates/s | GEO p50 / p95 / p99 (ms) |
|---:|---:|---:|
| 100 | 7,401 | 0.105 / 0.137 / 0.152 |
| 1,000 | 24,206 | 0.108 / 0.139 / 0.162 |
| 5,000 | 39,308 | 0.107 / 0.125 / 0.146 |
| 10,000 | 42,525 | 0.154 / 0.255 / 0.418 |

If the map has no tiles, check network access to the configured tile provider. If readiness fails, inspect `docker compose ps`, database credentials and migration status. If jobs stall, inspect worker logs and Redis availability.

## Delivery status

Browser tests cover sign-in, simulation controls, map alignment, dispatch, pickup rescue, role restrictions and sign-out. Manual fleet and rider setup use the API. The broader acceptance suite, full-system throughput benchmarks, comprehensive fleet-scoped UI, expiry recovery, event replay deduplication, large-scale simulation recovery and production security review remain outstanding.

### Street routing

The Faridabad simulator uses A* over a local directed graph for both pickup and drop-off. Riders start on neighborhood streets within 1.45 km of their assigned store. Available riders wait or follow short directed street paths. Each rider has an individual pace, with varying traffic delays and stops. The configured speed is the upper bound. A new run generates a random seed unless one is supplied. The map groups nearby riders at each zoom level. Above 150 riders, select a courier to display their route. Search covers the full snapshot and the list loads in batches of 50. Addresses use nearby road access points. Turn restrictions, live closures and traffic are outside this simulation.

The street database in `src/modules/simulation/faridabad.json` is derived from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), retrieved via Overpass on 18 December 2026, and distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It includes connected road geometry and one-way links in the local delivery area.
