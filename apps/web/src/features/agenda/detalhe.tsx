"use client";

import { gerarFinanceiroAgenda } from "@curciol/shared/agenda";
import { dataISOEmSP } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@curciol/ui";
import { resolverAgenda } from "./resolver";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import {
  classeSelect,
  dataHoraBR,
  EstadoAgenda,
  postAgenda,
  useAgenda,
  type Detalhe,
  type Opcao,
} from "./dados";
import { DivisaoParceria } from "./divisao";
import { MensagensAgendamento } from "../apchat/mensagens";
import { EmailsAgendamento } from "../email/agendamento";

type DadosFinanceiros = {
  ficha: { contaReceberId: string; valor: string } | null;
  conta: {
    id: string;
    quitada: boolean;
    numeroDocumento: string | null;
  } | null;
  parceriaLevantamentoId: string | null;
  valorProcedimentos: string;
  parcerias: Opcao[];
  participantes: {
    pessoaId: string;
    percentual: string | null;
    recebeResiduo: boolean;
  }[];
  cadastros: {
    caixas: Opcao[];
    pagamentos: (Opcao & { codigo: string })[];
    categorias: (Opcao & { tipoContaId: string })[];
    documentos: (Opcao & { codigo: string; tipoContaId: string })[];
    tiposConta: (Opcao & { codigo: string })[];
    bancos: Opcao[];
  };
};
type CamposFinanceiros = z.input<typeof gerarFinanceiroAgenda>;
type Transicao =
  | "confirmar"
  | "cancelar"
  | "cancelar_confirmacao"
  | "nao_compareceu"
  | "iniciar";
const rotulos: Record<Transicao, string> = {
  confirmar: "Confirmar",
  cancelar: "Cancelar agendamento",
  cancelar_confirmacao: "Cancelar confirmação",
  nao_compareceu: "Não compareceu",
  iniciar: "Iniciar atendimento",
};
export type AcoesAgenda = {
  criar: boolean;
  editar: boolean;
  excluir: boolean;
  verFinanceiro: boolean;
  gerarFinanceiro: boolean;
  desfazerFinanceiro: boolean;
  verContas: boolean;
  exportar: boolean;
  verClientes: boolean;
  criarCliente: boolean;
  editarCliente: boolean;
};

function CampoOpcao({
  nome,
  itens,
  campo,
}: {
  nome: string;
  itens: Opcao[];
  campo: ReturnType<ReturnType<typeof useForm<CamposFinanceiros>>["register"]>;
}) {
  return (
    <Label className="grid gap-1">
      {nome}
      <select className={classeSelect} {...campo}>
        <option value="">Selecione</option>
        {itens.map((item) => (
          <option key={item.id} value={item.id}>
            {item.nome}
          </option>
        ))}
      </select>
    </Label>
  );
}

