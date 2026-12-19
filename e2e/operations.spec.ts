import {expect,test} from "@playwright/test";
import {randomBytes,randomUUID,scryptSync} from "node:crypto";
import pg from "pg";

test("operator signs in, creates a fleet, dispatches and completes a delivery",async({page})=>{
  const target=new URL(process.env.TEST_DATABASE_URL??"");
  if(target.pathname!=="/opsfleet_test")throw new Error("Select opsfleet_test");
  const db=new pg.Client({connectionString:target.href});
  await db.connect();
  const key=randomUUID(),email=key+"@example.test",password=randomBytes(24).toString("hex"),salt=randomBytes(16).toString("hex");
  test.setTimeout(60000);
  let fleetId:string|undefined;
  try{
    await db.query('INSERT INTO "Operator" VALUES ($1,$2,$3,$4)',[key,email,salt+"."+scryptSync(password,salt,64).toString("hex"),"admin"]);
    await page.goto("/");
    await page.getByPlaceholder("Email",{exact:true}).fill(email);
    await page.getByPlaceholder("Password").fill(password);
    await page.getByRole("button",{name:"Sign in"}).click();
    await expect(page.getByRole("heading",{name:"Fleet operations"})).toBeVisible();
    await expect(page.getByPlaceholder("Fleet name")).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Fleet setup"})).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Simulation",exact:true})).toHaveCount(0);
    const post=async(path:string,body:unknown)=>{
      const response=await page.request.post("/api/v1/"+path,{data:body,headers:{"Idempotency-Key":key}});
      expect(response.ok(),await response.text()).toBeTruthy();
      return (await response.json()).data;
    };
    fleetId=String((await post("fleets",{name:key})).id);
    await page.reload();
    await page.getByLabel("Fleet",{exact:true}).selectOption({label:key});
    await page.getByRole("button",{name:"Manage runs"}).click();
    await expect(page.getByRole("heading",{name:"Simulation runs"})).toBeVisible();
    await post("agents",{fleetId,name:"Courier",email,currentLatitude:28.398,currentLongitude:77.322});
    await page.getByRole("button",{name:"Live map",exact:true}).click();
    await page.getByRole("searchbox",{name:"Search couriers"}).fill("Courier");
    await page.locator(".roster-list").getByRole("button",{name:/Courier/}).first().click();
    await expect(page.locator(".courier-detail")).toContainText("Following courier");
    const panel=page.locator(".courier-detail");
    const canvas=page.locator(".tracking-canvas");
    await expect(page.locator(".map-key .map-symbol")).toHaveCount(5);
    await expect(page.locator(".map-key .leg-line")).toHaveCount(2);
    const desktopMap=await canvas.boundingBox();
    const desktopPanel=await panel.boundingBox();
    expect(desktopPanel!.x).toBeGreaterThanOrEqual(desktopMap!.x+desktopMap!.width-1);
    await page.setViewportSize({width:390,height:844});
    await expect.poll(async()=>page.locator(".map-key").evaluate(node=>node.scrollWidth<=node.clientWidth)).toBeTruthy();
    expect((await panel.boundingBox())!.y).toBeGreaterThan((await canvas.boundingBox())!.y);
    await page.setViewportSize({width:1280,height:720});
    const request=await post("requests",{fleetId,deliveryAddress:"Unit 7, Sector 15",customerLatitude:28.396,customerLongitude:77.321});
    const advance=async(status:string)=>{
      const response=await page.request.patch("/api/v1/requests/"+request.id+"/status",{data:{status}});
      expect(response.ok()).toBeTruthy();
    };
    await advance("PENDING");
    const assignment=await post("dispatch",{requestId:request.id});
    await expect(page.locator(".trip-stops")).toContainText("Heading to warehouse",{timeout:12000});
    await expect(page.locator(".trip-stops")).toContainText("Unit 7, Sector 15");
    const customer = page.locator('.fleet-pin[title*="Unit 7"]');
    await expect(customer).toHaveCount(1);
    const checkPosition = async () => {
      await expect.poll(() => customer.evaluate((node) => {
        const marker = node.getBoundingClientRect();
        const pane = node.closest(".leaflet-marker-pane")!.getBoundingClientRect();
        const transform = new DOMMatrix(getComputedStyle(node).transform);
        return Math.hypot(marker.x + marker.width/2 - pane.x - transform.e,
          marker.y + marker.height/2 - pane.y - transform.f);
      })).toBeLessThan(1);
    };
    await checkPosition();
    await page.locator(".leaflet-control-zoom-out").click();
    await expect(page.locator(".leaflet-zoom-anim")).toHaveCount(0);
    await checkPosition();
    await db.query(`INSERT INTO "DeliveryRequest" (id,"fleetId","pickupLatitude","pickupLongitude","createdAt","updatedAt")
      SELECT $1::text||'-queue-'||i,$1,28.397,77.322,now(),now() FROM generate_series(1,101) AS i`,[fleetId]);
    const snapshot=(await (await page.request.get("/api/v1/overview?fleetId="+fleetId)).json()).data;
    expect(snapshot.requests).toHaveLength(100);
    expect(snapshot.activeTrips[0].request.id).toBe(request.id);
    await db.query(`DELETE FROM "DeliveryRequest" WHERE "fleetId"=$1 AND id<>$2`,[fleetId,request.id]);
    await advance("IN_PROGRESS");
    await expect(page.locator(".trip-stops")).toContainText("Delivering now",{timeout:12000});
    await page.getByRole("button",{name:"AI insights"}).click();
    await expect(page.getByText(/Early estimates use/)).toBeVisible();
    await expect(page.getByRole("row").filter({hasText:request.id.slice(-8)})).toBeVisible();
    await expect(page.getByRole("columnheader",{name:"Since launch"})).toBeVisible();
    const finished=await page.request.patch("/api/v1/assignments/"+assignment.assignmentId,{data:{status:"COMPLETED"}});
    expect(finished.ok()).toBeTruthy();
    await page.getByRole("button",{name:"Deliveries",exact:true}).click();
    await expect(page.getByRole("row").filter({hasText:request.id.slice(-8)}).getByText("Delivered")).toBeVisible({timeout:15000});
    await post("requests",{fleetId,pickupLatitude:28.397,pickupLongitude:77.322});
    await post("requests",{fleetId,pickupLatitude:28.399,pickupLongitude:77.323});
    await db.query(`INSERT INTO "Assignment" (id,"agentId","requestId",status,"updatedAt")
      SELECT $1,"agentId","requestId",'FAILED',now() FROM "Assignment" WHERE id=$2`,[randomUUID(),assignment.assignmentId]);
    await page.getByRole("button",{name:"Live map",exact:true}).click();
    await page.getByText("Operational metrics",{exact:true}).click();
    const metrics=page.locator(".metric-details");
    await expect(metrics.getByText("Delivered · 1 of 3 orders")).toBeVisible({timeout:12000});
    await expect(metrics.getByText("33.3%")).toBeVisible();
    await expect(metrics.locator("dl > div").filter({hasText:"Failed rider attempts"}).locator("dd")).toHaveText("1");
    await expect(metrics.locator("dl > div").filter({hasText:"Offline"}).locator("dd")).toHaveText("0");
    await page.getByRole("button",{name:"AI insights"}).click();
    await expect(page.getByText(/1 of 10 completed store trips/)).toBeVisible();
    await db.query(`UPDATE "Fleet" SET "createdAt"=now()-interval '20 minutes' WHERE id=$1`,[fleetId]);
    await db.query(`INSERT INTO "DeliveryRequest" (id,"fleetId","storeName","pickupLatitude","pickupLongitude","customerLatitude","customerLongitude",status,"createdAt","updatedAt")
      SELECT $1::text||i,$1,'Sector 16',28.411,77.321,28.412,77.323,
        (CASE WHEN i=0 THEN 'ASSIGNED' ELSE 'COMPLETED' END)::"DeliveryRequestStatus",
        now()-i*interval '6 minutes',now() FROM generate_series(0,12) AS i`,[fleetId]);
    await db.query(`INSERT INTO "Assignment" (id,"requestId","agentId",status,"distanceKm","createdAt","updatedAt")
      SELECT $1::text||i,$1::text||i,$2,
        (CASE WHEN i=0 THEN 'ACTIVE' ELSE 'COMPLETED' END)::"AssignmentStatus",0.4,
        now()-i*interval '6 minutes',now()-i*interval '6 minutes'+interval '4 minutes'
        FROM generate_series(0,12) AS i`,[fleetId,assignment.agentId]);
    await page.getByRole("button",{name:"Deliveries",exact:true}).click();
    await page.getByRole("button",{name:"AI insights"}).click();
    await expect(page.getByText("On track",{exact:true})).toBeVisible();
    await expect(page.getByRole("columnheader",{name:"Forecast orders"})).toBeVisible();
    const planner=page.getByRole("region",{name:"Rider staffing planner"});
    await planner.getByLabel("Surge warehouse").selectOption("Sector 16");
    await planner.getByLabel("Demand surge").selectOption("100");
    await expect(planner.getByText("Scenario orders")).toBeVisible();
    const sector=planner.getByRole("row").filter({hasText:"Sector 16"});
    const forecast=Number(await sector.getByRole("cell").nth(4).innerText());
    await expect(sector.getByRole("cell").nth(5)).toHaveText(String(forecast*2));
    await expect(planner.getByText("Why these recommendations?")).toHaveCount(0);
    await planner.getByLabel("Demand surge").selectOption("0");
    await expect(planner.getByText("Scenario orders")).toHaveCount(0);
    await expect(page.getByText("How the estimates perform")).toHaveCount(0);
    page.once("dialog", dialog=>dialog.dismiss());
    await page.getByRole("button",{name:"Delete fleet"}).click();
    await expect(page.getByLabel("Fleet",{exact:true})).toHaveValue(fleetId);
    page.once("dialog", dialog=>dialog.accept());
    await page.getByRole("button",{name:"Delete fleet"}).click();
    await expect(page.getByLabel("Fleet",{exact:true}).locator("option",{hasText:key})).toHaveCount(0);
    await page.getByRole("button",{name:"Log out"}).click();
    await expect(page.getByRole("button",{name:"Sign in"})).toBeVisible();
    expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
    expect((await db.query('SELECT 1 FROM "OperatorSession" WHERE "operatorId"=$1',[key])).rowCount).toBe(0);
    expect((await db.query('SELECT id FROM "Fleet" WHERE id=$1',[fleetId])).rowCount).toBe(0);
  }finally{
    await db.query('DELETE FROM "Fleet" WHERE name=$1',[key]);
    await db.query('DELETE FROM "Operator" WHERE id=$1',[key]);
    await db.end();
  }
});

