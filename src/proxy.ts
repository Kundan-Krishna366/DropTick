import { batchSchema } from "@/modules/locations/ingest";
import { NextRequest, NextResponse } from "next/server";
import { cookieName, hasAccess, session } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";

function denied(status: number) {
  const error = status === 401
    ? { code: "UNAUTHENTICATED", message: "Sign in to continue" }
    : { code: "FORBIDDEN", message: "Fleet access required" };
  return NextResponse.json({ success: false, error }, { status });
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname.slice("/api/v1/".length).replace(/\/$/, "");
  if (["health","health/ready","auth/login","auth/logout"].includes(path)) return NextResponse.next();
  const operator = await session(request.cookies.get(cookieName)?.value);
  if (!operator) return denied(401);
  if (path === "auth/me") return NextResponse.next();
  if (operator.role === "admin") return NextResponse.next();
  if (request.method === "DELETE") return denied(403);
  if (operator.role === "observer" && request.method !== "GET") return denied(403);
  const [resource,id] = path.split("/");
  if (request.nextUrl.searchParams.getAll("fleetId").length > 1) return denied(403);
  const db = getPrismaClient();
  const body = request.method === "POST" ? await request.clone().json().catch(() => null) : null;
  if (resource === "locations" && request.method === "POST") {
    const parsed = id === "batch" ? batchSchema.safeParse(body) : batchSchema.safeParse({updates:[body]});
    if (!parsed.success) return NextResponse.json({success:false,error:{code:"VALIDATION_ERROR",message:"Invalid location updates"}},{status:400});
    const ids = [...new Set(parsed.data.updates.map(update=>update.agentId))];
    const agents = await db.agent.findMany({where:{id:{in:ids}},select:{fleetId:true}});
    if (agents.length !== ids.length) return denied(403);
    const access = await Promise.all([...new Set(agents.map(agent=>agent.fleetId))].map(fleet=>hasAccess(operator,fleet)));
    return access.every(Boolean) ? NextResponse.next() : denied(403);
  }
  let fleetId: string | undefined;
  if(resource==="overview" || resource==="insights")fleetId=request.nextUrl.searchParams.get("fleetId") ?? undefined;
  if(resource==="assignments" && id)fleetId=(await db.assignment.findUnique({where:{id},select:{request:{select:{fleetId:true}}}}))?.request.fleetId;
  if (resource === "fleets" && id) fleetId = id;
  if (resource === "agents" || resource === "requests") {
    if (!id) fleetId = request.method === "GET" ? request.nextUrl.searchParams.get("fleetId") ?? undefined : body?.fleetId;
    else {
      const record = resource === "agents"
        ? await db.agent.findUnique({where:{id},select:{fleetId:true}})
        : await db.deliveryRequest.findUnique({where:{id},select:{fleetId:true}});
      fleetId = record?.fleetId;
    }
  }
  if (resource === "dispatch" && typeof (id ?? body?.requestId) === "string") {
    fleetId = (await db.deliveryRequest.findUnique({where:{id:id ?? body.requestId},select:{fleetId:true}}))?.fleetId;
  }
  if (typeof fleetId !== "string" || !(await hasAccess(operator,fleetId))) return denied(403);
  return NextResponse.next();
}

export const config = { matcher: "/api/v1/:path*" };
