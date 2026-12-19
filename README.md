<h1 align="center">
  <img src="public/droptick.svg" width="64" alt=""><br>
  DropTick
</h1>

DropTick is a last-mile delivery simulator for three warehouses in Faridabad, India. It tracks how long each order takes from placement to delivery against a ten-minute target.

A warehouse can run out of riders while another has riders waiting. Set the fleet size and order rate, follow a pickup on the map, then use **Forecasts** to see how a spike in orders would affect each warehouse.

The backend runs on **Node.js and TypeScript**. Next.js serves the dashboard and API, while separate processes advance the simulation, publish events and stream updates to the map.

## From order to doorstep

![A warehouse packs the order, dispatch reserves a rider, and the rider collects and delivers the package. Failed attempts return to dispatch.](docs/diagrams/delivery.png)

1. **Pack the order.** The simulation creates an order with a warehouse and a nearby customer. The worker marks the package ready for pickup on the next simulation tick.
2. **Find a rider.** PostGIS searches within 1.5 km, expanding to 3 km by default. The dispatcher scores eligible riders by straight-line distance, location freshness and recent workload.
3. **Collect and deliver.** The assigned rider travels to the warehouse first. After pickup, the rider heads to the customer. Both legs use A* routing on a local street network.
4. **Finish or retry.** A completed trip frees the rider. If an attempt fails, the order can return to the queue while the failed attempt stays in its history.

## Rider selection and Pickup Rescue

![Dispatch selects rider B with a score of 0.8 versus A’s 1.9. Before pickup, A’s road route saves two minutes, so a dispatcher can confirm a switch. Savings below 60 seconds keep B assigned.](docs/diagrams/dispatch-rescue.png)

The [dispatcher](src/modules/dispatch/dispatch.service.ts) considers available riders in the same fleet who have no active assignment. It expands the search only if the first radius has no eligible riders. Within that radius, the lowest score wins.

With the default weights, each minute since a rider’s last location update adds 0.1 to the score. Each assignment in the past hour adds 0.5. Here’s an example with two riders whose locations were updated just now.

| Rider | Distance to pickup | Assignments in the last hour | Score |
| --- | ---: | ---: | ---: |
| A | 0.4 km | 3 | 0.4 + 1.5 = 1.9 |
| B | 0.8 km | 0 | **0.8** |

Rider B gets the order. The extra 400 metres cost less in the ranking than rider A’s recent workload. The score is a ranking value, so it doesn’t tell you how long either ride will take.

**Why switch to rider A?** Suppose the road journey to the warehouse takes B four minutes and A two. Before pickup, [Pickup Rescue](src/modules/dispatch/rescue.ts) compares the assigned rider’s route with up to eight available backups using A*. The two-minute saving qualifies A for a switch. If the fastest backup saves less than 60 seconds, B keeps the order.

When the dispatcher confirms, the server rechecks the assignment, rider availability and time saving. If the comparison still holds, one transaction releases B and reserves A. Otherwise, the dispatcher must compare riders again.

## How the backend works

![The API and worker write to PostgreSQL. An outbox publisher sends events to Kafka. Rider positions flow through Redis. Both streams reach the live map through Socket.IO.](docs/diagrams/architecture.png)

The [BullMQ worker](processes/worker.ts) advances the simulation and dispatches pending orders. The dashboard receives two kinds of updates.

- **Order changes** go through PostgreSQL. The database records each change and its event in the same transaction. The [outbox publisher](processes/events.ts) sends unpublished events to Kafka and marks them published after Kafka acknowledges the batch.
- **Rider positions** go through Redis. The [Socket.IO gateway](processes/gateway.ts) keeps the latest position for each rider in a 250 ms window and sends a batch to viewers of that fleet. The dashboard also polls for fresh data.

### What happens when something goes wrong?

| Situation | How DropTick handles it |
| --- | --- |
| Two workers select the same rider | Row locks and unique indexes protect the active assignment. The dispatcher rechecks availability before reserving the rider. |
| A client retries after a timeout | Reusing the same idempotency key for the same dispatch request returns the recorded outcome. |
| A busy rider stops sending location updates | Once the heartbeat expires, the worker marks the attempt failed, takes the rider offline and returns the order to the queue. |
| The publisher stops after sending a batch | Unmarked events can be sent again after restart. Consumers can use the event ID to identify duplicates. |

## Reading the dashboard

| View | What to look for |
| --- | --- |
| **Live map** | Select a courier to follow the pickup and delivery. Expand **Operational metrics** for rider availability, order stages and performance across the selected fleet. |
| **Deliveries** | Search the 100 most recent orders or filter by stage. Before pickup, **Rescue pickup** compares nearby riders and allows a switch if it could save at least a minute. |
| **Forecasts** | Check which trips may miss the target. Try a 25%, 50% or 100% demand surge to preview staffing gaps without moving riders. |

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

### Try a warehouse surge

1. Start a simulation with **20 riders** and **12 orders per minute**. Select the new fleet and follow a busy rider on the map.
2. After the first 30 seconds, open **Forecasts**. Select **Sector 16** and choose **+100% orders**.
3. Compare the forecast and scenario columns. Check whether nearby warehouses have enough spare riders to cover the difference. This changes the staffing preview only.
4. Return to **Normal demand**. Use **Manage runs** to pause or stop the simulation.

If a run stays at tick zero, check `docker compose --profile full ps` and `docker compose --profile full logs --tail=50 worker`. Running `npm run dev` alone starts the web app. The worker advances the simulation and generates orders.

## Tests

Run `npm test` for unit tests. The [verification guide](docs/technical-guide.md#verification) covers database setup, integration tests and browser tests. These checks include concurrent dispatch attempts, failed deliveries and rider search on a map with 10,000 riders. The map test measures browser behavior only.

[Technical guide](docs/technical-guide.md) · [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
