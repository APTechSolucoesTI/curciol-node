"use client";

import { Button, EmptyState, StatusBadge } from "@curciol/ui";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { requisitar } from "../../lib/api-cliente";
import { apiApchat, erroApchat, EstadoApchat, usarApchat } from "./dados";

type Ticket = {
  id: number;
  arquivado: boolean;
  numero?: string;
  contato?: string;
  fechadoEm?: string;
  abertoEm?: string;
  canal?: string;
  fila?: string;
  atendente?: string;
  fechou?: string;
  profissionais: string[];
};
type Mensagem = {
  id: string | number;
  body: string;
  fromMe: boolean;
  createdAt: string;
  atendente?: string;
};
const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function dataDoTicket(data?: string) {
  const [dia, horario] = (data ?? "").split(" ");
  return dia
    ? dia.split("-").reverse().join("/") +
        (horario ? " " + horario.slice(0, 5) : "")
    : "—";
}

function Conversa({ url, ticket }: { url: string; ticket: Ticket }) {
  const estado = usarApchat<Mensagem[]>(
    url + "/" + ticket.id + (ticket.arquivado ? "?arquivado=1" : ""),
  );
  if (!estado.dados || estado.erro) return <EstadoApchat {...estado} />;
  if (!estado.dados.length)
    return <EmptyState title="Nenhuma mensagem de texto" />;
  return (
    <ol className="max-h-80 space-y-2 overflow-y-auto rounded-md border bg-muted/40 p-3">
      {estado.dados.map((mensagem) => (
        <li
          key={mensagem.id}
          className={
            "w-fit max-w-[90%] space-y-1 rounded-md border px-3 py-2 text-sm " +
            (mensagem.fromMe ? "ml-auto bg-secondary" : "bg-card")
          }
        >
          <p className="whitespace-pre-wrap break-words">{mensagem.body}</p>
          <p className="text-xs text-muted-foreground">
            {mensagem.atendente && mensagem.atendente + " · "}
            {dataHora.format(new Date(mensagem.createdAt))}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function HistoricoApchat({
  escritorioId,
  clienteId,
}: {
  escritorioId: string;
  clienteId: string;
}) {
  const url = apiApchat(escritorioId, "historico/" + clienteId);
  const estado = usarApchat<Ticket[]>(url);
  const [ticket, setTicket] = useState<Ticket>();
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);
  async function abrir(id: number) {
    if (abrindo) return;
    setAbrindo(true);
    setErro("");
    try {
      const resposta = await requisitar<{ url: string }>(
        apiApchat(escritorioId, "tickets/" + id),
      );
      if (!/^web\+apchat:\/\/ticket\/\d+$/u.test(resposta.url))
        throw new Error("Link do APChat inválido.");
      window.location.href = resposta.url;
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      setAbrindo(false);
    }
  }
  if (!estado.dados || estado.erro) return <EstadoApchat {...estado} />;
  return (
    <div className="space-y-3">
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      {estado.dados.length === 0 ? (
        <EmptyState title="Nenhum ticket de WhatsApp disponível" />
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border">
          {estado.dados.map((item) => (
            <li
              key={item.id + ":" + item.arquivado}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {item.contato || item.numero || "Ticket " + item.id}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[dataDoTicket(item.fechadoEm), item.canal, item.fila]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTicket(item)}
              >
                Ver conversa
              </Button>
            </li>
          ))}
        </ul>
      )}
      {ticket && (
        <section
          className="space-y-2"
          aria-label={"Conversa do ticket " + ticket.id}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold">Ticket {ticket.id}</h3>
              <StatusBadge label="Fechado" />
            </div>
            {!ticket.arquivado && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={abrindo}
                onClick={() => void abrir(ticket.id)}
              >
                <ExternalLink aria-hidden="true" /> Abrir no APChat
              </Button>
            )}
          </div>
          {ticket.profissionais.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {ticket.profissionais.join(" · ")}
            </p>
          )}
          <Conversa
            key={ticket.id + ":" + ticket.arquivado}
            url={url}
            ticket={ticket}
          />
        </section>
      )}
    </div>
  );
}
