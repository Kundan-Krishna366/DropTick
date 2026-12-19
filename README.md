<h1 align="center">
  <img src="public/droptick.svg" width="64" alt=""><br>
  DropTick
</h1>

DropTick is a TypeScript dispatch backend with a live simulator for Faridabad, India. It assigns riders, tracks pickups and measures deliveries against a ten-minute target.

```mermaid
flowchart LR
    A[Next.js API] --> B[(Postgres + PostGIS)]
    C[BullMQ worker] --> B
    C --> D[(Redis positions)]
    B --> E[Outbox publisher] --> F[Kafka] --> G[Socket.IO gateway]
    D --> G
    G --> H[Live map]
```

## How dispatch works

- **Find a rider.** PostGIS filters nearby riders. The default score weighs distance, location freshness and recent workload.
- **Prevent double booking.** Row locks and unique indexes protect each assignment. An idempotency key makes dispatch retries safe.
- **Handle failure.** The worker can reassign a failed delivery. The original attempt stays in the order history.

## What you can try

- **Live map** — Follow a rider from the warehouse to the customer.
- **Pickup Rescue** — Switch riders before pickup if a nearby rider could save at least a minute.
- **AI insights** — Double orders at one warehouse and see how many extra riders it might need.

## Run locally

Install Docker with Docker Compose, then run these commands from the project folder.

```sh
cp -n .env.example .env
docker compose --profile full up -d --build
docker compose exec app npm run seed:operator -- --demo
```

Open [DropTick](http://localhost:3000) and sign in with `go@demo.io` and `Ride42`.

On the empty map, select **Start simulation**. Use **Manage runs** for later runs.

## Three-minute demo

Follow a busy rider from pickup to delivery, then try a demand surge in **AI insights**. Open the [verification guide](docs/technical-guide.md#verification) to show how the tests cover competing assignments, failed deliveries and a 10,000-rider map. The large-fleet check covers browser rendering and search. Sustained dispatch throughput needs a separate load test.

[Technical guide](docs/technical-guide.md) · [MIT license](LICENSE) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
