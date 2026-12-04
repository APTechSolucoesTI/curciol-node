"use client";

import { Money } from "@curciol/shared/money";
import { formatarBR } from "@curciol/shared/datas";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
  EmptyState,
  Input,
  Label,
  TabsList,
  Tabs,
  TabsContent,
  TabsTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";
import { Download, FilePlus2, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { ProcedimentosHistoricos } from "../../components/procedimentos-historicos";
import { requisitar } from "../../lib/api-cliente";
import {
  apiAtendimento,
  BadgeAtendimento,
  dataHora,
  enviarAtendimento,
  mensagem,
  type Acoes,
  type EventoHistorico,
  type Ficha,
} from "./dados";
import { FormularioHistorico } from "./formularios";
import { ContratosFicha, DocumentosFicha } from "./vinculos";

type Confirmacao =
  | { acao: "finalizar" }
  | { acao: "reabrir" }
  | { acao: "invalidar"; id: string }
  | { acao: "excluir"; id: string; nome: string };
const titulos: Record<Confirmacao["acao"], string> = {
  finalizar: "Finalizar atendimento",
  reabrir: "Reabrir atendimento",
  excluir: "Excluir anexo",
  invalidar: "Invalidar documento",
};
const acoesDoDialogo: Record<Confirmacao["acao"], string> = {
  finalizar: "Finalizar",
  reabrir: "Reabrir",
  excluir: "Excluir",
  invalidar: "Invalidar",
};
const estados = {
  aguardando_inicio: "Aguardando início",
  em_andamento: "Em andamento",
  finalizado: "Finalizado",
};

function dataHoraLegada(valor: string | null) {
  if (!valor || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor)) return valor;
  return `${formatarBR(valor.slice(0, 10))} ${valor.slice(11, 16)}`;
}

