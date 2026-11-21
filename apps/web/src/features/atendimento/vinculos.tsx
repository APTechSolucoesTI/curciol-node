"use client";

import {
  entradaContratoAtendimento,
  entradaDocumentoAtendimento,
} from "@curciol/shared/atendimento";
import { Button, EmptyState, Input, Label } from "@curciol/ui";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import {
  apiAtendimento,
  classeSelect,
  dataHora,
  enviarAtendimento,
  EstadoAtendimento,
  mensagem,
  usarAtendimento,
  type Ficha,
  type Opcao,
} from "./dados";

type ArquivoGerado = {
  id: string;
  modelo: string;
  emitidoEm: string;
  emitidoPor?: string;
  autenticador?: string;
  possuiPdf: boolean;
  possuiDocx: boolean;
  invalidado: boolean;
};
type Contrato = { id: string; numero: string; objeto: string };
type EstadoDocumentos = {
  disponivel: boolean;
  itens: ArquivoGerado[];
  modelos: Opcao[];
};
type EstadoContratos = { disponivel: boolean; itens: Contrato[] };

export function DocumentosFicha({
  ficha,
  editar,
  invalidar,
  atualizado,
  pedirInvalidacao,
}: {
  ficha: Ficha;
  editar: boolean;
  invalidar: boolean;
  atualizado: number;
  pedirInvalidacao: (id: string) => void;
}) {
  const id = useId();
  const caminho = "fichas/" + ficha.registro.id + "/documentos";
  const consulta = usarAtendimento<EstadoDocumentos>(caminho, atualizado);
  const [tipo, setTipo] = useState<"individual" | "padrao">("individual");
  const [erro, setErro] = useState("");
  const [pendente, setPendente] = useState(false);
  const [aviso, setAviso] = useState("");
  async function gerar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (pendente) return;
    const dados = Object.fromEntries(
      [...new FormData(evento.currentTarget)].filter(
        ([, valor]) => valor !== "",
      ),
    );
    const entrada = entradaDocumentoAtendimento.safeParse(dados);
    if (!entrada.success) {
      setErro("Confira o modelo e a validade do documento.");
      return;
    }
    setPendente(true);
    setErro("");
    setAviso("");
    try {
      await enviarAtendimento(caminho, entrada.data);
      setAviso("Documentos gerados.");
      consulta.tentar();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setPendente(false);
    }
  }
  return (
    <EstadoAtendimento consulta={consulta}>
      {(dados) =>
        !dados.disponivel ? (
          <EmptyState
            title="Geração de documentos indisponível"
            description="A geração depende dos modelos do módulo Documentos."
          />
        ) : (
          <div className="space-y-3">
            {editar &&
              (dados.modelos.length > 0 || ficha.padroes.length > 0) && (
                <form
                  onSubmit={gerar}
                  className="space-y-2 rounded-md border border-border p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="grid gap-1">
                      <Label htmlFor={id + "-tipo"}>Geração</Label>
                      <select
                        id={id + "-tipo"}
                        className={classeSelect}
                        value={tipo}
                        onChange={(evento) =>
                          setTipo(
                            evento.target.value === "padrao"
                              ? "padrao"
                              : "individual",
                          )
                        }
                      >
                        <option value="individual">Documento individual</option>
                        <option value="padrao">Padrão de documentos</option>
                      </select>
                    </div>
                    <div className="grid gap-1" key={tipo}>
                      <Label htmlFor={id + "-modelo"}>
                        {tipo === "padrao"
                          ? "Padrão de documentos"
                          : "Modelo de documento"}
                      </Label>
                      <select
                        required
                        id={id + "-modelo"}
                        className={classeSelect}
                        name={tipo === "padrao" ? "padraoId" : "modeloId"}
                      >
                        <option value="">Selecione</option>
                        {(tipo === "padrao"
                          ? ficha.padroes
                          : dados.modelos
                        ).map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                    {tipo === "individual" && (
                      <>
                        <div className="grid gap-1">
                          <Label htmlFor={id + "-validade"}>Validade</Label>
                          <Input
                            id={id + "-validade"}
                            type="date"
                            name="validade"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor={id + "-obs"}>Observação</Label>
                          <Input
                            id={id + "-obs"}
                            name="observacao"
                            maxLength={4000}
                          />
                        </div>
                      </>
                    )}
                  </div>
                  {erro && (
                    <p role="alert" className="text-sm text-destructive">
                      {erro}
                    </p>
                  )}
                  <Button type="submit" disabled={pendente}>
                    {pendente ? "Gerando…" : "Gerar documentos"}
                  </Button>
                </form>
              )}
            {aviso && (
              <p role="status" className="text-sm">
                {aviso}
              </p>
            )}
            {dados.itens.length ? (
              <ul className="divide-y divide-border rounded-md border border-border">
                {dados.itens.map((doc) => (
                  <li
                    className="flex flex-wrap justify-between gap-2 p-3"
                    key={doc.id}
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">
                        {doc.modelo}
                        {doc.invalidado && " · Invalidado"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[
                          dataHora(doc.emitidoEm),
                          doc.emitidoPor,
                          doc.autenticador,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {doc.possuiPdf && (
                        <Button variant="outline" size="sm" asChild>
                          <a
                            href={
                              apiAtendimento + caminho + "/" + doc.id + "/pdf"
                            }
                          >
                            PDF
                          </a>
                        </Button>
                      )}
                      {doc.possuiDocx && (
                        <Button variant="outline" size="sm" asChild>
                          <a
                            href={
                              apiAtendimento + caminho + "/" + doc.id + "/docx"
                            }
                          >
                            Word
                          </a>
                        </Button>
                      )}
                      {invalidar && !doc.invalidado && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => pedirInvalidacao(doc.id)}
                        >
                          Invalidar
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nenhum documento gerado" />
            )}
          </div>
        )
      }
    </EstadoAtendimento>
  );
}

export function ContratosFicha({
  ficha,
  editar,
  atualizar,
}: {
  ficha: Ficha;
  editar: boolean;
  atualizar: () => void;
}) {
  const id = useId();
  const caminho = "fichas/" + ficha.registro.id + "/contratos";
  const consulta = usarAtendimento<EstadoContratos>(caminho);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [pendente, setPendente] = useState(false);
  async function vincular(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (pendente) return;
    const validado = entradaContratoAtendimento.safeParse(
      Object.fromEntries(new FormData(evento.currentTarget)),
    );
    if (!validado.success) {
      setErro("Selecione o contrato.");
      return;
    }
    setPendente(true);
    setErro("");
    setAviso("");
    try {
      await enviarAtendimento(caminho, validado.data);
      setAviso("Contrato vinculado.");
      atualizar();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setPendente(false);
    }
  }
  return (
    <EstadoAtendimento consulta={consulta}>
      {(dados) => (
        <div className="space-y-3">
          {editar &&
            dados.disponivel &&
            dados.itens.some(
              (c) => !ficha.contratos.some((v) => v.contratoId === c.id),
            ) && (
              <form
                onSubmit={vincular}
                className="flex flex-wrap items-end gap-2"
              >
                <div className="grid grow gap-1">
                  <Label htmlFor={id}>Contrato do cliente</Label>
                  <select
                    required
                    className={classeSelect}
                    id={id}
                    name="contratoId"
                  >
                    <option value="">Selecione</option>
                    {dados.itens
                      .filter(
                        (c) =>
                          !ficha.contratos.some((v) => v.contratoId === c.id),
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.numero} · {c.objeto}
                        </option>
                      ))}
                  </select>
                </div>
                <Button type="submit" disabled={pendente}>
                  {pendente ? "Vinculando…" : "Vincular contrato"}
                </Button>
              </form>
            )}
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          {aviso && (
            <p role="status" className="text-sm">
              {aviso}
            </p>
          )}
          {ficha.contratos.length ? (
            <ul className="divide-y divide-border rounded-md border border-border">
              {ficha.contratos.map((v) => {
                const contrato = dados.itens.find((c) => c.id === v.contratoId);
                return (
                  <li className="p-3 text-sm" key={v.id}>
                    {contrato ? (
                      <Link
                        className="text-primary underline"
                        href={"/contratos?id=" + contrato.id}
                      >
                        {contrato.numero} · {contrato.objeto}
                      </Link>
                    ) : (
                      "Contrato #" + v.contratoId
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="Nenhum contrato vinculado" />
          )}
          {!dados.disponivel && (
            <p className="text-sm text-muted-foreground">
              A seleção de contratos depende do módulo Contratos.
            </p>
          )}
        </div>
      )}
    </EstadoAtendimento>
  );
}
