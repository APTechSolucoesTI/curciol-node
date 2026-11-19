import { expect, test } from "@playwright/test";

test("13/RN-SEG-016: cabeçalhos de segurança e nonce por resposta", async ({
  page,
  request,
}) => {
  const resposta = await page.goto("/");
  const headers = resposta!.headers();
  expect(headers["strict-transport-security"]).toBe(
    "max-age=31536000; includeSubDomains",
  );
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["access-control-allow-origin"]).toBeUndefined();
  const csp = headers["content-security-policy"];
  const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp.match(/script-src[^;]+/)?.[0]).not.toContain("unsafe-inline");
  expect(
    await page
      .locator("script[nonce]")
      .first()
      .evaluate((el) => (el as HTMLScriptElement).nonce),
  ).toBe(nonce);
  expect(
    (await request.get("/")).headers()["content-security-policy"],
  ).not.toBe(csp);
  expect(
    (await request.get("/api/health")).headers()["x-content-type-options"],
  ).toBe("nosniff");
});
