import { localStores } from "@/modules/simulation/geography";
import { transferTimes } from "@/modules/insights/transfers";
import { getPrismaClient } from "@/lib/db/prisma";
import { successResponse, errorResponse } from "@/lib/api/responses";
import { ApplicationError } from "@/lib/api/application-error";
import { insights, type Example, type StoreHistory } from "@/modules/insights/model";

export async function GET(request: Request) {
  try {
    const fleetId = new URL(request.url).searchParams.get("fleetId");
    if (!fleetId) throw new ApplicationError("Select a fleet", "VALIDATION_ERROR", 400);
    const db = getPrismaClient();
    const [fleet, trips, stores, supply, [clock]] = await db.$transaction([
      db.fleet.findUnique({where:{id:fleetId}, select:{createdAt:true}}),
      db.$queryRaw<(Omit<Example,"finished"> & {finished:Date|null; total:number})[]>`
        WITH ranked AS (
          SELECT r.id, r."storeName" AS store, r."createdAt" AS ordered,
            a."createdAt" AS assigned, a."distanceKm" AS "pickupKm",
            ST_Distance(r.pickup,ST_SetSRID(ST_MakePoint(r."customerLongitude",r."customerLatitude"),4326)::geography)/1000 AS "dropKm",
            CASE WHEN a.status='COMPLETED' THEN a."updatedAt" END AS finished,
            (count(*) OVER (PARTITION BY a.status))::int AS total,
            row_number() OVER (PARTITION BY a.status ORDER BY
              CASE WHEN a.status='ACTIVE' THEN r."createdAt" END ASC, a."updatedAt" DESC,a.id) AS rank
          FROM "Assignment" a JOIN "DeliveryRequest" r ON a."requestId"=r.id
          WHERE r."fleetId"=${fleetId} AND a.status IN ('ACTIVE','COMPLETED')
            AND a."distanceKm" IS NOT NULL AND r."storeName" IS NOT NULL AND r.pickup IS NOT NULL
            AND r."customerLatitude" IS NOT NULL AND r."customerLongitude" IS NOT NULL
        ) SELECT * FROM ranked WHERE rank<=500`,
      db.$queryRaw<StoreHistory[]>`
        WITH orders AS (
          SELECT "storeName" AS store, status,
            floor(extract(epoch FROM ((now() AT TIME ZONE 'UTC')-"createdAt"))/60)::int AS age
          FROM "DeliveryRequest" WHERE "fleetId"=${fleetId} AND "storeName" IS NOT NULL
        ), buckets AS (
          SELECT store, age, count(*)::int AS arrivals FROM orders WHERE age BETWEEN 0 AND 59 GROUP BY store,age
        ), backlog AS (
          SELECT store,count(*) FILTER (WHERE status IN ('PENDING','PACKING','ASSIGNING'))::int AS waiting
          FROM orders GROUP BY store
        )
        SELECT store,waiting,array_agg(coalesce(arrivals,0) ORDER BY age DESC) AS counts
        FROM backlog CROSS JOIN generate_series(0,59) AS times(age)
        LEFT JOIN buckets USING (store,age) GROUP BY store,waiting`,
      db.$queryRaw<{store:string; available:number}[]>`
        WITH stores AS (
          SELECT name, ST_SetSRID(ST_MakePoint(lng, lat),4326)::geography AS point
          FROM jsonb_to_recordset(${JSON.stringify(localStores)}::jsonb) AS s(name text, lat float8, lng float8)
        )
        SELECT nearest.name AS store, count(*)::int AS available
        FROM "Agent" a CROSS JOIN LATERAL (
          SELECT name FROM stores WHERE ST_DWithin(a.location, point, 2000)
          ORDER BY ST_Distance(a.location, point), name LIMIT 1
        ) nearest
        WHERE a."fleetId"=${fleetId} AND a.status='AVAILABLE'
        GROUP BY nearest.name`,
      db.$queryRaw<{now:Date; speed:number|null; state:string|null; delayed:boolean}[]>`
        SELECT now() AS now, (config->>'speedKmh')::float8 AS speed, state,
          COALESCE(state='running' AND due < now() - interval '30 seconds', false) AS delayed
        FROM (SELECT 1) clock LEFT JOIN "Simulation" ON "fleetId"=${fleetId}`,
    ], {isolationLevel:"RepeatableRead"});
    if (!fleet) throw new ApplicationError("Fleet not found","FLEET_NOT_FOUND",404);
    const history = trips.filter((row): row is Example & {total:number} => row.finished !== null);
    const active = trips.filter(row => row.finished === null);
    const observed = Math.max(0, (clock.now.getTime() - fleet.createdAt.getTime()) / 60000);
    const minutes = Math.min(60, Math.floor(observed));
    const windowSize = observed < 5 ? Math.max(1, Math.ceil(observed)) : minutes;
    for (const {name} of localStores) {
      if (!stores.some(row => row.store === name)) {
        stores.push({store:name, waiting:0, counts:Array(60).fill(0)});
      }
    }
    const windows = stores.map(row => ({...row, counts:row.counts.slice(-windowSize)}));
    const speed = clock.speed ?? 20;
    const data = insights(history, active, windows, clock.now, observed, speed);
    const demand = data.demand.map(row => ({
      ...row, available: supply.find(zone => zone.store === row.store)?.available ?? 0,
    }));
    return successResponse({...data, demand, routes:transferTimes(speed), minutes, speed, state:clock.state, delayed:clock.delayed, activeCount:active[0]?.total ?? 0});
  } catch(error) {
    return errorResponse(error);
  }
}
