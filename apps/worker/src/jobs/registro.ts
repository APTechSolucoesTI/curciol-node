import {
  despacharMensagens,
  type AdaptadoresSaida,
} from "@curciol/core/outbox";
import { expurgarLogs } from "@curciol/core/auditoria";
import { processarFilaELimparApchat } from "@curciol/core/mensageria/fila-contatos";
import { processarLembretesAgendados } from "@curciol/core/mensageria/lembretes";
import { vigiarRespostasApchat } from "@curciol/core/mensageria/respostas";
import { sincronizarEscritoriosAgendados } from "@curciol/core/publicacoes";
import { sincronizarEscritoriosApmail } from "@curciol/core/apmail";
import { limparConsultasApmail, processarConsultasApmail } from "@curciol/core/apmail/consultas";
import type { criarAgendador } from "../agendador.ts";
import { jobConferirSaldos } from "./conferir-saldos.ts";
import {
  jobConverterDocumentos,
  jobExpurgarConversoes,
} from "./converter-documentos.ts";

export function registrarJobs(
  agendador: ReturnType<typeof criarAgendador>,
  adaptadores: AdaptadoresSaida = {},
) {
  agendador.registrarJob(jobConferirSaldos);
  agendador.registrarJob(jobConverterDocumentos);
  agendador.registrarJob(jobExpurgarConversoes);
  agendador.registrarJob({
    nome: "auditoria.expurgar-logs",
    cron: "0 3 * * *",
    async executar({ db, agora }) {
      const { acessos, alteracoes } = await expurgarLogs(db, agora);
      return `Registros de acesso removidos: ${acessos}. Alterações removidas: ${alteracoes}.`;
    },
  });
  agendador.registrarJob({
    nome: "apmail.consultas",
    cron: "*/2 * * * * *",
    sobDemanda: true,
    async executar({ db, agora }) {
      const quantidade = await processarConsultasApmail(db, agora);
      return quantidade ? "Consultas APMail: " + quantidade : null;
    },
  });
  agendador.registrarJob({
    nome: "apmail.sincronizar",
    cron: "*/5 * * * *",
    async executarComRegistro({ db, agora }) {
      await limparConsultasApmail(db, agora);
      return await sincronizarEscritoriosApmail(db, agora) ? "erro" : "ok";
    },
  });
  agendador.registrarJob({
    nome: "apchat.vigiar_respostas",
    cron: "* * * * *",
    sobDemanda: true,
    async executar(ctx) {
      const processadas = await vigiarRespostasApchat(ctx);
      return processadas ? "Respostas processadas: " + processadas : null;
    },
  });
  agendador.registrarJob({
    nome: "apchat.fila_contatos",
    cron: "*/5 * * * *",
    sobDemanda: true,
    async executar({ db, agora, requestId }) {
      const processados = await processarFilaELimparApchat(
        db,
        agora,
        requestId,
      );
      return processados ? "Contatos processados: " + processados : null;
    },
  });
  agendador.registrarJob({
    nome: "mensagens.agendadas",
    cron: "* * * * *",
    sobDemanda: true,
    async executar(ctx) {
      const processados = await processarLembretesAgendados(ctx);
      return processados ? "Lembretes processados: " + processados : null;
    },
  });
  for (const [nome, cron] of [
    ["publicacoes.hoje", "0 8,12 * * *"],
    ["publicacoes.sete_dias", "0 7 * * 1"],
  ] as const) {
    agendador.registrarJob({
      nome,
      cron,
      async executarComRegistro(ctx) {
        const resultado = await sincronizarEscritoriosAgendados(ctx, nome);
        return resultado.falhas
          ? "erro"
          : resultado.ocupadas
            ? "ocupado"
            : "ok";
      },
    });
  }
  agendador.registrarJob({
    nome: "mensagens-saida",
    cron: "* * * * *",
    async executar({ db, agora }) {
      const { enviadas, bloqueadas, falhas } = await despacharMensagens({
        db,
        agora,
        ...adaptadores,
      });
      return (
        "Enviadas: " +
        enviadas +
        ". Bloqueadas: " +
        bloqueadas +
        ". Falhas: " +
        falhas +
        "."
      );
    },
  });
}
