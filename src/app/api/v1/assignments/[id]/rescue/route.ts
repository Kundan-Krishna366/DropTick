import { z } from "zod";
import { errorResponse, successResponse } from "@/lib/api/responses";
import { validateId } from "@/lib/api/route-params";
import { validateJsonBody } from "@/lib/api/validation";
import { confirmRescue, previewRescue } from "@/modules/dispatch/rescue";

type Context = { params: Promise<{ id: string }> };
const confirmation = z.strictObject({ backupId: z.string().cuid() });

export async function GET(_request: Request, { params }: Context) {
  try {
    return successResponse(await previewRescue(validateId((await params).id)));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { backupId } = await validateJsonBody(request, confirmation);
    return successResponse(await confirmRescue(validateId((await params).id), backupId));
  } catch (error) {
    return errorResponse(error);
  }
}