export function FichasLegadas({ fichas }: { fichas: Ficha["fichasLegadas"] }) {
  if (!fichas.length) return null;
  return (
    <section className="mt-4 grid gap-2">
      <h3 className="font-semibold">Fichas históricas do legado</h3>
      {fichas.map((ficha) => (
        <details key={ficha.id} className="rounded-md border border-border bg-card p-3">
          <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
            Ficha #{ficha.id} · {dataHoraLegada(ficha.inicio) ?? "Início sem registro"}
          </summary>
          <div className="mt-3 grid gap-2 text-sm">
            {ficha.reservaHistoricaId && <p>Reserva histórica #{ficha.reservaHistoricaId}</p>}
            {ficha.fim && <p>Fim registrado em {dataHoraLegada(ficha.fim)}</p>}
            {ficha.informacoes && <p className="whitespace-pre-wrap">{ficha.informacoes}</p>}
            {ficha.notas.length > 0 && (
              <ul className="grid gap-2">
                {ficha.notas.map((nota) => (
                  <li key={nota.id}>
                    {nota.data && <p className="text-muted-foreground">{dataHoraLegada(nota.data)}</p>}
                    <p className="whitespace-pre-wrap">{nota.texto}</p>
                  </li>
                ))}
              </ul>
            )}
            {ficha.procedimentos.length > 0 && (
              <ul className="grid gap-1">
                {ficha.procedimentos.map((item) => (
                  <li key={item.id}>
                    {item.nome} · quantidade {item.quantidade}
                    {item.valor !== null && (
                      <> · {/^-?\d+(\.\d+)?$/.test(item.valor)
                        ? Money.of(item.valor).toFormatoBR()
                        : item.valor}</>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      ))}
    </section>
  );
}

function Anexos({
  ficha,
  editar,
  excluir,
  atualizar,
  remover,
}: {
  ficha: Ficha;
  editar: boolean;
  excluir: boolean;
  atualizar: () => void;
  remover: (id: string, nome: string) => void;
}) {
  const id = useId();
  const [aberto, mostrar] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState("");
  const caminho = "fichas/" + ficha.registro.id + "/anexos";
  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (pendente) return;
    setPendente(true);
    setErro("");
    try {
      await requisitar(apiAtendimento + caminho, {
        method: "POST",
        body: new FormData(evento.currentTarget),
      });
      mostrar(false);
      atualizar();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setPendente(false);
    }
  }
  return (
    <div className="space-y-3">
      {editar && (
        <Button
          variant="outline"
          onClick={() => mostrar(!aberto)}
          aria-expanded={aberto}
        >
          <FilePlus2 aria-hidden /> Adicionar anexo
        </Button>
      )}
      {aberto && editar && (
        <form
          onSubmit={enviar}
          className="grid gap-3 rounded-md border border-border p-3"
        >
          <Label htmlFor={id + "-arquivo"}>Arquivo</Label>
          <Input
            id={id + "-arquivo"}
            name="arquivo"
            type="file"
            required
            accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.png,.jpeg,.jpg,.txt"
          />
          <Label htmlFor={id + "-obs"}>Observação</Label>
          <Input id={id + "-obs"} name="observacao" maxLength={4000} />
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={pendente}>
              {pendente ? "Enviando…" : "Salvar anexo"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pendente}
              onClick={() => mostrar(false)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {ficha.anexos.length ? (
        <ul className="divide-y divide-border rounded-md border border-border">
          {ficha.anexos.map(({ item, nome }) => (
            <li key={item.id} className="flex min-w-0 items-center gap-2 p-2">
              <a
                className="flex min-w-0 items-center gap-2 break-all text-sm font-medium text-primary underline"
                href={apiAtendimento + caminho + "/" + item.id}
              >
                <Download size={15} aria-hidden /> {nome}
              </a>
              {item.observacao && (
                <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
                  {item.observacao}
                </span>
              )}
              {excluir && (
                <Button
                  className="ml-auto shrink-0"
                  variant="ghost"
                  size="icon"
                  aria-label={"Excluir anexo " + nome}
                  onClick={() => remover(item.id, nome)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nenhum anexo" />
      )}
    </div>
  );
}

export function PainelFicha({
  ficha,
  acoes,
  atualizar,
  verHistoricoCliente,
  editarAnotacao,
}: {
  ficha: Ficha;
  acoes: Acoes;
  atualizar: () => void;
  verHistoricoCliente: (clienteId: string) => void;
  editarAnotacao: (ficha: Ficha) => void;
}) {
  const [edicao, setEdicao] = useState<EventoHistorico | true>();
  const [confirmacao, setConfirmacao] = useState<Confirmacao>();
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [versaoDocumentos, setVersaoDocumentos] = useState(0);
  const { registro, situacao } = ficha;
  const finalizado = situacao === "finalizado";
  const editavel = acoes.editar && !finalizado;

  function pedir(alvo: Confirmacao) {
    setErro("");
    setConfirmacao(alvo);
  }
  async function executar() {
    if (pendente || !confirmacao) return;
    setPendente(true);
    setErro("");
    try {
      const caminho = "fichas/" + registro.id;
      if (confirmacao.acao === "excluir") {
        await requisitar(
          apiAtendimento + caminho + "/anexos/" + confirmacao.id,
          { method: "DELETE" },
        );
        setAviso("Anexo excluído.");
      } else if (confirmacao.acao === "invalidar") {
        await enviarAtendimento(
          caminho + "/documentos/" + confirmacao.id + "/invalidar",
        );
        setAviso("Documento invalidado.");
        setVersaoDocumentos((v) => v + 1);
      } else {
        await enviarAtendimento(caminho + "/" + confirmacao.acao);
        setAviso(confirmacao.acao === "reabrir" ? "Atendimento reaberto." : "");
        setEdicao(undefined);
      }
      setConfirmacao(undefined);
      atualizar();
    } catch (falha) {
      setErro(mensagem(falha));
    } finally {
      setPendente(false);
    }
  }

  const cabecalho = [
    ["Cliente", ficha.cliente],
    ["Profissional", ficha.profissional],
    ["Agenda", ficha.agenda],
    ["Tipo", ficha.tipo === "AVULSO" ? "Anotação" : "Agendado"],
    ["Início", dataHora(registro.dtInicio)],
    ["Fim", dataHora(registro.dtFinal)],
  ];
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeAtendimento estado={situacao} rotulo={estados[situacao]} />
        {editavel && situacao === "em_andamento" && (
          <Button onClick={() => pedir({ acao: "finalizar" })}>
            Finalizar atendimento
          </Button>
        )}
        {finalizado && acoes.reabrir && (
          <Button variant="outline" onClick={() => pedir({ acao: "reabrir" })}>
            Reabrir atendimento
          </Button>
        )}
        {editavel && ficha.tipo === "AVULSO" && (
          <Button variant="outline" onClick={() => editarAnotacao(ficha)}>
            Editar anotação
          </Button>
        )}
        {acoes.verCliente && (
          <Button variant="outline" asChild>
            <Link href={"/pessoas/clientes?id=" + registro.clienteId}>
              Visualizar cliente
            </Link>
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => verHistoricoCliente(registro.clienteId)}
        >
          Histórico do cliente
        </Button>
      </div>
      <dl className="grid gap-3 rounded-lg border border-border bg-card p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {cabecalho.map(([rotulo, valor]) => (
          <div key={rotulo} className="min-w-0">
            <dt className="font-semibold">{rotulo}</dt>
            <dd className="break-words">{valor ?? "—"}</dd>
          </div>
        ))}
        {ficha.observacao && (
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="font-semibold">Observações do agendamento</dt>
            <dd className="whitespace-pre-wrap break-words">
              {ficha.observacao}
            </dd>
          </div>
        )}
      </dl>
      {finalizado && (
        <p
          role="status"
          className="rounded-md border border-border bg-muted p-3 text-sm"
        >
          Atendimento finalizado.
        </p>
      )}
      {aviso && (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      )}
      <Tabs defaultValue="historico">
        <TabsList
          className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit"
          aria-label="Seções da ficha"
        >
          <TabsTrigger value="historico">Histórico</TabsTrigger>
          <TabsTrigger value="anexos">Anexos</TabsTrigger>
          <TabsTrigger value="documentos">Documentos</TabsTrigger>
          <TabsTrigger value="contratos">Contratos</TabsTrigger>
          <TabsTrigger value="procedimentos">Procedimentos</TabsTrigger>
        </TabsList>
        <TabsContent value="historico" className="space-y-3">
          {editavel && !edicao && (
            <Button
              variant="outline"
              onClick={() => {
                setEdicao(true);
                setAviso("");
              }}
            >
              <Plus aria-hidden /> Adicionar histórico
            </Button>
          )}
          {editavel && edicao && (
            <FormularioHistorico
              key={edicao === true ? "novo" : edicao.id}
              fichaId={registro.id}
              atual={edicao === true ? undefined : edicao}
              cancelar={() => setEdicao(undefined)}
              sucesso={() => {
                setEdicao(undefined);
                setAviso("Histórico salvo.");
                atualizar();
              }}
            />
          )}
          {ficha.historicos.length ? (
            <ol className="divide-y divide-border rounded-md border border-border bg-card">
              {ficha.historicos.map((item) => (
                <li key={item.id} className="flex gap-2 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <time
                      className="text-xs text-muted-foreground"
                      dateTime={item.data}
                    >
                      {formatarBR(item.data)}
                    </time>
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {item.historico}
                    </p>
                  </div>
                  {editavel && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={
                        "Editar histórico de " + formatarBR(item.data)
                      }
                      onClick={() => setEdicao(item)}
                    >
                      <Pencil aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            !edicao && ficha.fichasLegadas.length === 0 && <EmptyState title="Nenhuma entrada de histórico" />
          )}
          <FichasLegadas fichas={ficha.fichasLegadas} />
        </TabsContent>
        <TabsContent value="anexos">
          <Anexos
            ficha={ficha}
            editar={editavel}
            excluir={acoes.excluir && !finalizado}
            atualizar={atualizar}
            remover={(id, nome) => pedir({ acao: "excluir", id, nome })}
          />
        </TabsContent>
        <TabsContent value="documentos">
          <DocumentosFicha
            ficha={ficha}
            editar={editavel}
            invalidar={editavel && acoes.invalidarDocumento}
            atualizado={versaoDocumentos}
            pedirInvalidacao={(id) => pedir({ acao: "invalidar", id })}
          />
        </TabsContent>
        <TabsContent value="contratos">
          <ContratosFicha
            ficha={ficha}
            editar={editavel}
            atualizar={atualizar}
          />
        </TabsContent>
        <TabsContent value="procedimentos">
          {ficha.procedimentos.length ? (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Procedimento</TableHead>
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ficha.procedimentos.map(({ item, nome }) => (
                    <TableRow key={item.id}>
                      <TableCell>{nome}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.quantidade.replace(".", ",")}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {Money.of(item.valor).toFormatoBR()}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {Money.of(item.valorTotal).toFormatoBR()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="border-t border-border p-2 text-right text-sm font-semibold tabular-nums">
                Total {Money.of(registro.valorTotal).toFormatoBR()}
              </p>
            </div>
          ) : !ficha.procedimentosHistoricos.length && (
            <EmptyState title="Nenhum procedimento" />
          )}
          <ProcedimentosHistoricos
            itens={ficha.procedimentosHistoricos}
            rotulo="Procedimentos históricos da ficha"
          />
        </TabsContent>
      </Tabs>
      <p className="text-xs text-muted-foreground">
        Criado em {dataHora(registro.criadoEm)}
        {registro.atualizadoEm
          ? " · Atualizado em " + dataHora(registro.atualizadoEm)
          : ""}
      </p>
      {confirmacao && (
        <AlertDialog
          open
          onOpenChange={(aberto) => {
            if (!aberto && !pendente) setConfirmacao(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogTitle>{titulos[confirmacao.acao]}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmacao.acao === "finalizar"
                ? "A ficha ficará disponível para leitura. Um Admin ou Sócio poderá reabri-la."
                : confirmacao.acao === "reabrir"
                  ? "A ficha voltará a aceitar alterações."
                  : confirmacao.acao === "invalidar"
                    ? "O documento será marcado como invalidado."
                    : "O anexo “" +
                      confirmacao.nome +
                      "” será removido desta ficha."}
            </AlertDialogDescription>
            {erro && (
              <p role="alert" className="text-sm text-destructive">
                {erro}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <AlertDialogCancel disabled={pendente}>
                Cancelar
              </AlertDialogCancel>
              <Button
                disabled={pendente}
                variant={
                  confirmacao.acao === "excluir" ||
                  confirmacao.acao === "invalidar"
                    ? "destructive"
                    : "default"
                }
                onClick={executar}
              >
                {pendente ? "Aguarde…" : acoesDoDialogo[confirmacao.acao]}
              </Button>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
