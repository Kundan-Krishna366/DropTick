import { describe, expect, it, vi } from "vitest";
import { ApplicationError } from "./application-error";
import { errorResponse, successResponse } from "./responses";
import { validate } from "./validation";
import { exampleValidationSchema } from "../schemas/example";

describe("API foundation", () => {
  it("validates a valid example input", () => {
    expect(
      validate(exampleValidationSchema, {
        name: "Example Agent",
        email: "agent@example.com",
      }),
    ).toEqual({ name: "Example Agent", email: "agent@example.com" });
  });

  it.each([
    { email: "not-an-email" },
    { name: "" },
  ])("rejects invalid input: %o", (input) => {
    expect(() => validate(exampleValidationSchema, {
      name: input.name ?? "Example Agent",
      email: input.email ?? "agent@example.com",
    })).toThrowError(ApplicationError);
  });

  it("rejects unexpected fields", () => {
    expect(() => validate(exampleValidationSchema, {
      name: "Example Agent",
      email: "agent@example.com",
      role: "admin",
    })).toThrowError(ApplicationError);
  });

  it("creates a standardized success response", async () => {
    const response = successResponse({ ready: true }, "Completed");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: { ready: true },
      message: "Completed",
    });
  });

  it("creates a standardized application error response", async () => {
    const response = errorResponse(new ApplicationError(
      "Not found",
      "NOT_FOUND",
      404,
    ));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: { code: "NOT_FOUND", message: "Not found" },
    });
  });

  it("hides unexpected error details from clients", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = errorResponse(new Error("sensitive details"));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    });
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});
