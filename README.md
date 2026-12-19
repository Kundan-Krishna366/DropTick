<h1 align="center">
  <img src="public/hopline.svg" width="64" alt=""><br>
  Hopline
</h1>

Hopline simulates local deliveries in Faridabad, India. Watch riders on a live map and see whether they can deliver each order in 10 minutes.

```mermaid
flowchart LR
    A[Order placed] --> B[Warehouse packs order]
    B --> C[Rider picks it up]
    C --> D[Customer receives it]
```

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

Open [Hopline](http://localhost:3000) and sign in with `go@demo.io` and `Ride42`.

For your first run, open **Simulation**, name your fleet, and select **Start simulation**. The map opens automatically.

[Technical guide](docs/technical-guide.md) · [MIT license](LICENSE) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
