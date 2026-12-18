import { expect, test } from "@playwright/test";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import pg from "pg";

test("dispatcher compares routes, changes riders and confirms the new pickup", async ({ page }) => {
  const target = new URL(process.env.TEST_DATABASE_URL ?? "");
  if (target.pathname !== "/opsfleet_test") throw new Error("Select opsfleet_test");
  const db = new pg.Client({ connectionString: target.href });
  await db.connect();
  const key = randomUUID(),
    email = key + "@example.test",
    password = randomBytes(24).toString("hex"),
    salt = randomBytes(16).toString("hex");
  try {
    await db.query('INSERT INTO "Operator" VALUES ($1,$2,$3,$4)', [
      key,
      email,
      salt + "." + scryptSync(password, salt, 64).toString("hex"),
      "admin",
    ]);
    const post = async (path: string, data: unknown) => {
      const response = await page.request.post("/api/v1/" + path, {
        data,
        headers: { "Idempotency-Key": randomUUID() },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      return (await response.json()).data;
    };
    await post("auth/login", { email, password });
    const { id: fleetId } = await post("fleets", { name: key });
    await post("agents", {
      fleetId,
      name: "Initial rider",
      email,
      currentLatitude: 28.405,
      currentLongitude: 77.322019,
    });
    const request = await post("requests", {
      fleetId,
      deliveryAddress: "Unit 7, Sector 15",
      customerLatitude: 28.396,
      customerLongitude: 77.321,
    });
    await page.request.patch("/api/v1/requests/" + request.id + "/status", {
      data: { status: "PENDING" },
    });
    await post("dispatch", { requestId: request.id });
    await page.goto("/");
    await page.getByLabel("Fleet", { exact: true }).selectOption({ label: key });
    await page.getByRole("button", { name: "Deliveries", exact: true }).click();
    const rescue = page.getByRole("button", { name: "Rescue pickup" }).first();
    await rescue.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("No available backup");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await post("agents", {
      fleetId,
      name: "Backup rider",
      email: "backup" + email,
      currentLatitude: 28.3972251,
      currentLongitude: 77.322019,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await rescue.click();
    await expect(dialog).toContainText("Backup rider");
    await dialog.getByRole("button", { name: "Confirm switch" }).click();
    await expect(page.getByRole("status")).toContainText("Pickup reassigned to Backup rider");
    const row = page.getByRole("row").filter({ hasText: request.id.slice(-8) });
    await expect(row).toContainText("Backup rider");
    await row.getByRole("button", { name: "Confirm pickup" }).click();
    await expect(row).toContainText("Out for delivery");
    await expect(rescue).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "Fleet" WHERE name=$1', [key]);
    await db.query('DELETE FROM "Operator" WHERE id=$1', [key]);
    await db.end();
  }
});
