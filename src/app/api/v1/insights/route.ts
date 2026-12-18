import { getPrismaClient } from "@/lib/db/prisma";
import { successResponse, errorResponse } from "@/lib/api/responses";
import { ApplicationError } from "@/lib/api/application-error";
import { insights, type Example, type StoreHistory } from "@/modules/insights/model";

export async function GET(request: Request) {
  try {
    const fleetId = new URL(request.url).searchParams.get("fleetId");
    if (!fleetId) throw new ApplicationError("Select a fleet", "VALIDATION_ERROR", 400);
    const db = getPrismaClient();
    const [fleet, trips, stores, [clock]] = await db.$transaction([
      db.fleet.findUnique({where:{id:fleetId}, select:{createdAt:true}}),
      db.$queryRaw<(Omit<Example,"finished"> & {finished:Date|null})[]>`
        WITH ranked AS (
          SELECT r.id, r."storeName" AS store, r."createdAt" AS ordered,
            a."createdAt" AS assigned, a."distanceKm" AS "pickupKm",
            ST_Distance(r.pickup,ST_SetSRID(ST_MakePoint(r."customerLongitude",r."customerLatitude"),4326)::geography)/1000 AS "dropKm",
            CASE WHEN a.status='COMPLETED' THEN a."updatedAt" END AS finished,
            row_number() OVER (PARTITION BY a.status ORDER BY a."updatedAt" DESC,a.id) AS rank
          FROM "Assignment" a JOIN "DeliveryRequest" r ON a."requestId"=r.id
          WHERE r."fleetId"=${fleetId} AND a.status IN ('ACTIVE','COMPLETED')
            AND a."distanceKm" IS NOT NULL AND r."storeName" IS NOT NULL AND r.pickup IS NOT NULL
            AND r."customerLatitude" IS NOT NULL AND r."customerLongitude" IS NOT NULL
        ) SELECT * FROM ranked WHERE rank<=500`,
      db.$queryRaw<StoreHistory[]>`
        WITH orders AS (
          SELECT "storeName" AS store, status,
            floor(extract(epoch FROM (date_trunc('minute',now() AT TIME ZONE 'UTC')-"createdAt"))/60)::int AS age
          FROM "DeliveryRequest" WHERE "fleetId"=${fleetId} AND "storeName" IS NOT NULL
        ), buckets AS (
          SELECT store, age, count(*)::int AS arrivals FROM orders WHERE age BETWEEN 0 AND 14 GROUP BY store,age
        ), backlog AS (
          SELECT store,count(*) FILTER (WHERE status IN ('PENDING','PACKING','ASSIGNING'))::int AS waiting
          FROM orders GROUP BY store
        )
        SELECT store,waiting,array_agg(coalesce(arrivals,0) ORDER BY age DESC) AS counts
        FROM backlog CROSS JOIN generate_series(0,14) AS times(age)
        LEFT JOIN buckets USING (store,age) GROUP BY store,waiting`,
      db.$queryRaw<{now:Date}[]>`SELECT now() AS now`,
    ], {isolationLevel:"RepeatableRead"});
    if (!fleet) throw new ApplicationError("Fleet not found","FLEET_NOT_FOUND",404);
    const history = trips.filter((row): row is Example => row.finished !== null);
    const active = trips.filter(row => row.finished === null);
    const minutes = Math.max(0, Math.floor(clock.now.getTime()/60000) - Math.ceil(fleet.createdAt.getTime()/60000));
    const data = insights(history,active,stores.map(row=>({...row,counts:row.counts.slice(-Math.max(1,minutes))})),clock.now);
    return successResponse({...data,minutes:Math.min(15,minutes),demand:minutes>=5?data.demand:[]});
  } catch(error) {
    return errorResponse(error);
  }
}
