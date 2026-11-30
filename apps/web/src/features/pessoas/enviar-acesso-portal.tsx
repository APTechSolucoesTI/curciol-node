"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Label,
} from "@curciol/ui";
import { Send } from "lucide-react";
import { useId, useRef, useState } from "react";
import { requisitar } from "../../lib/api-cliente";
import { apiPessoas, json, type PessoaDetalhe } from "./dados";

export function EnviarAcessoPortal({
  registro,
  desabilitado,
}: {
  registro: PessoaDetalhe;
  desabilitado: boolean;
}) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [destinatario, setDestinatario] = useState("");
  const [resultado, setResultado] = useState("");
  const [erro, setErro] = useState("");
  const trava = useRef(false);

  async function enviar() {
    if (trava.current) return;
    trava.current = true;
    setOcupado(true);
    setErro("");
    try {
      const { mensagem } = await requisitar<{ mensagem: string }>(
        apiPessoas("clientes") + "/" + registro.id + "/acesso-portal",
        json("POST", { representanteId: destinatario || undefined }),
      );
      setResultado(mensagem);
      setAberto(false);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível enviar o link.",
      );
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  return (
    <>
      {resultado && (
        <p role="status" className="self-center text-sm">
          {resultado}
        </p>
      )}
      <AlertDialog
        open={aberto}
        onOpenChange={(proximo) => {
          if (trava.current) return;
          setAberto(proximo);
          setErro("");
          if (proximo) {
            setResultado("");
            setDestinatario("");
          }
        }}
      >
        <AlertDialogTrigger asChild>
          <Button type="button" variant="outline" disabled={desabilitado}>
            <Send aria-hidden="true" /> Enviar acesso ao portal
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Enviar acesso ao portal</AlertDialogTitle>
          <AlertDialogDescription>
            O link de uso único será enviado ao contato cadastrado e expira em
            72 horas.
          </AlertDialogDescription>
          {registro.representantes.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor={id}>Destinatário</Label>
              <select
                id={id}
                value={destinatario}
                disabled={ocupado}
                className="min-h-11 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                onChange={(evento) => setDestinatario(evento.target.value)}
              >
                <option value="">Cliente</option>
                {registro.representantes.map(({ nome, representanteId }) => (
                  <option key={representanteId} value={representanteId}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
          )}
          {erro && (
            <p role="alert" className="text-sm text-destructive-foreground">
              {erro}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialogCancel disabled={ocupado}>Cancelar</AlertDialogCancel>
            <Button type="button" onClick={enviar} disabled={ocupado}>
              {ocupado ? "Enviando…" : "Enviar link"}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
