import { NextResponse } from "next/server";
import { z } from "zod";
import { validateJsonBody } from "@/lib/api/validation";
import { ApplicationError } from "@/lib/api/application-error";
import { errorResponse } from "@/lib/api/responses";
import { cookieName, digest, login } from "@/lib/auth/session";
import { redis } from "@/modules/locations/store";

export async function POST(request: Request) {
  try {
    const {email,password} = await validateJsonBody(request, z.strictObject({
      email: z.email().max(254), password: z.string().min(1).max(256),
    }));
    const key = "login:" + digest(email.toLowerCase());
    const attempts = await redis().eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],300) end; return n",1,key);
    if (Number(attempts) > 15) throw new ApplicationError("Try again later","RATE_LIMITED",429);
    const token = await login(email,password);
    if (!token) throw new ApplicationError("Invalid credentials","UNAUTHENTICATED",401);
    const response = NextResponse.json({success:true,data:{authenticated:true}});
    response.cookies.set(cookieName,token,{httpOnly:true,sameSite:"strict",secure:new URL(request.url).protocol==="https:",path:"/",maxAge:28800});
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