test("observer sees assigned fleets and cannot change operational data",async({page})=>{
  const target=new URL(process.env.TEST_DATABASE_URL??"");
  if(target.pathname!=="/opsfleet_test")throw new Error("Select opsfleet_test");
  const db=new pg.Client({connectionString:target.href});
  await db.connect();
  const id=randomUUID(),owned=randomUUID(),other=randomUUID(),email=id+"@example.test";
  const password=randomBytes(24).toString("hex"),salt=randomBytes(16).toString("hex");
  try{
    await db.query('INSERT INTO "Operator" VALUES ($1,$2,$3,$4)',[id,email,salt+"."+scryptSync(password,salt,64).toString("hex"),"observer"]);
    await db.query('INSERT INTO "Fleet" (id,name,"updatedAt") VALUES ($1,$1,now()),($2,$2,now())',[owned,other]);
    await db.query('INSERT INTO "FleetAccess" VALUES ($1,$2)',[id,owned]);
    expect((await page.request.post("/api/v1/auth/login",{data:{email,password}})).status()).toBe(200);
    await page.goto("/");
    await expect(page.getByLabel("Fleet",{exact:true})).toHaveValue(owned);
    await expect(page.getByRole("button",{name:"Create pickup"})).toHaveCount(0);
    expect((await page.request.get("/api/v1/insights?fleetId="+other)).status()).toBe(403);
    expect((await page.request.get("/api/v1/overview?fleetId="+other)).status()).toBe(403);
    expect((await page.request.post("/api/v1/requests",{data:{fleetId:owned}})).status()).toBe(403);
    await page.getByRole("button",{name:"Log out"}).click();
    await expect(page.getByRole("button",{name:"Sign in"})).toBeVisible();
    expect((await page.request.get("/api/v1/overview?fleetId="+owned)).status()).toBe(401);
  }finally{
    await db.query('DELETE FROM "Fleet" WHERE id IN ($1,$2)',[owned,other]);
    await db.query('DELETE FROM "Operator" WHERE id=$1',[id]);
    await db.end();
  }
});

