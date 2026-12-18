import {Queue} from "bullmq";
import {getPrismaClient} from "@/lib/db/prisma";
import {redis} from "@/modules/locations/store";

export async function GET(){
  const db=getPrismaClient();
  const queue=new Queue("operations",{connection:{url:process.env.REDIS_URL??"redis://localhost:6380"}});
  try{
    const [agents,requests,assignments,jobs,pending,pong]=await Promise.all([
      db.agent.groupBy({by:["status"],_count:true}),db.deliveryRequest.groupBy({by:["status"],_count:true}),
      db.assignment.groupBy({by:["status"],_count:true}),queue.getJobCounts("waiting","active","failed","delayed"),
      db.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "OperationalEvent" WHERE published IS NULL`,redis().ping(),
    ]);
    return new Response([
      ...agents.map(a=>`opsfleet_agents{status="${a.status}"} ${a._count}`),
      ...requests.map(a=>`opsfleet_requests{status="${a.status}"} ${a._count}`),
      ...assignments.map(a=>`opsfleet_assignments{status="${a.status}"} ${a._count}`),
      ...Object.entries(jobs).map(([state,count])=>`opsfleet_jobs{state="${state}"} ${count}`),
      "opsfleet_outbox_pending "+pending[0].count,"opsfleet_redis_up "+Number(pong==="PONG"),"opsfleet_postgres_up 1","",
    ].join("\n"),{headers:{"content-type":"text/plain; version=0.0.4"}});
  }finally{await queue.close();}
}
