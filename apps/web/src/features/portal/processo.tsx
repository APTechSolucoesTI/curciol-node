import type {
  listarTimelinePortal,
  obterProcessoPortal,
} from "@curciol/core/portal";
import { formatarBR } from "@curciol/shared/datas";
import { Button, EmptyState, PageHeader, StatusBadge } from "@curciol/ui";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

type Ficha = Awaited<ReturnType<typeof obterProcessoPortal>>;
type LinhaDoTempo = Awaited<ReturnType<typeof listarTimelinePortal>>;

const rotuloEtapa = {
  atual: "Atual",
  percorrida: "Percorrida",
  futura: "Futura",
};
const statusEtapa = {
  atual: "info",
  percorrida: "success",
  futura: "default",
} as const;

export function ProcessoPortal({
  ficha,
  timeline,
}: {
  ficha: Ficha;
  timeline: LinhaDoTempo;
}) {
  const titulo =
    ficha.numero ??
    (ficha.preProcesso
      ? ficha.descricao || "Pré-processo"
      : "Processo sem número");
  const paginas = Math.max(1, Math.ceil(timeline.total / timeline.pageSize));
  const pagina = (alvo: number) =>
    "/portal/processos/" +
    ficha.id +
    "?page=" +
    alvo +
    "&pageSize=" +
    timeline.pageSize +
    "#linha-do-tempo";
  return (
    <>
      <Button asChild variant="ghost" className="min-h-11 justify-self-start">
        <Link href="/portal/processos">
          <ArrowLeft aria-hidden="true" /> Voltar aos processos
        </Link>
      </Button>
      <PageHeader
        title={titulo}
        description={[ficha.tipo, ficha.assunto].filter(Boolean).join(" · ")}
      />
      <section className="grid gap-3" aria-labelledby="etapas-portal">
        <h2 id="etapas-portal" className="text-xl font-semibold tracking-tight">
          Etapas
        </h2>
        {ficha.etapas.length ? (
          <ol className="grid gap-2 sm:flex sm:flex-wrap">
            {ficha.etapas.map((etapa) => (
              <li
                key={String(etapa.id)}
                aria-current={etapa.situacao === "atual" ? "step" : undefined}
                className="grid gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm"
              >
                <span className="font-semibold">{etapa.nome}</span>
                <div>
                  <StatusBadge
                    label={rotuloEtapa[etapa.situacao]}
                    status={statusEtapa[etapa.situacao]}
                  />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState title="Nenhuma etapa disponível" />
        )}
      </section>
      <section
        id="linha-do-tempo"
        className="grid gap-3 scroll-mt-4"
        aria-labelledby="titulo-timeline"
      >
        <h2
          id="titulo-timeline"
          className="text-xl font-semibold tracking-tight"
        >
          Linha do tempo
        </h2>
        {timeline.itens.length ? (
          <ol className="grid gap-3">
            {timeline.itens.map((evento) => (
              <li
                key={evento.id}
                className="grid gap-2 rounded-lg border border-border bg-card p-4 shadow-card"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold tracking-tight">
                    {evento.etapa}
                  </h3>
                  {evento.data && (
                    <time
                      dateTime={evento.data}
                      className="text-sm tabular-nums text-muted-foreground"
                    >
                      {formatarBR(evento.data)}
                    </time>
                  )}
                </div>
                {evento.descricao && (
                  <p className="break-words whitespace-pre-wrap text-sm">
                    {evento.descricao}
                  </p>
                )}
                {evento.detalhamento && (
                  <details className="text-sm">
                    <summary className="w-fit min-h-11 cursor-pointer py-3 font-medium underline underline-offset-4">
                      Detalhamento
                    </summary>
                    <p className="break-words whitespace-pre-wrap">
                      {evento.detalhamento}
                    </p>
                  </details>
                )}
                {evento.complemento && (
                  <div className="grid gap-1 text-sm">
                    <p className="font-semibold">Informações adicionais</p>
                    <p className="break-words whitespace-pre-wrap">
                      {evento.complemento}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState title="Nenhuma movimentação disponível" />
        )}
        {paginas > 1 && (
          <nav
            aria-label="Paginação da linha do tempo"
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            {timeline.page > 1 && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pagina(timeline.page - 1)}>
                  <ChevronLeft aria-hidden="true" /> Anterior
                </Link>
              </Button>
            )}
            <span>
              Página {timeline.page} de {paginas}
            </span>
            {timeline.page < paginas && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pagina(timeline.page + 1)}>
                  Próxima <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
