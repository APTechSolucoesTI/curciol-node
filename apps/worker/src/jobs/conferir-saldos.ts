import { buscarDestinatariosAdmin } from "@curciol/core/acesso/destinatarios-admin";
import { conferirSaldos } from "@curciol/core/financeiro/contas-caixa";
import { log } from "@curciol/core/log";
import { notificar } from "@curciol/core/notificacoes";
import { escritorio } from "@curciol/db/schema";
import { isNull } from "drizzle-orm";
import type { ContextoJob } from "../agendador.ts";

export const jobConferirSaldos = {
  nome: "conferir-saldos-financeiros",
  cron: "0 2 * * *",
  async executar({ db, agora, requestId }: ContextoJob) {
    const [unidades, admins] = await Promise.all([
      db
        .select({ id: escritorio.id })
        .from(escritorio)
        .where(isNull(escritorio.excluidoEm)),
      buscarDestinatariosAdmin(db),
    ]);
    const destinatarios = new Map(
      admins.map((a) => [a.escritorioId, a.usuarioIds]),
    );
    let quantidade = 0;
    for (const { id } of unidades) {
      const divergencias = await conferirSaldos(db, id);
      if (!divergencias.length) continue;
      quantidade += divergencias.length;
      log.warn(
        {
          escritorioId: id.toString(),
          quantidade: divergencias.length,
          requestId,
        },
        "Divergência no saldo de caixa",
      );
      const escritorioId = Number(id);
      const usuarioIds = destinatarios.get(escritorioId) ?? [];
      await db.transaction((tx) =>
        notificar(tx, {
          escritorioId,
          usuarioIds,
          titulo: "Divergência no saldo de caixa",
          mensagem:
            "Confira os movimentos de " +
            divergencias.length +
            " conta(s)-caixa com saldo divergente.",
          link: "/dashboard/contas-caixa",
          criadoEm: agora,
        }),
      );
    }
    return "Contas-caixa com saldo divergente: " + quantidade + ".";
  },
};
