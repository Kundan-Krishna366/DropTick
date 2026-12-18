# OpsFleet

OpsFleet is a **last-mile delivery simulator** for quick commerce. Run a fleet on Faridabad’s street network, watch riders collect orders from three warehouses, and test how dispatch decisions affect a 10-minute delivery target.

## How an order moves

```mermaid
flowchart LR
    A[Order placed] --> B[Nearest warehouse packs order]
    B --> C[Assign rider]
    C --> D{Switch riders?}
    D -->|No| E[Collect order]
    D -->|Approved| F[Switch riders]
    F --> E
    E --> G[Deliver to customer]
```

- **Pickup Rescue** compares up to eight backup riders using A* street routes. A dispatcher can switch riders before collection if the estimated saving is at least one minute.
- **Adaptive staffing** compares three forecasting methods per warehouse. Simulate a demand surge of up to 100% and see where spare riders could cover shortages.
- **Delivery watch** uses the seven most similar completed trips to estimate arrival times after ten eligible deliveries. It flags orders likely to miss the target.

## Backend design

```mermaid
flowchart LR
    UI[Next.js dashboard] --> API[TypeScript API]
    API -->|Prisma| DB[(PostgreSQL + PostGIS)]
    W[BullMQ worker] -->|Dispatch and simulation| DB
    W -->|Rider positions| R[(Redis)]
    DB -->|Transactional outbox| K[Kafka]
    K --> G[Socket.IO gateway]
    R --> G
    G -->|Live updates| UI
```

PostGIS finds nearby riders. The dispatch engine ranks them by distance, location freshness and workload. Row locks and unique indexes prevent two dispatchers from reserving the same rider. Idempotency keys make dispatch retries safe.

## Run locally

With Docker and Docker Compose installed, run from the repository root.

```sh
cp -n .env.example .env
docker compose --profile full up -d --build
docker compose exec app npm run seed:operator -- --demo
```

Open [OpsFleet](http://localhost:3000) and sign in with `go@demo.io` and `Ride42` for the local demo.

**Try it** — Start a simulation with 20 riders and 12 orders per minute. Open **AI insights**, select Sector 16 and double demand. Compare the rider shortfall before and after the suggested moves. The scenario leaves live assignments unchanged.

[Technical guide and benchmarks](docs/technical-guide.md) · [MIT license](LICENSE) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Street data license](https://opendatacommons.org/licenses/odbl/1-0/)
