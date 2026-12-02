"use client";

import {
  cancelarFinanceiro,
  editarContaFinanceira,
  editarParcelasFinanceiras,
  estornoFinanceiro,
  novaContaFinanceira,
  quitarFinanceiro,
  quitarParcialFinanceiro,
  vencimentoFinanceiro,
} from "@curciol/shared/financeiro";
import { hojeSP } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  StatusBadge,
  StatCard,
  Input,
  Label,
} from "@curciol/ui";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import {
  campo,
  decimal,
  decimalPercentual,
  selecao,
  texto,
  FormularioFinanceiro,
  classesSelect,
  EstadoFinanceiro,
  useFinanceiro,
  type Campo,
  type OpcoesFinanceiras,
  type Registro,
  type ValoresForm,
} from "./formularios";

export const moeda = (valor: unknown) =>
  Money.of(typeof valor === "string" && valor ? valor : "0").toFormatoBR();
type Detalhe = {
  conta: Registro;
  pessoa: string;
  parcelas: Registro[];
  movimentos: Registro[];
  profissionais: { parcelaId: string; pessoaId: string; nome: string }[];
};
export type Acoes = Record<string, boolean>;
type Tipo = "receber" | "pagar";

export function ContaFormulario({
  tipo,
  url,
  opcoes,
  aoSalvar,
  registro,
}: {
  tipo: Tipo;
  url: string;
  opcoes: OpcoesFinanceiras;
  aoSalvar: () => void;
  registro?: Registro;
}) {
  const [profissionais, setProfissionais] = useState([1]);
  const editar = Boolean(registro);
  const padrao = opcoes.pagamentos.find((p) => p.codigo === "boleto")?.id;
  const tipoId = opcoes.tiposConta.find((t) => t.codigo === tipo)?.id;
  const ambos = opcoes.tiposConta.find((t) => t.codigo === "ambos")?.id;
  const categorias = opcoes.categorias.filter(
    (c) => c.tipoContaId === tipoId || c.tipoContaId === ambos,
  );
  const documentos = opcoes.documentos.filter(
    (d) => d.tipoContaId === tipoId || d.tipoContaId === ambos,
  );
  const iniciais: ValoresForm = {
    descricao: texto(registro?.descricao),
    categoriaContaId: texto(registro?.categoriaContaId),
    contaCaixaId: texto(registro?.contaCaixaId),
    forma: texto(registro?.tipoLancamento) || "simples",
    vencimento: hojeSP(),
    tipoPagamentoId: padrao,
    quantidade: "1",
    documentoId: tipo === "pagar" ? documentos[0]?.id : "",
    repetirAteFimDoAno: false,
    regerar: false,
  };
  const gruposProfissionais = () =>
    profissionais.flatMap((indice) => [
      selecao(
        "profissional_" + indice,
        "Profissional " + indice,
        opcoes.profissionais,
      ),
      campo(
        "percentual_" + indice,
        "Percentual do profissional " + indice,
        "percentual",
      ),
      campo("valor_" + indice, "Valor do profissional " + indice, "moeda"),
    ]);
  function campos(v: ValoresForm) {
    const comuns = [
      { ...campo("descricao", "Descrição"), largura: 2 },
      selecao("categoriaContaId", "Categoria", categorias),
      selecao("contaCaixaId", "Conta-caixa prevista", opcoes.caixas),
    ];
    if (editar) comuns.push(campo("regerar", "Regerar parcelas", "simnao"));
    else
      comuns.push(
        selecao(
          "pessoaId",
          tipo === "receber" ? "Cliente" : "Pessoa",
          opcoes.pessoas,
        ),
        selecao("documentoId", "Tipo de documento", documentos),
      );
    if (
      !editar &&
      documentos.find((d) => d.id === v.documentoId)?.geraCodigo === false
    )
      comuns.push(campo("numeroDocumento", "Número do documento"));
    if (editar && !v.regerar) return comuns;
    return [
      ...comuns,
      selecao("forma", "Forma de lançamento", [
        { id: "simples", nome: "Simples" },
        { id: "parcelada", nome: "Parcelada" },
        { id: "recorrente", nome: "Recorrente" },
      ]),
      campo(
        v.forma === "parcelada" ? "total" : "valor",
        v.forma === "parcelada"
          ? "Valor total"
          : v.forma === "recorrente"
            ? "Valor mensal"
            : "Valor",
        "moeda",
      ),
      ...(v.forma === "simples"
        ? []
        : [
            campo(
              "quantidade",
              v.forma === "recorrente"
                ? "Total de repetições"
                : "Quantidade de parcelas",
              "inteiro",
            ),
          ]),
      campo("vencimento", "Primeiro vencimento", "data"),
      selecao("tipoPagamentoId", "Tipo de pagamento", opcoes.pagamentos),
      ...(v.forma === "simples" && !editar
        ? [campo("repetirAteFimDoAno", "Repetir até o fim do ano", "simnao")]
        : []),
      ...(tipo === "receber" ? gruposProfissionais() : []),
    ];
  }
  const montar = (v: ValoresForm) => {
    const dados: Record<string, unknown> = {
      descricao: v.descricao,
      categoriaContaId: v.categoriaContaId,
      contaCaixaId: v.contaCaixaId || null,
    };
    if (!editar)
      Object.assign(dados, {
        tipo,
        pessoaId: v.pessoaId,
        tipoDocumentoFinanceiroId: v.documentoId || undefined,
        numeroDocumento: v.numeroDocumento || undefined,
      });
    if (editar && !v.regerar) return dados;
    const base = {
      vencimento: v.vencimento || undefined,
      tipoPagamentoId: v.tipoPagamentoId || undefined,
    };
    dados.plano =
      v.forma === "parcelada"
        ? {
            ...base,
            forma: "parcelada",
            total: decimal(v.total),
            quantidade: Number(v.quantidade),
          }
        : v.forma === "recorrente"
          ? {
              ...base,
              forma: "recorrente",
              valor: decimal(v.valor),
              quantidade: Number(v.quantidade),
            }
          : {
              ...base,
              forma: "simples",
              valor: decimal(v.valor),
              repetirAteFimDoAno: !editar && v.repetirAteFimDoAno === true,
            };
    if (tipo === "receber")
      dados.profissionais = profissionais
        .filter((i) => v["profissional_" + i])
        .map((i) => ({
          pessoaId: v["profissional_" + i],
          percentual: decimalPercentual(v["percentual_" + i]),
          valor: decimal(v["valor_" + i]),
        }));
    return dados;
  };
  return (
    <FormularioFinanceiro
      campos={campos}
      iniciais={iniciais}
      montar={montar}
      schema={editar ? editarContaFinanceira : novaContaFinanceira}
      url={url}
      textoAcao="Salvar conta"
      aoSalvar={aoSalvar}
      extras={
        tipo === "receber" && !editar ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setProfissionais((atual) => [...atual, (atual.at(-1) ?? 0) + 1])
              }
            >
              <Plus aria-hidden="true" /> Adicionar profissional
            </Button>
            {profissionais.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setProfissionais((atual) => atual.slice(0, -1))}
              >
                Remover último profissional
              </Button>
            )}
          </div>
        ) : undefined
      }
    />
  );
}

