import {getPrismaClient} from "@/lib/db/prisma";
import {successResponse,errorResponse} from "@/lib/api/responses";
import {redis,storedLocationSchema} from "@/modules/locations/store";

export async function GET(request:Request){
  try{
    const fleetId=new URL(request.url).searchParams.get("fleetId") || undefined;
    const db=getPrismaClient();
    const [fleets,agents,requests,assignments,counts,requestCounts,assignmentCounts,distance,[performance]]=await db.$transaction([
      db.fleet.findMany({where:{id:fleetId},select:{id:true,name:true},orderBy:{name:"asc"}}),
      db.agent.findMany({where:{fleetId},orderBy:{id:"asc"},take:500}),
      db.deliveryRequest.findMany({where:{fleetId},orderBy:{createdAt:"desc"},take:100}),
      db.assignment.findMany({where:{request:{fleetId}},orderBy:{createdAt:"desc"},take:100}),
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
    const pipeline=redis().pipeline();
    for(const agent of agents)pipeline.hget(`opsfleet:{${agent.fleetId}}:latest`,agent.id);
    const locations=await pipeline.exec();
    agents.forEach((agent,i)=>{
      const raw=locations?.[i]?.[1];
      if(typeof raw==="string"){
        const point=storedLocationSchema.parse(JSON.parse(raw));
        Object.assign(agent,{route:point.route,trace:point.trace});
        agent.currentLatitude=point.latitude;agent.currentLongitude=point.longitude;
      }
    });
    return successResponse({fleets,agents,requests,assignments,counts,requestCounts,assignmentCounts,performance,averageKm:distance._avg.distanceKm});
  }catch(error){return errorResponse(error);}
}
