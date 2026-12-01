import {
  limitarLinkAgendamento,
  responderLinkAgendamento,
} from "@curciol/core/agenda/link";
import { respostaLinkAgenda } from "@curciol/shared/agenda";
import { rota } from "../../../../lib/api/rota";
import { obterBancoAcesso } from "../../../../lib/api/sessao";

const responder = rota(
  { permissao: null, publica: true, entrada: respostaLinkAgenda },
  async (ctx, { token, acao }, request) => {
    const db = obterBancoAcesso();
    if (!db)
      return Response.json(
        {
          erro: {
            codigo: "indisponivel",
            mensagem: "Agendamento indisponível.",
          },
        },
        { status: 503 },
      );
    const ip =
      process.env.TRUST_PROXY === "1"
        ? (request.headers.get("x-real-ip")?.trim() ?? "")
        : "";
    if (!(await limitarLinkAgendamento(db, ip, ctx.agora)))
      return Response.json(
        {
          erro: {
            codigo: "limite_agendamento",
            mensagem: "Aguarde um minuto para tentar novamente.",
          },
        },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    return responderLinkAgendamento(db, ctx, token, acao);
  },
);

export function POST(request: Request) {
  return responder(request);
}