function FormGerar({
  id,
  agendaId,
  dados,
  aoSalvar,
  fechar,
}: {
  id: string;
  agendaId: string;
  dados: DadosFinanceiros;
  aoSalvar: () => void;
  fechar: () => void;
}) {
  const { cadastros } = dados;
  const tipos = new Set(
    cadastros.tiposConta
      .filter(({ codigo }) => codigo !== "pagar")
      .map(({ id }) => id),
  );
  const categorias = cadastros.categorias.filter((p) =>
    tipos.has(p.tipoContaId),
  );
  const documentos = cadastros.documentos.filter((p) =>
    tipos.has(p.tipoContaId),
  );
  const [erro, setErro] = useState("");
  const form = useForm<CamposFinanceiros>({
    resolver: resolverAgenda(gerarFinanceiroAgenda),
    defaultValues: {
      valor: dados.valorProcedimentos,
      vencimento: dataISOEmSP(new Date()),
      quitacao: "N",
      categoriaContaId:
        categorias.find((p) => p.nome === "Recebimentos de agendamentos")?.id ??
        "",
      tipoDocumentoFinanceiroId:
        documentos.find((p) => p.codigo === "ATD")?.id ?? "",
    },
  });
  const pagamentoId = useWatch({
    control: form.control,
    name: "tipoPagamentoId",
  });
  const quitacao = useWatch({ control: form.control, name: "quitacao" });
  const parceria = useWatch({
    control: form.control,
    name: "parceriaLevantamentoId",
  });
  const valor = useWatch({ control: form.control, name: "valor" });
  const cheque =
    quitacao !== "N" &&
    cadastros.pagamentos.some(
      (p) => p.id === pagamentoId && p.codigo === "cheque",
    );
  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Gerar financeiro</DialogTitle>
          <DialogDescription>
            Configure a conta a receber deste agendamento.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          noValidate
          onSubmit={form.handleSubmit(
            async (valor) => {
              setErro("");
              try {
                await postAgenda("agendamentos/" + id + "/financeiro", valor);
                aoSalvar();
              } catch (falha) {
                setErro(
                  falha instanceof Error
                    ? falha.message
                    : "Não foi possível gerar o financeiro.",
                );
              }
            },
            () => setErro("Revise os dados do financeiro."),
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Label className="grid gap-1">
              Valor
              <Input inputMode="decimal" {...form.register("valor")} />
            </Label>
            {!dados.parceriaLevantamentoId && (
              <CampoOpcao
                nome="Parceria de repasse"
                itens={dados.parcerias}
                campo={form.register("parceriaLevantamentoId")}
              />
            )}
            <CampoOpcao
              nome="Conta-caixa"
              itens={cadastros.caixas}
              campo={form.register("contaCaixaId")}
            />
            <CampoOpcao
              nome="Forma de pagamento"
              itens={cadastros.pagamentos}
              campo={form.register("tipoPagamentoId")}
            />
            <CampoOpcao
              nome="Categoria"
              itens={categorias}
              campo={form.register("categoriaContaId")}
            />
            <CampoOpcao
              nome="Documento"
              itens={documentos}
              campo={form.register("tipoDocumentoFinanceiroId")}
            />
            <Label className="grid gap-1">
              Vencimento
              <Input type="date" {...form.register("vencimento")} />
            </Label>
            <Label className="grid gap-1">
              Valor já quitado?
              <select className={classeSelect} {...form.register("quitacao")}>
                <option value="N">Não, ainda a quitar</option>
                <option value="S">Sim, já quitado</option>
                <option value="C">Sim, já quitado e compensado</option>
              </select>
            </Label>
            {cheque && (
              <>
                <Label className="grid gap-1">
                  Número do cheque
                  <Input {...form.register("chequeNumero")} />
                </Label>
                <CampoOpcao
                  nome="Banco do cheque"
                  itens={cadastros.bancos}
                  campo={form.register("chequeBancoId")}
                />
              </>
            )}
          </div>
          <DivisaoParceria
            agendaId={agendaId}
            parceriaId={dados.parceriaLevantamentoId ?? parceria}
            valor={valor}
          />
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" disabled={form.formState.isSubmitting}>
              Gerar financeiro
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PainelFinanceiro({
  id,
  agendaId,
  consulta,
  acoes,
  atualizar,
}: {
  id: string;
  agendaId: string;
  consulta: ReturnType<typeof useAgenda<DadosFinanceiros>>;
  acoes: AcoesAgenda;
  atualizar: () => void;
}) {
  const [gerar, setGerar] = useState(false);
  const [desfazer, setDesfazer] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState("");
  return (
    <EstadoAgenda consulta={consulta}>
      {(dados) => (
        <div className="space-y-3">
          <p>
            <strong>Valor</strong>{" "}
            {Money.of(
              dados.ficha?.valor ?? dados.valorProcedimentos,
            ).toFormatoBR()}
          </p>
          <p>
            <strong>Parceria</strong>{" "}
            {dados.parcerias.find((p) => p.id === dados.parceriaLevantamentoId)
              ?.nome ?? "—"}
          </p>
          {dados.ficha ? (
            <div className="space-y-2">
              <p>
                Conta a receber nº{" "}
                {dados.conta?.numeroDocumento ?? dados.ficha.contaReceberId} ·{" "}
                {dados.conta?.quitada ? "Recebida" : "Em aberto"}
              </p>
              <div className="flex flex-wrap gap-2">
                {acoes.verContas && (
                  <Button asChild variant="outline">
                    <a
                      href={
                        "/financeiro/contas-a-receber?contaId=" +
                        dados.ficha.contaReceberId
                      }
                    >
                      Ver conta a receber
                    </a>
                  </Button>
                )}
                {acoes.desfazerFinanceiro && (
                  <Button variant="outline" onClick={() => setDesfazer(true)}>
                    Desfazer financeiro
                  </Button>
                )}
              </div>
            </div>
          ) : (
            acoes.gerarFinanceiro && (
              <Button onClick={() => setGerar(true)}>Gerar financeiro</Button>
            )
          )}
          {gerar && (
            <FormGerar
              id={id}
              agendaId={agendaId}
              dados={dados}
              fechar={() => setGerar(false)}
              aoSalvar={() => {
                setGerar(false);
                atualizar();
              }}
            />
          )}
          {desfazer && (
            <Dialog
              open
              onOpenChange={(aberto) => {
                if (!aberto) setDesfazer(false);
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Desfazer financeiro</DialogTitle>
                  <DialogDescription>
                    A conta a receber será cancelada se estiver em aberto.
                  </DialogDescription>
                </DialogHeader>
                {erro && (
                  <p role="alert" className="text-destructive">
                    {erro}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setDesfazer(false)}>
                    Voltar
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={pendente}
                    onClick={async () => {
                      setPendente(true);
                      setErro("");
                      try {
                        await postAgenda(
                          "agendamentos/" + id + "/financeiro/desfazer",
                          {},
                        );
                        setDesfazer(false);
                        atualizar();
                      } catch (falha) {
                        setErro(
                          falha instanceof Error
                            ? falha.message
                            : "Não foi possível desfazer.",
                        );
                      } finally {
                        setPendente(false);
                      }
                    }}
                  >
                    Desfazer financeiro
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>
      )}
    </EstadoAgenda>
  );
}

function moedaHistorica(valor: string | null) {
  if (valor === null) return "Ausente";
  return /^-?\d+(\.\d{1,2})?$/.test(valor)
    ? Money.of(valor).toFormatoBR()
    : valor;
}

export function DetalheAgendamento({
  dado,
  acoes,
  versao,
  atualizar,
  editar,
  abrirCliente,
}: {
  dado: Detalhe;
  acoes: AcoesAgenda;
  versao: number;
  atualizar: () => void;
  editar: (financeiroGerado: boolean) => void;
  abrirCliente: (id: string) => void;
}) {
  const id = dado.registro.id;
  const [acao, setAcao] = useState<Transicao>();
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [pendente, setPendente] = useState(false);
  const consulta = useAgenda<DadosFinanceiros>(
    acoes.verFinanceiro ? "agendamentos/" + id + "/financeiro" : undefined,
    versao,
  );
  const transicoes: Transicao[] =
    dado.estado === "agendado"
      ? ["confirmar", "cancelar"]
      : dado.estado === "confirmado"
        ? ["cancelar_confirmacao", "nao_compareceu", "iniciar"]
        : [];
  const transicoesVisiveis = transicoes.filter(
    (botao) => botao !== "iniciar" || dado.podeManipularAtendimento,
  );
  return (
    <div className="space-y-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{dado.cliente}</h3>
        <div className="flex flex-wrap gap-2">
          {acoes.verClientes && (
            <Button
              variant="outline"
              onClick={() => abrirCliente(dado.registro.clienteId)}
            >
              Visualizar cliente
            </Button>
          )}
          {acoes.editar && dado.podeEditarAgenda && (
            <Button
              variant="outline"
              onClick={() => editar(dado.financeiroGerado)}
            >
              Editar
            </Button>
          )}
        </div>
      </div>
      <Tabs defaultValue="atendimento">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="atendimento">Atendimento</TabsTrigger>
          <TabsTrigger value="procedimentos">Procedimentos</TabsTrigger>
          {acoes.verFinanceiro && (
            <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          )}
          <TabsTrigger value="historico">Histórico</TabsTrigger>
          {dado.registro.escritorioId && <TabsTrigger value="mensagens">WhatsApp</TabsTrigger>}
            {dado.registro.escritorioId && <TabsTrigger value="email">E-mails</TabsTrigger>}
        </TabsList>
        <TabsContent value="atendimento" className="space-y-3">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="font-semibold">Agenda</dt>
              <dd>{dado.agenda}</dd>
            </div>
            <div>
              <dt className="font-semibold">Estado</dt>
              <dd>
                <StatusBadge
                  status={dado.estado === "confirmado" ? "success" : "default"}
                  label={dado.situacao}
                />
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Início</dt>
              <dd>{dataHoraBR(dado.registro.dtInicial)}</dd>
            </div>
            <div>
              <dt className="font-semibold">Fim</dt>
              <dd>{dataHoraBR(dado.registro.dtFinal)}</dd>
            </div>
            <div>
              <dt className="font-semibold">Profissional</dt>
              <dd>{dado.profissional}</dd>
            </div>
            <div>
              <dt className="font-semibold">Especialidade</dt>
              <dd>{dado.especialidade ?? "—"}</dd>
            </div>
            <div>
              <dt className="font-semibold">Cliente</dt>
              <dd>
                {dado.cliente}
                {dado.telefone ? " · " + dado.telefone : ""}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Atendimento</dt>
              <dd>{dado.registro.online ? "Online" : "Presencial"}</dd>
            </div>
          </dl>
          {dado.registro.observacao && (
            <p className="whitespace-pre-wrap text-sm">
              {dado.registro.observacao}
            </p>
          )}
          {dado.registro.linkReuniao?.startsWith("https://") && (
            <Button asChild variant="outline">
              <a
                href={dado.registro.linkReuniao}
                target="_blank"
                rel="noreferrer"
              >
                Abrir reunião
              </a>
            </Button>
          )}
          {dado.estado === "confirmado" &&
            dado.pendenciasCadastro.length > 0 && (
              <p role="status" className="text-sm text-muted-foreground">
                Cadastro incompleto.{" "}
                {new Intl.ListFormat("pt-BR").format(dado.pendenciasCadastro)}.
              </p>
            )}
          {dado.estado === "confirmado" &&
            dado.pendenciasCadastro.length > 0 &&
            acoes.verClientes &&
            acoes.editarCliente && (
              <Button
                variant="outline"
                onClick={() => abrirCliente(dado.registro.clienteId)}
              >
                Completar cadastro
              </Button>
            )}
          {acoes.editar && dado.podeEditarAgenda && transicoesVisiveis.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {transicoesVisiveis.map((botao) => (
                <Button
                  key={botao}
                  variant="outline"
                  disabled={
                    botao === "iniciar" && dado.pendenciasCadastro.length > 0
                  }
                  onClick={() => {
                    setAcao(botao);
                    setObservacao("");
                    setErro("");
                  }}
                >
                  {rotulos[botao]}
                </Button>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="procedimentos">
          {dado.procedimentos.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Procedimento</TableHead>
                  <TableHead>Quantidade</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dado.procedimentos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.nome}</TableCell>
                    <TableCell>{p.quantidade}</TableCell>
                    <TableCell>{Money.of(p.valor).toFormatoBR()}</TableCell>
                    <TableCell>{Money.of(p.total).toFormatoBR()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : !dado.procedimentosHistoricos.length && (
            <p className="text-muted-foreground">
              Nenhum procedimento cadastrado.
            </p>
          )}
          {dado.procedimentosHistoricos.length > 0 && (
            <details className="mt-3 rounded-lg border border-border bg-card p-2 sm:p-3">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
                Procedimentos históricos
              </summary>
              <div className="overflow-x-auto">
                <Table
                  aria-label="Procedimentos históricos da reserva"
                  className="[&_td]:px-1 [&_th]:px-1 sm:[&_td]:px-2 sm:[&_th]:px-2"
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead>Procedimento</TableHead>
                      <TableHead className="text-right">Quantidade</TableHead>
                      <TableHead className="text-right" aria-label="Valor unitário original">Valor</TableHead>
                      <TableHead className="text-right" aria-label="Total original">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dado.procedimentosHistoricos.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{p.nome}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.quantidade ?? "Ausente"}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{moedaHistorica(p.valor)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{moedaHistorica(p.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          )}
        </TabsContent>
        {acoes.verFinanceiro && (
          <TabsContent value="financeiro">
            <PainelFinanceiro
              id={id}
              agendaId={dado.registro.agendaId}
              consulta={consulta}
              acoes={acoes}
              atualizar={atualizar}
            />
          </TabsContent>
        )}
        <TabsContent value="historico">
          <ul className="divide-y divide-border">
            {dado.historico.map((h, i) => (
              <li key={h.data + i} className="py-2 text-sm">
                <strong>
                  {h.evento === "CONFIRMACAO_CANCELADA"
                    ? "Confirmação cancelada"
                    : h.estado}
                </strong>
                <p>
                  {h.usuario ?? "Automático"} · {dataHoraBR(h.data)}
                </p>
                {h.observacao && <p>{h.observacao}</p>}
              </li>
            ))}
          </ul>
        </TabsContent>
        {dado.registro.escritorioId && <TabsContent value="mensagens">
          <MensagensAgendamento key={id} escritorioId={dado.registro.escritorioId} agendamentoId={id} />
        </TabsContent>}
        {dado.registro.escritorioId && <TabsContent value="email">
          <EmailsAgendamento key={"email-" + id} escritorioId={dado.registro.escritorioId} agendamentoId={id} />
        </TabsContent>}
      </Tabs>
      {acao && (
        <Dialog
          open
          onOpenChange={(aberto) => {
            if (!aberto) setAcao(undefined);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{rotulos[acao]}</DialogTitle>
              <DialogDescription>
                {dado.cliente} · {dataHoraBR(dado.registro.dtInicial)}
              </DialogDescription>
            </DialogHeader>
            <Label className="grid gap-1">
              Observação
              <Textarea
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </Label>
            {erro && (
              <p role="alert" className="text-destructive">
                {erro}
              </p>
            )}
            <div className="flex justify-end">
              <Button
                disabled={
                  pendente ||
                  (acao === "cancelar_confirmacao" && !observacao.trim())
                }
                onClick={async () => {
                  setPendente(true);
                  setErro("");
                  try {
                    await postAgenda("agendamentos/" + id + "/estado", {
                      acao,
                      observacao,
                    });
                    setAcao(undefined);
                    atualizar();
                  } catch (falha) {
                    setErro(
                      falha instanceof Error
                        ? falha.message
                        : "Não foi possível mudar o estado.",
                    );
                  } finally {
                    setPendente(false);
                  }
                }}
              >
                {rotulos[acao]}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
