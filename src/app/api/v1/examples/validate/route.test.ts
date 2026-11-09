import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("POST /api/v1/examples/validate", () => {
  it("returns validated example data", async () => {
    const response = await POST(new Request("http://localhost/api/v1/examples/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Example Agent", email: "agent@example.com" }),
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: { name: "Example Agent", email: "agent@example.com" },
      message: "Request completed successfully",
    });
  });

  it("returns structured validation errors", async () => {
    const response = await POST(new Request("http://localhost/api/v1/examples/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "", email: "invalid", extra: true }),
    }));
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toBe("Request validation failed");
    expect(body.error.details).toEqual(expect.any(Array));
  });
});
