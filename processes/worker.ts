import "dotenv/config";
import { Queue, Worker } from "bullmq";
import { advanceSimulation } from "../src/modules/simulation/engine";
import { restoreFleetLocations } from "../src/modules/locations/reconcile";
import { getPrismaClient } from "../src/lib/db/prisma";
import { dispatchRequest } from "../src/modules/dispatch/dispatch.service";
import { expireLocations, storedLocationSchema, redis } from "../src/modules/locations/store";
import { finishAssignment } from "../src/modules/dispatch/lifecycle";

const connection = {url: process.env.REDIS_URL ?? "redis://localhost:6380"};
const queue = new Queue("operations",{connection});
const db = getPrismaClient();
async function sweep() {
  const fleets = await db.fleet.findMany({select:{id:true}});
  for (const fleet of fleets) {
    const prefix = `opsfleet:{${fleet.id}}`;
    const cutoff = Date.now() - Number(process.env.HEARTBEAT_TTL_MS ?? 60000);
    if (!await redis().exists(prefix+":timestamps")) await restoreFleetLocations(fleet.id,cutoff);
    const stale = await expireLocations(fleet.id,cutoff) as string[];
    for (const id of stale) {
      const active = await db.assignment.findFirst({where:{agentId:id,status:"ACTIVE"}});
      if (active) await finishAssignment(active.id,"FAILED");
      else await db.agent.updateMany({where:{id,fleetId:fleet.id},data:{status:"OFFLINE"}});
    }
    const fresh = await redis().zrangebyscore(prefix+":heartbeat",cutoff,"+inf");
    if (fresh.length) {
      for(let offset=0;offset<fresh.length;offset+=500){
        const locations=await redis().hmget(prefix+":latest",...fresh.slice(offset,offset+500));
        const points=locations.flatMap(raw=>{
          if(!raw)return [];
          const {agentId,latitude,longitude,timestamp}=storedLocationSchema.parse(JSON.parse(raw));
          return [{agentId,latitude,longitude,timestamp}];
        });
        await db.$executeRaw`UPDATE "Agent" a SET
          "currentLatitude"=p.latitude,"currentLongitude"=p.longitude,
          "lastSeenAt"=p.timestamp,"updatedAt"=now() AT TIME ZONE 'UTC'
          FROM jsonb_to_recordset(${JSON.stringify(points)}::jsonb)
            AS p("agentId" text,latitude float8,longitude float8,"timestamp" timestamptz)
          WHERE a.id=p."agentId" AND a."fleetId"=${fleet.id}
            AND (a."lastSeenAt" IS NULL OR a."lastSeenAt"<p.timestamp)`;
      }
    }
  }
  const pending = await db.deliveryRequest.findMany({where:{status:"PENDING",pickupLatitude:{not:null},pickupLongitude:{not:null}},
    orderBy:[{priority:"desc"},{createdAt:"asc"}],select:{id:true,updatedAt:true}});
  for (const request of pending) {
    await queue.add("dispatch",{requestId:request.id},{jobId:request.id+"-"+request.updatedAt.getTime(),
      attempts:5,backoff:{type:"exponential",delay:1000}});
  }
}
async function main() {
  await queue.upsertJobScheduler("sweep",{every:5000},{name:"sweep",opts:{removeOnComplete:20}});
  await queue.upsertJobScheduler("simulation",{every:500},{name:"simulation",opts:{removeOnComplete:10}});
  const worker = new Worker("operations",async job => {
    if (job.name === "sweep") return sweep();
    if (job.name === "simulation") return advanceSimulation();
    return dispatchRequest({requestId:job.data.requestId},`job-${job.id}-${job.attemptsMade}`);
  },{connection,concurrency:4});
  worker.on("failed",(job,error)=>console.error(JSON.stringify({event:"job.failed",id:job?.id,message:error.message})));
  const stop = async () => {await worker.close();await queue.close();await redis().quit();await db.$disconnect();};
  process.once("SIGTERM",stop);
  process.once("SIGINT",stop);
}
void main();
