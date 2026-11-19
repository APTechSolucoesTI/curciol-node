import postgres from "postgres";

let pool: ReturnType<typeof postgres> | undefined;

export async function verificarSaudeBanco(): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  if (!url) return false;

  try {
    pool ??= postgres(url, {
      max: 1,
      connect_timeout: 2,
      idle_timeout: 10,
      connection: { statement_timeout: 2_000 },
    });
    await pool`select 1`;
    return true;
  } catch {
    return false;
  }
}
