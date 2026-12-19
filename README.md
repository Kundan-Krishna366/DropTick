<h1 align="center">
  <img src="public/droptick.svg" width="64" alt=""><br>
  DropTick
</h1>

DropTick simulates last-mile deliveries from three neighborhood warehouses in Faridabad, India. Choose a fleet size and an order rate, then watch riders collect packages and deliver them along local streets. The goal is to see when a fleet can meet a **ten-minute target from order placement** and where delays start.

For example, a warehouse can have a growing queue even when riders are free elsewhere in the city. DropTick lets you trace individual orders, inspect the dispatch decision and test how a surge at one warehouse would change staffing needs.

## From order to doorstep

1. **Pack the order.** The simulation creates an order with a warehouse and a nearby customer. The worker marks the package ready for pickup on the next simulation tick.
2. **Find a rider.** PostGIS searches within 1.5 km, expanding to 3 km by default. The dispatcher scores eligible riders by straight-line distance, location freshness and recent workload.
3. **Collect and deliver.** The assigned rider travels to the warehouse first. After pickup, the rider heads to the customer. Both legs use A* routing on a local street network.
4. **Finish or retry.** A completed trip frees the rider. If an attempt fails, the order can return to the queue while the failed attempt stays in its history.

## How the backend works

```mermaid
flowchart LR
    A[Next.js API] --> B[(Postgres + PostGIS)]
    C[BullMQ worker] --> B
    C --> D[(Redis positions)]
    B --> E[Outbox publisher] --> F[Kafka] --> G[Socket.IO gateway]
    D --> G
    G --> H[Live map]
```

PostgreSQL stores orders, riders and assignment history. Row locks and unique indexes prevent two workers from reserving the same rider. An idempotency key lets a client retry a dispatch request safely.

BullMQ schedules simulation ticks and dispatch jobs. Redis holds recent rider positions. The backend saves each delivery change and its event together in PostgreSQL. A separate publisher forwards those events to Kafka, and the Socket.IO gateway updates connected dashboards. The dashboard also polls for fresh data.

## Reading the dashboard

| View | What to look for |
| --- | --- |
| **Live map** | Select a courier to follow the pickup and delivery. Expand **Operational metrics** for rider availability, order stages and performance across the selected fleet. |
| **Deliveries** | Search the 100 most recent orders or filter by stage. Before pickup, **Rescue pickup** compares nearby riders and allows a switch if it could save at least a minute. |
| **AI insights** | Check which trips may miss the target. Try a 25%, 50% or 100% demand surge to preview staffing gaps without moving riders. |

**Delivery rate** counts delivered orders divided by all orders, including open and cancelled orders. Failed attempts are counted separately because one order can need several riders. A dash means there is no measurement yet.

**Delivery watch** starts with distance and speed. After ten eligible completed trips, it uses seven nearest neighbors based on warehouse and trip distances. The staffing planner projects demand from arrivals after 30 seconds and switches to exponential smoothing after five minutes. These estimates use simulated activity and exclude live traffic.

## Run locally

Install Docker with Docker Compose, then run these commands from the project folder.

```sh
cp -n .env.example .env
docker compose --profile full up -d --build
docker compose exec app npm run seed:operator -- --demo
```

Open [DropTick](http://localhost:3000) and sign in with `go@demo.io` and `Ride42`.

On the empty map, select **Start simulation**. Use **Manage runs** for later runs.

If a run stays at tick zero, check `docker compose --profile full ps` and `docker compose --profile full logs --tail=50 worker`. Running `npm run dev` alone starts the web app. The worker advances the simulation and generates orders.

## Try a short demo

Follow a busy rider from pickup to delivery, then try a demand surge in **AI insights**. Open the [verification guide](docs/technical-guide.md#verification) to show how the tests cover competing assignments, failed deliveries and a 10,000-rider map. The large-fleet check covers browser rendering and search. Sustained dispatch throughput needs a separate load test.

[Technical guide](docs/technical-guide.md) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
