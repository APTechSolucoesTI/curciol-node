import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { criarDb } from "@curciol/db";
import * as schema from "@curciol/db/schema";
import { filtroAgenda } from "@curciol/shared/agenda";
import {
  filtrosContasFinanceiras,
  filtrosExtratoFinanceiro,
} from "@curciol/shared/financeiro";
import { listaPublicacoesSchema } from "@curciol/shared/processos";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  lerCalendario,
  listarAgendamentos,
} from "../src/agenda/leitura.service.ts";
import type { Contexto } from "../src/contexto.ts";
import {
  listarContas,
  listarExtrato,
} from "../src/financeiro/leitura.service.ts";
import { listarPublicacoes } from "../src/processos/leitura.service.ts";
import { listarTarefas } from "../src/tarefas/tarefa-leitura.service.ts";

type Amostra = { ms: number; consultas: number };

export function resumirMedicao(amostras: readonly Amostra[]) {
  if (!amostras.length) throw new Error("A medição precisa de amostras.");
  const duracoes = amostras.map(({ ms }) => ms).sort((a, b) => a - b);
  return {
    p95Ms: duracoes[Math.ceil(duracoes.length * 0.95) - 1],
    consultas: Math.max(...amostras.map(({ consultas }) => consultas)),
  };
}

async function principal() {
  const [escritorio, usuario, agenda, mes] = process.argv.slice(2);
  if (
    ![escritorio, usuario, agenda].every((id) => /^[1-9]\d*$/.test(id ?? "")) ||
    !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(mes ?? "") ||
    ![escritorio, usuario].every((id) => Number.isSafeInteger(Number(id)))
  )
    throw new Error("Informe escritório, usuário, agenda e mês AAAA-MM.");

  const env = new URL("../../../.env", import.meta.url);
  if (existsSync(env)) process.loadEnvFile(env);
  const url = new URL(process.env.ETL_DESTINO_DATABASE_URL ?? "file:///");
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.port !== "5433" ||
    !/^\/curciol_ensaio\d+_destino$/.test(url.pathname) ||
    url.search
  )
    throw new Error(
      "Use ETL_DESTINO_DATABASE_URL com o PostgreSQL local do ensaio.",
    );

  const [ano, mesNumero] = mes.split("-").map(Number);
  const inicio = `${mes}-01`;
  const fim = `${mes}-${new Date(Date.UTC(ano, mesNumero, 0)).getUTCDate()}`;
  const conexao = criarDb(url.href).$client;
  let consultas = 0;
  const db = drizzle(conexao, {
    schema,
    logger: {
      logQuery() {
        consultas++;
      },
    },
  });
  const ctx: Contexto = {
    db,
    escritorioId: Number(escritorio),
    usuario: {
      id: Number(usuario),
      nome: "Medição local",
      isAdmin: true,
      isSocio: false,
    },
    agora: new Date(`${inicio}T12:00:00-03:00`),
    permissoes: new Set(),
    requestId: "medicao-listas-local",
  };
  const pagina = { page: 1, pageSize: 100 } as const;
  const consulta = { page: "1", pageSize: "100" };
  const periodo = { inicio, fim };
  const agendaFiltrada = filtroAgenda.parse({
    ...pagina,
    ...periodo,
    agendas: agenda,
  });
  const cenarios = [
    {
      nome: "Publicações",
      ler: () =>
        listarPublicacoes(
          ctx,
          listaPublicacoesSchema.parse({ pageSize: "100", de: inicio, ate: fim }),
        ),
    },
    {
      nome: "Extrato",
      ler: () =>
        listarExtrato(
          ctx,
          filtrosExtratoFinanceiro.parse({
            ...consulta,
            ...periodo,
            porData: "lancamento",
            sort: "data",
          }),
        ),
    },
    {
      nome: "Contas a receber",
      ler: () =>
        listarContas(
          ctx,
          "receber",
          filtrosContasFinanceiras.parse({
            ...consulta,
            ...periodo,
            sort: "vencimento",
          }),
        ),
    },
    {
      nome: "Agendamentos",
      ler: () => listarAgendamentos(ctx, agendaFiltrada),
    },
    { nome: "Tarefas", ler: () => listarTarefas(ctx, pagina) },
    {
      nome: "Calendário mensal",
      ler: () => lerCalendario(ctx, { ...agendaFiltrada, ...periodo }),
      calendario: true,
    },
  ];
  try {
    const resultados = [];
    for (const { nome, ler, calendario } of cenarios) {
      const { itens } = await ler();
      if (itens.length < pagina.pageSize)
        throw new Error(`Amostra insuficiente em ${nome}.`);
      const amostras: Amostra[] = [];
      for (let i = 0; i < 40; i++) {
        consultas = 0;
        const comeco = performance.now();
        await ler();
        amostras.push({ ms: performance.now() - comeco, consultas });
      }
      const medida = resumirMedicao(amostras);
      resultados.push({ nome, itens: itens.length, ...medida });
      if (medida.p95Ms >= 500 || (!calendario && medida.consultas > 5))
        process.exitCode = 1;
    }
    process.stdout.write(
      JSON.stringify({ ...periodo, amostras: 40, resultados }, null, 2) + "\n",
    );
  } finally {
    await conexao.end();
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  principal().catch((erro: unknown) => {
    process.stderr.write(
      erro instanceof Error && !("query" in erro)
        ? erro.message + "\n"
        : "Falha ao medir as listas no ensaio local.\n",
    );
    process.exitCode = 1;
  });
}