test("groups 10,000 street riders and finds the final courier",async({page})=>{
  test.setTimeout(90000);
  const target=new URL(process.env.TEST_DATABASE_URL??"");
  if(target.pathname!=="/opsfleet_test")throw new Error("Select opsfleet_test");
  const db=new pg.Client({connectionString:target.href});
  await db.connect();
  const key=randomUUID(),email=key+"@example.test",password=randomBytes(24).toString("hex"),salt=randomBytes(16).toString("hex");
  try {
    await db.query('INSERT INTO "Operator" VALUES ($1,$2,$3,$4)',[key,email,salt+"."+scryptSync(password,salt,64).toString("hex"),"admin"]);
    await page.goto("/");
    await page.getByPlaceholder("Email",{exact:true}).fill(email);
    await page.getByPlaceholder("Password").fill(password);
    await page.getByRole("button",{name:"Sign in"}).click();
    await expect(page.getByRole("heading",{name:"Fleet operations"})).toBeVisible();
    if (await page.getByRole("button",{name:"Manage runs"}).count()) {
      await page.getByRole("button",{name:"Manage runs"}).click();
    }
    await page.getByLabel("Simulation fleet name").fill(key);
    await page.getByLabel("Riders",{exact:true}).fill("10000");
    await page.getByRole("button",{name:"Start simulation"}).click();
    await expect(page.locator(".roster h3")).toContainText("10000",{timeout:45000});
    await expect(page.locator(".rider-cluster").first()).toBeVisible();
    const markers=await page.locator(".leaflet-marker-icon").count();
    expect(markers).toBeLessThan(600);
    expect(await page.locator(".roster-list button").count()).toBeLessThanOrEqual(51);
    await page.getByRole("searchbox").fill("Courier 10000");
    await page.locator(".roster-list button").first().click();
    await expect(page.locator(".courier-detail")).toContainText("Courier 10000");
    const result=await db.query(`SELECT count(DISTINCT ("currentLatitude","currentLongitude")) AS starts
      FROM "Agent" WHERE "fleetId"=(SELECT id FROM "Fleet" WHERE name=$1)`,[key]);
    expect(Number(result.rows[0].starts)).toBeGreaterThan(4000);
    console.log({markers,starts:result.rows[0].starts});
    await page.getByRole("button",{name:"Manage runs"}).click();
    const run=page.locator("article").getByText(key,{exact:true}).locator("../..");
    for(const [action,state] of [["pause","paused"],["resume","running"],["stop","stopped"]]){
      await run.getByRole("button",{name:action,exact:true}).click();
      await expect(run.locator("[data-state]")).toHaveAttribute("data-state",state);
    }
    page.once("dialog",dialog=>dialog.accept());
    await run.getByRole("button",{name:"reset",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Fleet operations"})).toBeVisible();
    expect((await db.query('SELECT id FROM "Fleet" WHERE name=$1',[key])).rowCount).toBe(0);
  } finally {
    await db.query('DELETE FROM "Fleet" WHERE name=$1',[key]);
    await db.query('DELETE FROM "Operator" WHERE id=$1',[key]);
    await db.end();
  }
});
