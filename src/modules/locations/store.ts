import Redis from "ioredis";
import { z } from "zod";

let connection: Redis | undefined;
export function redis() {
  return connection ??= new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6380", { maxRetriesPerRequest: 1 });
}

export const locationSchema = z.strictObject({
  agentId: z.string().cuid(),
  latitude: z.number().min(-85.05112878).max(85.05112878),
  longitude: z.number().min(-180).max(180),
  timestamp: z.iso.datetime(),
});

export const storedLocationSchema=locationSchema.extend({
  idle:z.boolean().optional(),
  route:z.array(z.number().int().nonnegative()).optional(),
  trace:z.array(z.tuple([z.number(),z.number()])).optional()
});
export type Location = z.infer<typeof storedLocationSchema>;

function enqueueLocation(pipeline: ReturnType<Redis["pipeline"]>, fleetId:string, location:Location) {
  const prefix = `opsfleet:{${fleetId}}`;
  const timestamp = Date.parse(location.timestamp);

  return pipeline.eval(`
    local previous = redis.call('HGET',KEYS[4],ARGV[1])
    if previous and tonumber(previous) >= tonumber(ARGV[4]) then return 0 end
    redis.call('GEOADD',KEYS[1],ARGV[2],ARGV[3],ARGV[1])
    redis.call('ZADD',KEYS[2],ARGV[4],ARGV[1])
    redis.call('HSET',KEYS[3],ARGV[1],ARGV[5])
    redis.call('HSET',KEYS[4],ARGV[1],ARGV[4])
    redis.call('PUBLISH','opsfleet.locations.v1',ARGV[6])
    return 1
  `, 4, prefix+":geo", prefix+":heartbeat", prefix+":latest", prefix+":timestamps", location.agentId,
  location.longitude, location.latitude, timestamp, JSON.stringify(location), JSON.stringify({fleetId,location}));

}

export async function recordLocations(fleetId:string, locations:Location[]) {
  const accepted=new Set<string>();
  const valid=locations.filter(point=>Date.parse(point.timestamp)<=Date.now()+30000);
  for(let offset=0;offset<valid.length;offset+=500){
    const batch=valid.slice(offset,offset+500);
    const pipeline=redis().pipeline();
    for(const point of batch)enqueueLocation(pipeline,fleetId,point);
    const results=await pipeline.exec();
    results?.forEach(([error,result],index)=>{
      if(error)throw error;
      if(result===1)accepted.add(batch[index].agentId);
    });
  }
  return accepted;
}

export async function recordLocation(fleetId:string, location:Location) {
  return (await recordLocations(fleetId,[location])).has(location.agentId);
}

export async function nearbyAgents(fleetId: string, latitude: number, longitude: number, radiusKm: number) {
  return redis().call("GEOSEARCH", `opsfleet:{${fleetId}}:geo`, "FROMLONLAT", longitude, latitude,
    "BYRADIUS", radiusKm, "km", "ASC") as Promise<string[]>;
}

export async function expireLocations(fleetId: string, cutoff: number) {
  const prefix = `opsfleet:{${fleetId}}`;
  return redis().eval(`
    local stale = redis.call('ZRANGEBYSCORE',KEYS[2],'-inf',ARGV[1],'LIMIT',0,1000)
    for _,agent in ipairs(stale) do
      redis.call('ZREM',KEYS[1],agent)
      redis.call('ZREM',KEYS[2],agent)
    end
    return stale
  `, 2, prefix+":geo", prefix+":heartbeat", cutoff);
}
