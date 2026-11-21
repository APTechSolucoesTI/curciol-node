"use client";

import { Button } from "@curciol/ui";
import { useState } from "react";
import { requisitar } from "../../lib/api-cliente";

export function BotaoRespostaAgenda({
  acao,
  token,
}: {
  acao: "confirmar" | "cancelar";
  token: string;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [pronto, setPronto] = useState(false);
  async function responder() {
    if (enviando) return;
    setEnviando(true);
    setErro("");
    try {
      await requisitar("/api/agendamento/resposta", {
        method: "POST",
        body: JSON.stringify({ acao, token }),
      });
      setPronto(true);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível responder ao agendamento.",
      );
    } finally {
      setEnviando(false);
    }
  }
  if (pronto)
    return (
      <p role="status">
        {acao === "confirmar"
          ? "Agendamento confirmado."
          : "Agendamento cancelado."}
      </p>
    );
  return (
    <div className="space-y-2">
      <Button disabled={enviando} onClick={responder}>
        {acao === "confirmar"
          ? "Confirmar agendamento"
          : "Cancelar agendamento"}
      </Button>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}
