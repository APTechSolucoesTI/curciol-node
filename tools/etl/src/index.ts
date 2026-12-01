import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { interpretarComando } from "./comando.ts";
import { gerarRelatorioDaMigracao } from "./conferencia-dados.ts";
import { ErroEtl } from "./erro.ts";
import { selecionarEtapas } from "./etapas/index.ts";
import { executarEtapas } from "./executar.ts";

async function principal() {
  const comando = interpretarComando(process.argv.slice(2));
  const selecionadas =
    comando.acao === "run" ? selecionarEtapas(comando.etapa) : [];
  const env = new URL("../../../.env", import.meta.url);
  if (existsSync(env)) process.loadEnvFile(env);
  const url = process.env.ETL_DESTINO_DATABASE_URL;
  if (!url)
    throw new ErroEtl(
      "Defina ETL_DESTINO_DATABASE_URL com a conexão do destino do ETL.",
    );
  const db = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    if (comando.acao === "run") {
      await executarEtapas(db, selecionadas, (linha) =>
        process.stdout.write(`${linha}\n`),
      );
      return;
    }
    if (comando.acao === "conferir") {
      const raiz = fileURLToPath(new URL("../../../", import.meta.url));
      const { caminho, aprovado } = await gerarRelatorioDaMigracao(db, raiz);
      process.stdout.write(
        `Conferência ${aprovado ? "aprovada" : "reprovada"} em ${caminho}.\n`,
      );
      if (!aprovado) process.exitCode = 1;
      return;
    }
    const linhas = await db`
      select tabela, legacy_id, motivo, aceita
      from etl.quarentena
      order by tabela, legacy_id, motivo
    `;
    process.stdout.write(`${JSON.stringify(linhas, null, 2)}\n`);
  } finally {
    await db.end();
  }
}

principal().catch((erro: unknown) => {
  const mensagem =
    erro instanceof ErroEtl
      ? erro.message
      : "Falha no ETL. Revise a conexão e o esquema de destino.";
  process.stderr.write(`${mensagem}\n`);
  process.exitCode = 1;
});