type AcaoConta = {
  nome:
    | "quitar"
    | "quitar-parcial"
    | "desquitar"
    | "vencimento"
    | "cancelar"
    | "excluir"
    | "editar-parcelas"
    | "editar";
  parcela?: Registro;
  movimento?: Registro;
};
const titulos = {
  quitar: "Quitação da parcela",
  "quitar-parcial": "Quitação parcial",
  desquitar: "Estornar baixa",
  vencimento: "Alterar vencimento",
  cancelar: "Cancelar parcelas abertas",
  excluir: "Excluir conta",
  "editar-parcelas": "Editar parcelas em aberto",
  editar: "Editar conta",
};

function AcaoBaixa({
  acao,
  detalhe,
  opcoes,
  url,
  aoSalvar,
}: {
  acao: AcaoConta;
  detalhe: Detalhe;
  opcoes: OpcoesFinanceiras;
  url: string;
  aoSalvar: () => void;
}) {
  const p = acao.parcela!;
  const parcial = acao.nome === "quitar-parcial";
  const profissionais = detalhe.profissionais.filter(
    (d) => d.parcelaId === p.id,
  );
  function campos(v: ValoresForm) {
    return [
      selecao("contaCaixaId", "Conta-caixa", opcoes.caixas),
      selecao("tipoPagamentoId", "Tipo de pagamento", opcoes.pagamentos),
      campo("dataBaixa", "Data da baixa", "data"),
      campo("compensado", "Compensado", "simnao"),
      ...(parcial
        ? [campo("valor", "Valor pago", "moeda")]
        : [campo("acrescimo", "Acréscimo", "moeda")]),
      campo("desconto", "Desconto", "moeda"),
      ...(v.compensado
        ? [campo("caixaDataCompensacao", "Data da compensação", "data")]
        : []),
      ...(opcoes.pagamentos.find((pag) => pag.id === v.tipoPagamentoId)
        ?.codigo === "cheque"
        ? [
            campo("chequeNumero", "Número do cheque"),
            selecao("chequeBancoId", "Banco do cheque", opcoes.bancos),
          ]
        : []),
      ...(profissionais.length > 1 &&
      (decimal(v.desconto) || decimal(v.acrescimo))
        ? [
            selecao("rateio", "Distribuição do ajuste", [
              { id: "proporcional", nome: "Proporcional" },
              { id: "profissional", nome: "Um profissional" },
            ]),
            ...(v.rateio === "profissional"
              ? [
                  selecao(
                    "profissional",
                    "Profissional do ajuste",
                    profissionais.map((d) => ({
                      id: d.pessoaId,
                      nome: d.nome,
                    })),
                  ),
                ]
              : []),
          ]
        : []),
      campo("historico", "Histórico", "texto-longo"),
    ];
  }
  const montar = (v: ValoresForm) => ({
    parcelaId: p.id,
    contaCaixaId: v.contaCaixaId,
    tipoPagamentoId: v.tipoPagamentoId,
    dataBaixa: v.dataBaixa,
    compensado: v.compensado === true,
    caixaDataCompensacao: v.compensado
      ? v.caixaDataCompensacao || undefined
      : undefined,
    chequeNumero: v.chequeNumero || undefined,
    chequeBancoId: v.chequeBancoId || undefined,
    historico: v.historico || undefined,
    desconto: decimal(v.desconto) || undefined,
    ...(parcial
      ? { valor: decimal(v.valor) }
      : { acrescimo: decimal(v.acrescimo) || undefined }),
    distribuicao:
      v.rateio === "proporcional"
        ? { modo: "proporcional" }
        : v.rateio === "profissional"
          ? { modo: "profissional", pessoaId: v.profissional }
          : undefined,
  });
  return (
    <FormularioFinanceiro
      campos={campos}
      montar={montar}
      schema={parcial ? quitarParcialFinanceiro : quitarFinanceiro}
      iniciais={{
        contaCaixaId: texto(detalhe.conta.contaCaixaId),
        tipoPagamentoId: texto(p.tipoPagamentoId),
        dataBaixa: hojeSP(),
        compensado: false,
      }}
      textoAcao="Confirmar baixa"
      url={url}
      aoSalvar={aoSalvar}
    />
  );
}

