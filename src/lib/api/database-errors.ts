import { Prisma } from "@/generated/prisma/client";
import { ApplicationError } from "./application-error";

export function mapDatabaseError(
  error: unknown,
  resource: string,
  conflictCode = "RESOURCE_CONFLICT",
): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      throw new ApplicationError(
        "The resource conflicts with an existing record",
        conflictCode,
        409,
      );
    }

    if (error.code === "P2003") {
      throw new ApplicationError(
        `The referenced ${resource} does not exist`,
        `${resource.toUpperCase()}_NOT_FOUND`,
        404,
      );
    }
  }

  throw error;
}
