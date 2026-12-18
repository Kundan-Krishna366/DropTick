import { performance } from "node:perf_hooks";
import { cpus, platform } from "node:os";
import pg from "pg";

const url = new URL(process.env.TEST_DATABASE_URL);
if (url.pathname !== "/opsfleet_test") throw new Error("Use the isolated opsfleet_test database");
const db = new pg.Client({ connectionString: url.href });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query(`CREATE TEMP TABLE samples (
    id integer PRIMARY KEY, lat float8, lon float8,
    location geography(Point,4326) GENERATED ALWAYS AS
      (ST_SetSRID(ST_MakePoint(lon,lat),4326)::geography) STORED)`);
  await db.query("CREATE INDEX ON samples USING gist(location)");
  for (const size of [100, 1000, 5000, 10000]) {
    await db.query("TRUNCATE samples");
    await db.query(`INSERT INTO samples(id,lat,lon)
      SELECT i, 12 + ((i*7919)%10000)/10000.0, 77 + ((i*3571)%10000)/10000.0
      FROM generate_series(1,$1::integer) i`, [size]);
    await db.query("ANALYZE samples");
    for (const strategy of ["haversine", "postgis"]) {
      const timings = [];
      for (let run = 0; run < 31; run++) {
        const start = performance.now();
        if (strategy === "postgis") {
          await db.query(`SELECT id FROM samples, (SELECT ST_GeogFromText('POINT(77.5 12.5)') AS p) origin
            WHERE ST_DWithin(location,p,5000) ORDER BY ST_Distance(location,p),id LIMIT 1`);
        } else {
          const { rows } = await db.query("SELECT id,lat,lon FROM samples");
          const rad = Math.PI / 180;
          rows.map(({id,lat,lon}) => {
            const a = Math.sin((lat-12.5)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(12.5*rad)*Math.sin((lon-77.5)*rad/2)**2;
            return { id, km: 12742*Math.asin(Math.sqrt(a)) };
          }).filter(row => row.km <= 5).sort((a,b) => a.km-b.km || a.id-b.id);
        }
        if (run) timings.push(performance.now()-start);
      }
      timings.sort((a,b) => a-b);
      console.log(JSON.stringify({size,strategy,cpu:cpus()[0].model,platform:platform(),samples:30,p50Ms:timings[14],p95Ms:timings[28],p99Ms:timings[29]}));
    }
  }
} finally {
  await db.query("ROLLBACK");
  await db.end();
}
