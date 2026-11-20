import { expect, test } from "@playwright/test";

test("sinaliza disponibilidade do PostgreSQL isolado sem expor detalhes", async ({
  request,
}) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true, db: true });
  expect(response.headers()["cache-control"]).toBe("no-store");
});
