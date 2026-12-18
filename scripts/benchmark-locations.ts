import { randomUUID } from "node:crypto";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { getPrismaClient } from "../src/lib/db/prisma";
import { ingestLocations } from "../src/modules/locations/ingest";
import { nearbyAgents, redis } from "../src/modules/locations/store";

async function main() {
  const url=new URL(process.env.TEST_DATABASE_URL ?? "");
  const cache=new URL(process.env.TEST_REDIS_URL ?? "");
  if(url.pathname!=="/opsfleet_test" || cache.pathname!=="/15") throw new Error("Use the isolated test services");
  process.env.DATABASE_URL=url.href;
  process.env.REDIS_URL=cache.href;
  const db=getPrismaClient();
  console.log(JSON.stringify({cpu:cpus()[0].model,node:process.version,batch:100,concurrency:4,queryRadiusKm:5}));
  try {
    for(const size of [100,1000,5000,10000]){
      const fleet=await db.fleet.create({data:{name:"Location benchmark "+randomUUID()}});
      try {
        for(let offset=0;offset<size;offset+=500){
          await db.agent.createMany({data:Array.from({length:Math.min(500,size-offset)},(_,i)=>({
            fleetId:fleet.id,email:(offset+i)+"@"+fleet.id+".test",name:"Courier "+(offset+i),
          }))});
        }
        const agents=await db.agent.findMany({where:{fleetId:fleet.id},select:{id:true},orderBy:{id:"asc"}});
        const timestamp=new Date().toISOString();
        const updates=agents.map(({id},i)=>({agentId:id,timestamp,latitude:12+(i*7919%10000)/10000,longitude:77+(i*3571%10000)/10000}));
        let accepted=0;
        const start=performance.now();
        for(let offset=0;offset<size;offset+=400){
          const batches=[];
          for(let i=offset;i<Math.min(offset+400,size);i+=100)batches.push(ingestLocations(updates.slice(i,i+100)));
          accepted+=(await Promise.all(batches)).flat().filter(row=>row.accepted).length;
        }
        const elapsed=performance.now()-start;
        const timings=[];
        for(let i=0;i<101;i++){
          const before=performance.now();
          await nearbyAgents(fleet.id,12.5,77.5,5);
          if(i)timings.push(performance.now()-before);
        }
        timings.sort((a,b)=>a-b);
        console.log(JSON.stringify({size,accepted,updatesPerSecond:Math.round(accepted*1000/elapsed),
          geoMilliseconds:{mean:timings.reduce((sum,n)=>sum+n,0)/100,p50:timings[49],p95:timings[94],p99:timings[98]}}));
      } finally {
        await redis().del(...["geo","heartbeat","latest","timestamps"].map(key=>`opsfleet:{${fleet.id}}:${key}`));
        await db.$transaction(async tx=>{
          await tx.$executeRaw`DELETE FROM "OperationalEvent" WHERE payload->'data'->>'fleetId'=${fleet.id}`;
          await tx.fleet.delete({where:{id:fleet.id}});
        });
      }
    }
  } finally {
    await db.$disconnect();
    await redis().quit();
  }
}
void main();