function GradeParcelas({
  parcelas,
  pagamentos,
  url,
  aoSalvar,
}: {
  parcelas: Registro[];
  pagamentos: OpcoesFinanceiras["pagamentos"];
  url: string;
  aoSalvar: () => void;
}) {
  const [linhas, setLinhas] = useState(
    parcelas
      .filter((p) => !p.canceladoEm && !p.dtPagamento)
      .map((p) => ({
        chave: p.id,
        id: p.id as string | undefined,
        valor: texto(p.valor),
        vencimento: texto(p.dtVencimento),
        tipoPagamentoId: texto(p.tipoPagamentoId),
      })),
  );
  const atualizar = (
    indice: number,
    campo: "valor" | "vencimento" | "tipoPagamentoId",
    valor: string,
  ) =>
    setLinhas((atual) =>
      atual.map((linha, i) =>
        i === indice ? { ...linha, [campo]: valor } : linha,
      ),
    );
  const extras = (
    <div className="space-y-2">
      {linhas.map((p, i) => (
        <fieldset
          key={p.chave}
          className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
        >
          <legend className="px-1 text-sm font-semibold">
            Parcela {i + 1}
          </legend>
          <Label>
            Valor
            <Input
              value={p.valor}
              inputMode="decimal"
              onChange={(e) => atualizar(i, "valor", e.target.value)}
            />
          </Label>
          <Label>
            Vencimento
            <Input
              type="date"
              value={p.vencimento}
              onChange={(e) => atualizar(i, "vencimento", e.target.value)}
            />
          </Label>
          <Label>
            Tipo de pagamento
            <select
              className={classesSelect}
              value={p.tipoPagamentoId}
              onChange={(e) => atualizar(i, "tipoPagamentoId", e.target.value)}
            >
              <option value="">Selecione</option>
              {pagamentos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nome}
                </option>
              ))}
            </select>
          </Label>
          <Button
            type="button"
            variant="ghost"
            aria-label={"Remover parcela " + (i + 1)}
            onClick={() =>
              setLinhas((atual) => atual.filter((_, index) => index !== i))
            }
          >
            <X aria-hidden="true" /> Remover
          </Button>
        </fieldset>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          setLinhas((atual) => [
            ...atual,
            {
              chave: crypto.randomUUID(),
              id: undefined,
              valor: "",
              vencimento: hojeSP(),
              tipoPagamentoId: "",
            },
          ])
        }
      >
        <Plus aria-hidden="true" /> Adicionar parcela
      </Button>
    </div>
  );
  return (
    <FormularioFinanceiro
      campos={[]}
      schema={editarParcelasFinanceiras}
      extras={extras}
      url={url}
      textoAcao="Salvar parcelas"
      aoSalvar={aoSalvar}
      montar={() => ({
        parcelas: linhas.map(({ chave: _, ...p }) => ({
          ...p,
          valor: decimal(p.valor),
        })),
      })}
    />
  );
}

