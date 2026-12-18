import { redis } from "@/modules/locations/store";
import { getPrismaClient } from "@/lib/db/prisma";
import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { getFleet } from "@/modules/fleets/fleet.service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return successResponse(await getFleet(validateId((await context.params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = validateId((await context.params).id);
    await getFleet(id);
    await getPrismaClient().fleet.delete({where:{id}});
    await redis().del(...["geo","heartbeat","latest","timestamps"].map(key=>`opsfleet:{${id}}:${key}`));
    return successResponse({id});
  } catch (error) {
    return errorResponse(error);
  }
}
