import {z} from "zod";
import {successResponse,errorResponse} from "@/lib/api/responses";
import {validateJsonBody} from "@/lib/api/validation";
import {getPrismaClient} from "@/lib/db/prisma";
import {controlSimulation,simulationSchema,startSimulation} from "@/modules/simulation/engine";

export async function GET(){
  try{return successResponse(await getPrismaClient().$queryRaw`SELECT * FROM "Simulation" ORDER BY due DESC LIMIT 100`);}
  catch(error){return errorResponse(error);}
}
export async function POST(request:Request){
  try{return successResponse(await startSimulation(await validateJsonBody(request,simulationSchema)),undefined,201);}
  catch(error){return errorResponse(error);}
}
export async function PATCH(request:Request){
  try{
    const {id,action}=await validateJsonBody(request,z.strictObject({id:z.uuid(),action:z.enum(["pause","resume","stop","reset"])}));
    return successResponse(await controlSimulation(id,action));
  }catch(error){return errorResponse(error);}
}
