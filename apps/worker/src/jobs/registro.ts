import {
  despacharMensagens,
  type AdaptadoresSaida,
} from "@curciol/core/outbox";
import { sincronizarEscritoriosAgendados } from "@curciol/core/publicacoes";
import type { criarAgendador } from "../agendador.ts";
import { jobConferirSaldos } from "./conferir-saldos.ts";
import { jobConverterDocumentos, jobExpurgarConversoes } from "./converter-documentos.ts";

export function registrarJobs(
  agendador: ReturnType<typeof criarAgendador>,
  adaptadores: AdaptadoresSaida = {},
) {
  agendador.registrarJob(jobConferirSaldos);
  agendador.registrarJob(jobConverterDocumentos);
  agendador.registrarJob(jobExpurgarConversoes);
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
