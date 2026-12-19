import {getPrismaClient} from "@/lib/db/prisma";
import {successResponse,errorResponse} from "@/lib/api/responses";
import {redis,storedLocationSchema} from "@/modules/locations/store";

export async function GET(request:Request){
  try{
    const fleetId=new URL(request.url).searchParams.get("fleetId") || undefined;
    const db=getPrismaClient();
    const [fleets,agents,requests,assignments,activeTrips,counts,requestCounts,assignmentCounts,distance,[performance]]=await db.$transaction([
      db.fleet.findMany({where:{id:fleetId},select:{id:true,name:true},orderBy:{name:"asc"}}),
      db.agent.findMany({where:{fleetId},orderBy:{id:"asc"},take:10000,select:{id:true,fleetId:true,name:true,status:true,currentLatitude:true,currentLongitude:true}}),
      db.deliveryRequest.findMany({where:{fleetId},orderBy:{createdAt:"desc"},take:100,include:{assignments:{where:{status:"ACTIVE"},select:{id:true,agent:{select:{name:true}}}}}}),
      db.assignment.findMany({where:{request:{fleetId}},orderBy:{createdAt:"desc"},take:100}),
      db.assignment.findMany({
        where: { status: "ACTIVE", request: { fleetId } },
        select: {
          agentId: true, requestId: true, status: true,
          request: { select: {
            id: true, status: true, storeName: true, deliveryAddress: true,
            pickupLatitude: true, pickupLongitude: true, customerLatitude: true, customerLongitude: true,
          } },
        },
        orderBy: { createdAt: "desc" },
        take: 10000,
      }),
      db.agent.groupBy({by:["status"],orderBy:{status:"asc"},where:{fleetId},_count:true}),
      db.deliveryRequest.groupBy({by:["status"],orderBy:{status:"asc"},where:{fleetId},_count:true}),
      db.assignment.groupBy({by:["status"],orderBy:{status:"asc"},where:{request:{fleetId}},_count:true}),
      db.assignment.aggregate({where:{request:{fleetId}},_avg:{distanceKm:true}}),
      db.$queryRaw<{meanWaitSeconds:number|null;requestsLastMinute:number}[]>`
        SELECT (SELECT avg(EXTRACT(epoch FROM first_assignment - created))::float8 FROM (
          SELECT r."createdAt" AS created,min(a."createdAt") AS first_assignment
          FROM "DeliveryRequest" r JOIN "Assignment" a ON a."requestId"=r.id
          WHERE (${fleetId??null}::text IS NULL OR r."fleetId"=${fleetId??null}) GROUP BY r.id
        ) waits) AS "meanWaitSeconds",
        (SELECT count(*)::int FROM "DeliveryRequest" WHERE "createdAt">now()-interval '1 minute'
          AND (${fleetId??null}::text IS NULL OR "fleetId"=${fleetId??null})) AS "requestsLastMinute"`,
    ],{isolationLevel:"RepeatableRead"});
    const batches=Map.groupBy(agents,agent=>agent.fleetId);
    const pipeline=redis().pipeline();
    for(const [id,batch] of batches)pipeline.hmget(`opsfleet:{${id}}:latest`,...batch.map(agent=>agent.id));
    const results=await pipeline.exec();
    Array.from(batches.values()).forEach((batch,index)=>{
      const locations=results?.[index]?.[1];
      if(!Array.isArray(locations))return;
      batch.forEach((agent,i)=>{
        if(!locations[i])return;
        const point=storedLocationSchema.parse(JSON.parse(locations[i]));
        Object.assign(agent,{route:point.idle?undefined:point.route,trace:point.trace,timestamp:point.timestamp});
        agent.currentLatitude=point.latitude;
        agent.currentLongitude=point.longitude;
      });
    });
    return successResponse({fleets,agents,requests,assignments,activeTrips,counts,requestCounts,assignmentCounts,performance,averageKm:distance._avg.distanceKm});
  }catch(error){return errorResponse(error);}
}