export function ContaDetalhes({
  url,
  opcoes,
  acoes: permissoes,
  tipo,
  aoAtualizar,
}: {
  url: string;
  opcoes: OpcoesFinanceiras;
  acoes: Acoes;
  tipo: Tipo;
  aoAtualizar: () => void;
}) {
  const [versao, setVersao] = useState(0);
  const [acao, setAcao] = useState<AcaoConta>();
  const [mensagem, setMensagem] = useState("");
  const { dados, erro, carregando, tentarNovamente } = useFinanceiro<Detalhe>(
    url,
    versao,
  );
  const acoes: Acoes = dados?.conta.historica === true ? {} : permissoes;
  const aoSalvar = () => {
    setAcao(undefined);
    setMensagem("Conta atualizada.");
    setVersao((n) => n + 1);
    aoAtualizar();
  };
  return (
    <EstadoFinanceiro
      erro={erro}
      carregar={carregando && !dados}
      tentar={tentarNovamente}
    >
      {dados && (
        <div className="space-y-4 pt-4">
          <div>
            <h3 className="text-lg font-semibold">{dados.conta.descricao}</h3>
            <p className="text-sm text-muted-foreground">
              {dados.pessoa} · Documento {dados.conta.numeroDocumento || "—"}
            </p>
            {dados.conta.historica === true && (
              <p className="mt-1 text-sm text-muted-foreground">
                Conta histórica disponível para consulta.
              </p>
            )}
          </div>
          <StatCard
            label="Total da conta"
            value={moeda(dados.conta.totalConta)}
          />
          <p role="status" className="text-sm text-muted-foreground">
            {mensagem}
          </p>
          <div className="flex flex-wrap gap-2">
            {acoes.editar &&
              !dados.conta.quitada &&
              !dados.conta.canceladoEm && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setAcao({ nome: "editar" })}
                  >
                    Editar conta
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setAcao({ nome: "editar-parcelas" })}
                  >
                    Editar parcelas
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setAcao({ nome: "cancelar" })}
                  >
                    Cancelar parcelas
                  </Button>
                </>
              )}
            {acoes.excluir && !dados.conta.canceladoEm && (
              <Button
                variant="outline"
                onClick={() => setAcao({ nome: "excluir" })}
              >
                Excluir conta
              </Button>
            )}
          </div>
          {!dados.parcelas.length && <EmptyState title="Nenhuma parcela" />}
          {dados.parcelas.map((p) => {
            const aberta = !p.canceladoEm && !p.dtPagamento;
            const pendente = aberta && p.saldo !== null;
            return (
              <section
                key={p.id}
                className="space-y-2 rounded-lg border border-border bg-card p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Parcela {p.parcela}</h3>
                  <StatusBadge
                    status={
                      p.canceladoEm
                        ? "default"
                        : p.dtPagamento
                          ? "success"
                          : pendente
                            ? "warning"
                            : "info"
                    }
                    label={
                      p.canceladoEm
                        ? "Cancelada"
                        : p.dtPagamento
                          ? "Quitada"
                          : pendente
                            ? "Parcial"
                            : "Aberta"
                    }
                  />
                </div>
                <div className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                  <span>
                    Vencimento{" "}
                    {texto(p.dtVencimento).split("-").reverse().join("/")}
                  </span>
                  <span>Valor {moeda(p.valorTotal)}</span>
                  {pendente && (
                    <span>
                      Saldo{" "}
                      <strong className="text-foreground">
                        {moeda(p.saldo)}
                      </strong>
                    </span>
                  )}
                </div>
                {p.motivoCancelamento && (
                  <p className="text-sm">{p.motivoCancelamento}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {aberta && acoes.quitar && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => setAcao({ nome: "quitar", parcela: p })}
                        aria-label={"Quitar parcela " + p.parcela}
                      >
                        Quitar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setAcao({ nome: "quitar-parcial", parcela: p })
                        }
                        aria-label={"Quitar parcialmente parcela " + p.parcela}
                      >
                        Quitar parcialmente
                      </Button>
                    </>
                  )}
                  {aberta && acoes.editar && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setAcao({ nome: "vencimento", parcela: p })
                      }
                    >
                      Alterar vencimento
                    </Button>
                  )}
                  {p.dtPagamento && acoes.desquitar && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAcao({ nome: "desquitar", parcela: p })}
                    >
                      Estornar baixa
                    </Button>
                  )}
                </div>
                {pendente &&
                  acoes.desquitar &&
                  dados.movimentos
                    .filter(
                      (m) =>
                        m.lancamentoId === p.id &&
                        !m.canceladoEm &&
                        !m.estornoDeId,
                    )
                    .map((m) => (
                      <Button
                        key={m.id}
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setAcao({
                            nome: "desquitar",
                            parcela: p,
                            movimento: m,
                          })
                        }
                      >
                        Estornar parcial{" "}
                        {moeda(
                          tipo === "receber" ? m.entradaValor : m.saidaValor,
                        )}
                      </Button>
                    ))}
              </section>
            );
          })}
          <Dialog
            open={Boolean(acao)}
            onOpenChange={(aberto) => {
              if (!aberto) setAcao(undefined);
            }}
          >
            {acao && (
              <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                  <DialogTitle>{titulos[acao.nome]}</DialogTitle>
                  <DialogDescription>{dados.conta.descricao}</DialogDescription>
                </DialogHeader>
                {acao.nome === "quitar" || acao.nome === "quitar-parcial" ? (
                  <AcaoBaixa
                    acao={acao}
                    detalhe={dados}
                    opcoes={opcoes}
                    url={url + "/" + acao.nome}
                    aoSalvar={aoSalvar}
                  />
                ) : acao.nome === "editar" ? (
                  <ContaFormulario
                    tipo={tipo}
                    registro={dados.conta}
                    opcoes={opcoes}
                    url={url}
                    aoSalvar={aoSalvar}
                  />
                ) : acao.nome === "editar-parcelas" ? (
                  <GradeParcelas
                    parcelas={dados.parcelas}
                    pagamentos={opcoes.pagamentos}
                    url={url + "/editar-parcelas"}
                    aoSalvar={aoSalvar}
                  />
                ) : (
                  <FormularioFinanceiro
                    campos={
                      acao.nome === "vencimento"
                        ? [campo("vencimento", "Vencimento", "data")]
                        : [campo("motivo", "Motivo", "texto-longo")]
                    }
                    schema={
                      acao.nome === "vencimento"
                        ? vencimentoFinanceiro
                        : acao.nome === "desquitar"
                          ? estornoFinanceiro
                          : cancelarFinanceiro
                    }
                    iniciais={{ vencimento: texto(acao.parcela?.dtVencimento) }}
                    montar={(v) =>
                      acao.nome === "vencimento"
                        ? {
                            parcelaId: acao.parcela?.id,
                            vencimento: v.vencimento,
                          }
                        : acao.nome === "desquitar"
                          ? {
                              parcelaId: acao.parcela?.id,
                              movimentoId: acao.movimento?.id,
                              motivo: v.motivo,
                            }
                          : { motivo: v.motivo }
                    }
                    textoAcao="Confirmar"
                    url={url + "/" + acao.nome}
                    aoSalvar={aoSalvar}
                  />
                )}
              </DialogContent>
            )}
          </Dialog>
        </div>
      )}
    </EstadoFinanceiro>
  );
}
