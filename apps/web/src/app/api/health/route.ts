import { verificarSaudeBanco } from "@curciol/db/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await verificarSaudeBanco();
  return Response.json(
    { ok: true, db },
    {
      status: db ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
