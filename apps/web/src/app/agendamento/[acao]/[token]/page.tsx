import type { Metadata } from "next";
import {
  limitarLinkAgendamento,
  verLinkAgendamento,
} from "@curciol/core/agenda/link";
import { headers } from "next/headers";
import { respostaLinkAgenda } from "@curciol/shared/agenda";
import { formatarBR, horaEmSP } from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";
import { PageContainer, PageHeader } from "@curciol/ui";
import { obterBancoAcesso } from "../../../../lib/api/sessao";
import { BotaoRespostaAgenda } from "../../../../features/agenda/resposta-publica";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RespostaAgendamento({
  params,
}: {
  params: Promise<{ acao: string; token: string }>;
}) {
  const entrada = respostaLinkAgenda.safeParse(await params);
  if (!entrada.success)
    return <Aviso texto="Link de agendamento inválido ou expirado." />;
  const { acao, token } = entrada.data;
  const db = obterBancoAcesso();
  if (!db) return <Aviso texto="Agendamento indisponível." />;
  const agora = new Date();
  const ip =
    process.env.TRUST_PROXY === "1"
      ? ((await headers()).get("x-real-ip")?.trim() ?? "")
      : "";
  if (!(await limitarLinkAgendamento(db, ip, agora)))
    return <Aviso texto="Aguarde um minuto para tentar novamente." />;
  try {
    const d = await verLinkAgendamento(db, token, acao, agora);
    return (
      <PageContainer>
        <div className="mx-auto max-w-2xl space-y-4 py-6">
          <PageHeader
            title={
              acao === "confirmar"
                ? "Confirmar agendamento"
                : "Cancelar agendamento"
            }
          />
          <dl className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm font-semibold">Código</dt>
              <dd className="font-mono">{d.codigo}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold">Situação</dt>
              <dd>{d.situacao}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold">Cliente</dt>
              <dd>{d.cliente}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold">Profissional</dt>
              <dd>{d.profissional ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold">Horário</dt>
              <dd>
                {formatarBR(d.inicio)} · {horaEmSP(d.inicio)}–{horaEmSP(d.fim)}
              </dd>
            </div>
            {d.especialidade && (
              <div>
                <dt className="text-sm font-semibold">Especialidade</dt>
                <dd>{d.especialidade}</dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-sm font-semibold">Escritório</dt>
              <dd>
                {[
                  d.escritorio.nome,
                  d.escritorio.endereco,
                  d.escritorio.telefone,
                  d.escritorio.email,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </dd>
            </div>
          </dl>
          {d.bloqueio ? (
            <p role="status">{d.bloqueio}</p>
          ) : (
            <BotaoRespostaAgenda acao={acao} token={token} />
          )}
        </div>
      </PageContainer>
    );
  } catch (erro) {
    if (erro instanceof ErroNegocio) return <Aviso texto={erro.message} />;
    throw erro;
  }
}

function Aviso({ texto }: { texto: string }) {
  return (
    <PageContainer>
      <PageHeader title="Agendamento" />
      <p role="status">{texto}</p>
    </PageContainer>
  );
}
