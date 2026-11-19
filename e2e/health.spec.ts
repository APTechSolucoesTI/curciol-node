import { expect, test } from "@playwright/test";

test("sinaliza indisponibilidade do banco sem expor detalhes", async ({
  request,
}) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ ok: true, db: false });
  expect(response.headers()["cache-control"]).toBe("no-store");
});
