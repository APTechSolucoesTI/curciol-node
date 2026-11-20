import {
  despacharMensagens,
  type AdaptadoresSaida,
} from "@curciol/core/outbox";
import type { criarAgendador } from "../agendador.ts";
import { jobConferirSaldos } from "./conferir-saldos.ts";

export function registrarJobs(
  agendador: ReturnType<typeof criarAgendador>,
  adaptadores: AdaptadoresSaida = {},
) {
  agendador.registrarJob(jobConferirSaldos);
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
