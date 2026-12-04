"use client";

import {
  cancelarFinanceiro,
  catalogoFinanceiro,
  compensarFinanceiro,
  compensarLoteFinanceiro,
  configuracaoFinanceiraSchema,
  contaCaixaFinanceira,
  descompensarFinanceiro,
  desfazerLoteFinanceiro,
  editarMovimentoFinanceiro,
  novoMovimentoFinanceiro,
  quitarLoteFinanceiro,
  schemasCatalogoFinanceiro,
  type CatalogoFinanceiro,
  type RecursoFinanceiro,
} from "@curciol/shared/financeiro";
import { hojeSP } from "@curciol/shared/datas";
import {
  Button,
  EmptyState,
  StatCard,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@curciol/ui";
import { z } from "zod";
import { useEffect, useState } from "react";
import { moeda, type Acoes } from "./contas";
import {
  campo,
  decimal,
  decimalPercentual,
  formRegistro,
  selecao,
  texto,
  EstadoFinanceiro,
  FormularioFinanceiro,
  salvarFinanceiro,
  useFinanceiro,
  type Campo,
  type OpcoesFinanceiras,
  type Registro,
  type ValoresForm,
} from "./formularios";

export type AcaoLista = {
  nome:
    | "novo"
    | "detalhe"
    | "editar"
    | "inativar"
    | "entrada"
    | "saida"
    | "transferencia"
    | "lote"
    | "quitar-lote"
    | "compensar-lote"
    | "desfazer-lote"
    | "compensar"
    | "descompensar"
    | "estornar";
  id?: string;
  ids?: string[];
};

const vazio = z.strictObject({});
const rotulos: Record<string, string> = {
  novo: "Novo cadastro",
  detalhe: "Detalhes",
  editar: "Editar cadastro",
  inativar: "Inativar cadastro",
  entrada: "Nova entrada",
  saida: "Nova saída",
  transferencia: "Nova transferência",
  lote: "Ver lote",
  "quitar-lote": "Quitar selecionadas",
  "compensar-lote": "Compensar selecionadas",
  "desfazer-lote": "Desfazer último lote",
  compensar: "Compensar movimentos",
  descompensar: "Descompensar movimentos",
  estornar: "Estornar movimento",
};
export function tituloAcao(
  recurso: RecursoFinanceiro,
  nome: AcaoLista["nome"],
) {
  if (recurso === "contas-a-receber" || recurso === "contas-a-pagar")
    return nome === "novo"
      ? "Nova conta"
      : nome === "detalhe"
        ? "Detalhes da conta"
        : rotulos[nome];
  if (recurso === "contas-caixa" && nome === "novo") return "Nova conta-caixa";
  return rotulos[nome];
}

const opcoesRegra = [
  { id: "CLIENTE_E_HONORARIOS", nome: "Cliente e honorários" },
  { id: "SOMENTE_HONORARIOS", nome: "Somente honorários" },
  { id: "SOMENTE_CLIENTE", nome: "Somente cliente" },
];
function camposCatalogo(
  recurso: CatalogoFinanceiro,
  o: OpcoesFinanceiras,
): Campo[] {
  const nome = campo("nome", "Nome");
  const codigo = campo("codigo", "Código");
  const tipo = selecao("tipoContaId", "Tipo de conta", o.tiposConta);
  switch (recurso) {
    case "bancos":
      return [codigo, nome];
    case "categorias-de-conta":
      return [nome, codigo, tipo];
    case "tipos-de-pagamento":
      return [nome, codigo, campo("ativo", "Ativo", "simnao")];
    case "documentos-financeiros":
      return [
        nome,
        codigo,
        tipo,
        selecao("padraoId", "Padrão", o.padroes),
        campo("geraCodigo", "Gerar número automático", "simnao"),
      ];
    case "beneficiarios-do-credito":
      return [
        nome,
        selecao("regra", "Beneficiário", opcoesRegra),
        campo("ativo", "Ativo", "simnao"),
      ];
  }
}

export function ConfiguracaoFinanceiro({
  url,
  opcoes,
  dados,
  acoes,
  aoSalvar,
}: {
  url: string;
  opcoes: OpcoesFinanceiras;
  dados: Registro;
  acoes: Acoes;
  aoSalvar: () => void;
}) {
  const tiposPagar = new Set(
    opcoes.tiposConta
      .filter((p) => p.codigo === "pagar" || p.codigo === "ambos")
      .map((p) => p.id),
  );
  const podeEditar = Boolean(acoes.editar);
  return (
    <FormularioFinanceiro
      campos={(v) => [
        campo("pctNfPadrao", "Custo padrão de nota fiscal (%)", "percentual"),
        selecao("repasseVencimentoTipo", "Vencimento do repasse", [
          { id: "ULTIMO_DIA_MES", nome: "Último dia do mês" },
          { id: "DIAS", nome: "Número de dias" },
        ]),
        ...(v.repasseVencimentoTipo === "DIAS"
          ? [campo("repasseDiasVencimento", "Dias até o vencimento", "inteiro")]
          : []),
        selecao(
          "repasseCategoriaContaId",
          "Categoria do repasse",
          opcoes.categorias.filter((r) => tiposPagar.has(r.tipoContaId ?? "")),
        ),
        selecao(
          "repasseTipoDocumentoId",
          "Tipo de documento do repasse",
          opcoes.documentos.filter((r) => tiposPagar.has(r.tipoContaId ?? "")),
        ),
      ]}
      iniciais={formRegistro(dados)}
      montar={(v) => ({
        pctNfPadrao: decimalPercentual(v.pctNfPadrao),
        repasseVencimentoTipo: v.repasseVencimentoTipo,
        repasseDiasVencimento:
          v.repasseVencimentoTipo === "DIAS"
            ? Number(v.repasseDiasVencimento)
            : 0,
        repasseCategoriaContaId: v.repasseCategoriaContaId || null,
        repasseTipoDocumentoId: v.repasseTipoDocumentoId || null,
      })}
      schema={configuracaoFinanceiraSchema}
      textoAcao="Salvar configuração"
      url={url}
      aoSalvar={aoSalvar}
      bloquear={!podeEditar}
    />
  );
}

function CaixaFormulario({
  url,
  registro,
  opcoes,
  aoSalvar,
}: {
  url: string;
  registro?: Registro;
  opcoes: OpcoesFinanceiras;
  aoSalvar: () => void;
}) {
  const bancaria = (v: ValoresForm) =>
    opcoes.tiposCaixa.find((tipo) => tipo.id === v.tipoContaCaixaId)?.codigo ===
    "banco";
  return (
    <FormularioFinanceiro
      campos={(v) => [
        campo("nome", "Nome"),
        selecao("tipoContaCaixaId", "Tipo de conta-caixa", opcoes.tiposCaixa),
        campo("dtInicial", "Data inicial", "data"),
        campo("saldoInicial", "Saldo inicial", "moeda"),
        ...(bancaria(v)
          ? [
              selecao("bancoId", "Banco", opcoes.bancos),
              campo("codigoAgencia", "Agência"),
              campo("codigoConta", "Conta"),
              campo("descricaoAgencia", "Descrição da agência"),
            ]
          : []),
        campo("ativo", "Ativa", "simnao"),
      ]}
      iniciais={
        registro
          ? formRegistro(registro)
          : { dtInicial: hojeSP(), saldoInicial: "0,00", ativo: true }
      }
      montar={(v) => ({
        nome: v.nome,
        tipoContaCaixaId: v.tipoContaCaixaId,
        dtInicial: v.dtInicial,
        saldoInicial: decimal(v.saldoInicial),
        ativo: v.ativo === true,
        bancoId: bancaria(v) ? v.bancoId || null : null,
        codigoAgencia: v.codigoAgencia || null,
        codigoConta: v.codigoConta || null,
        descricaoAgencia: v.descricaoAgencia || null,
      })}
      schema={contaCaixaFinanceira}
      textoAcao="Salvar conta-caixa"
      url={url}
      aoSalvar={aoSalvar}
    />
  );
}

type TipoManual = "entrada" | "saida" | "transferencia";
function MovimentoFormulario({
  url,
  tipo,
  editar,
  registro,
  opcoes,
  aoSalvar,
}: {
  url: string;
  tipo: TipoManual;
  editar: boolean;
  registro?: Registro;
  opcoes: OpcoesFinanceiras;
  aoSalvar: () => void;
}) {
  const campos = [
    ...(!editar
      ? [
          selecao(
            "contaCaixaId",
            tipo === "transferencia" ? "Conta-caixa de origem" : "Conta-caixa",
            opcoes.caixas,
          ),
        ]
      : []),
    ...(tipo === "transferencia" && !editar
      ? [selecao("destinoId", "Conta-caixa de destino", opcoes.caixas)]
      : []),
    campo("valor", "Valor", "moeda"),
    selecao("categoriaContaId", "Categoria", opcoes.categorias),
    campo("dataPrevisaoCompensacao", "Previsão de compensação", "data"),
    campo("dataCompensacao", "Data da compensação", "data"),
    campo("historico", "Histórico", "texto-longo"),
  ];
  const montar = (v: ValoresForm) => ({
    ...(!editar
      ? {
          tipo,
          contaCaixaId: v.contaCaixaId,
          ...(tipo === "transferencia" ? { destinoId: v.destinoId } : {}),
        }
      : {}),
    valor: decimal(v.valor),
    categoriaContaId: v.categoriaContaId || null,
    dataPrevisaoCompensacao: v.dataPrevisaoCompensacao || null,
    dataCompensacao: v.dataCompensacao || null,
    historico: texto(v.historico),
  });
  const valor =
    registro &&
    (registro.entradaValor !== "0.00"
      ? registro.entradaValor
      : registro.saidaValor);
  return (
    <FormularioFinanceiro
      campos={campos}
      iniciais={registro ? formRegistro({ ...registro, valor }) : undefined}
      schema={editar ? editarMovimentoFinanceiro : novoMovimentoFinanceiro}
      montar={montar}
      textoAcao="Salvar movimento"
      url={url}
      aoSalvar={aoSalvar}
    />
  );
}

function LoteQuitacao({
  url,
  ids,
  opcoes,
  aoSalvar,
}: {
  url: string;
  ids: string[];
  opcoes: OpcoesFinanceiras;
  aoSalvar: () => void;
}) {
  const [previa, setPrevia] = useState<Registro>();
  const [erro, setErro] = useState<unknown>();
  const [tentativa, setTentativa] = useState(0);
  const chaves = ids.join(",");
  useEffect(() => {
    let ativo = true;
    setErro(undefined);
    salvarFinanceiro(url + "/lotes/previa", { contasIds: chaves.split(",") })
      .then((dados) => {
        if (ativo) setPrevia(dados as Registro);
      })
      .catch((falha: unknown) => {
        if (ativo) setErro(falha);
      });
    return () => {
      ativo = false;
    };
  }, [url, chaves, tentativa]);
  return (
    <EstadoFinanceiro
      erro={erro}
      carregar={!previa && !erro}
      tentar={() => setTentativa((n) => n + 1)}
    >
      {previa && (
        <>
          <StatCard
            label={previa.quantidade + " parcela(s)"}
            value={moeda(previa.total)}
          />
          <FormularioFinanceiro
            campos={[
              selecao("contaCaixaId", "Conta-caixa", opcoes.caixas),
              selecao(
                "tipoPagamentoId",
                "Tipo de pagamento",
                opcoes.pagamentos.filter((t) => t.codigo !== "cheque"),
              ),
              campo("dataBaixa", "Data da baixa", "data"),
              campo("compensado", "Compensado", "simnao"),
              campo("historico", "Complemento do histórico", "texto-longo"),
            ]}
            iniciais={{ ...formRegistro(previa), compensado: false }}
            schema={quitarLoteFinanceiro}
            montar={(v) => ({
              contasIds: ids,
              contaCaixaId: v.contaCaixaId,
              tipoPagamentoId: v.tipoPagamentoId,
              dataBaixa: v.dataBaixa,
              compensado: v.compensado === true,
              historico: v.historico || undefined,
            })}
            textoAcao="Quitar lote"
            url={url + "/lotes/quitar"}
            aoSalvar={aoSalvar}
          />
        </>
      )}
    </EstadoFinanceiro>
  );
}

type LoteDetalhe = {
  itensHistoricos: {
    id: string;
    lancamentoId: string;
    extratoId: string;
    valor: string;
  }[];
  lote: Registro;
  resumo: Registro;
  linhas: {
    movimento: Registro;
    pessoa: string;
    pessoaId: string;
    parcela: number;
  }[];
};
function DetalheLote({
  id,
  acoes,
  aoSalvar,
}: {
  id: string;
  acoes: Acoes;
  aoSalvar: () => void;
}) {
  const [modo, setModo] = useState<"compensar" | "descompensar">();
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [filtro, setFiltro] = useState("");
  const [versao, setVersao] = useState(0);
  const { dados, erro, carregando, tentarNovamente } =
    useFinanceiro<LoteDetalhe>("/api/financeiro/lotes/" + id, versao);
  return (
    <EstadoFinanceiro
      erro={erro}
      carregar={carregando && !dados}
      tentar={tentarNovamente}
    >
      {dados && (
        <div className="space-y-3">
          <StatusBadge
            label={
              dados.resumo.situacao === "S"
                ? "Compensado"
                : dados.resumo.situacao === "P"
                  ? "Parcial"
                  : "Pendente"
            }
            status={dados.resumo.situacao === "S" ? "success" : "warning"}
          />
          <p className="text-sm text-muted-foreground">
            {dados.resumo.quantidade} movimentação(ões)
          </p>
          <label className="grid gap-1 text-sm">
            Pessoa
            <select
              className="min-h-11 rounded-md border bg-background px-2 lg:min-h-8"
              value={filtro}
              onChange={(e) => {
                setFiltro(e.target.value);
                setSelecionados([]);
              }}
            >
              <option value="">Todas</option>
              {[
                ...new Map(dados.linhas.map((l) => [l.pessoaId, l.pessoa])),
              ].map(([idPessoa, nome]) => (
                <option key={idPessoa} value={idPessoa}>
                  {nome}
                </option>
              ))}
            </select>
          </label>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Seleção</TableHead>
                  <TableHead>Pessoa</TableHead>
                  <TableHead>Parcela</TableHead>
                  <TableHead className="text-right">Entrada</TableHead>
                  <TableHead className="text-right">Saída</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dados.linhas
                  .filter((l) => !filtro || l.pessoaId === filtro)
                  .map((l) => (
                    <TableRow key={l.movimento.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={"Selecionar movimento " + l.movimento.id}
                          disabled={Boolean(l.movimento.canceladoEm)}
                          checked={selecionados.includes(l.movimento.id)}
                          onChange={(e) =>
                            setSelecionados((ids) =>
                              e.target.checked
                                ? [...ids, l.movimento.id]
                                : ids.filter((id) => id !== l.movimento.id),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell>{l.pessoa}</TableCell>
                      <TableCell>{l.parcela}</TableCell>
                      <TableCell className="text-right">
                        {moeda(l.movimento.entradaValor)}
                      </TableCell>
                      <TableCell className="text-right">
                        {moeda(l.movimento.saidaValor)}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
          {!dados.linhas.length && (
            <EmptyState title="Nenhum movimento no lote" />
          )}
          {!filtro && dados.itensHistoricos.length > 0 && (
            <details className="rounded-lg border p-3">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8 lg:py-1">
                Referências históricas ({dados.itensHistoricos.length})
              </summary>
              <p className="my-2 text-sm text-muted-foreground">
                Lançamentos e extratos ausentes na cópia do legado. Os valores
                originais ficam disponíveis para consulta.
              </p>
              <div className="overflow-x-auto">
                <Table aria-label="Referências históricas do lote">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lançamento</TableHead>
                      <TableHead>Extrato</TableHead>
                      <TableHead className="text-right">
                        Valor original
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dados.itensHistoricos.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono">
                          {item.lancamentoId}
                        </TableCell>
                        <TableCell className="font-mono">
                          {item.extratoId}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {moeda(item.valor)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            {acoes.compensar && (
              <Button
                variant="outline"
                disabled={!selecionados.length}
                onClick={() => setModo("compensar")}
              >
                Compensar selecionados
              </Button>
            )}
            {acoes.descompensar && (
              <Button
                variant="outline"
                disabled={!selecionados.length}
                onClick={() => setModo("descompensar")}
              >
                Descompensar selecionados
              </Button>
            )}
          </div>
          {modo && (
            <MovimentosCompensacao
              url="/api/financeiro/extrato"
              modo={modo}
              ids={selecionados}
              aoSalvar={() => {
                setModo(undefined);
                setSelecionados([]);
                setVersao((n) => n + 1);
                aoSalvar();
              }}
            />
          )}
        </div>
      )}
    </EstadoFinanceiro>
  );
}

function MovimentosCompensacao({
  url,
  modo,
  ids,
  aoSalvar,
}: {
  url: string;
  modo: "compensar" | "descompensar";
  ids: string[];
  aoSalvar: () => void;
}) {
  const conciliar = modo === "compensar";
  return (
    <FormularioFinanceiro
      campos={
        conciliar
          ? [campo("data", "Data da compensação", "data")]
          : [campo("motivo", "Motivo", "texto-longo")]
      }
      iniciais={{ data: hojeSP() }}
      schema={conciliar ? compensarFinanceiro : descompensarFinanceiro}
      montar={(v) =>
        conciliar ? { ids, data: v.data } : { ids, motivo: v.motivo }
      }
      textoAcao={conciliar ? "Compensar" : "Descompensar"}
      url={url + "/" + modo}
      aoSalvar={aoSalvar}
    />
  );
}

export function OperacaoGeral({
  acao,
  recurso,
  url,
  opcoes,
  acoes,
  aoSalvar,
  aoAtualizar,
  mudar,
}: {
  acao: AcaoLista;
  recurso: RecursoFinanceiro;
  url: string;
  opcoes: OpcoesFinanceiras;
  acoes: Acoes;
  aoSalvar: () => void;
  aoAtualizar: () => void;
  mudar: (acao: AcaoLista) => void;
}) {
  const { nome, id, ids = [] } = acao;
  const individual = url + (id ? "/" + id : "");
  const ler = Boolean(
    id && (nome === "detalhe" || nome === "editar" || nome === "inativar"),
  );
  const consulta = useFinanceiro<
    Registro | { movimento: Registro; tipo: TipoManual }
  >(ler ? individual : undefined);
  const registro =
    consulta.dados &&
    !(
      "movimento" in consulta.dados &&
      typeof consulta.dados.movimento === "object"
    )
      ? (consulta.dados as Registro)
      : undefined;
  if (nome === "lote" && id)
    return <DetalheLote id={id} acoes={acoes} aoSalvar={aoAtualizar} />;
  if (nome === "quitar-lote")
    return (
      <LoteQuitacao url={url} ids={ids} opcoes={opcoes} aoSalvar={aoSalvar} />
    );
  if (nome === "compensar-lote" || nome === "desfazer-lote") {
    const desfazer = nome === "desfazer-lote";
    return (
      <FormularioFinanceiro
        campos={
          desfazer
            ? [campo("motivo", "Motivo", "texto-longo")]
            : [campo("data", "Data da compensação", "data")]
        }
        schema={desfazer ? desfazerLoteFinanceiro : compensarLoteFinanceiro}
        iniciais={{ data: hojeSP() }}
        montar={(v) =>
          desfazer
            ? { loteId: id, motivo: v.motivo }
            : { contasIds: ids, data: v.data }
        }
        textoAcao={desfazer ? "Desfazer lote" : "Compensar lote"}
        url={url + "/lotes/" + (desfazer ? "desfazer" : "compensar")}
        aoSalvar={aoSalvar}
      />
    );
  }
  if (nome === "compensar" || nome === "descompensar")
    return (
      <MovimentosCompensacao
        url={url}
        modo={nome}
        ids={ids}
        aoSalvar={aoSalvar}
      />
    );
  if (nome === "estornar")
    return (
      <FormularioFinanceiro
        campos={[campo("motivo", "Motivo", "texto-longo")]}
        schema={cancelarFinanceiro}
        textoAcao="Estornar"
        url={individual + "/estornar"}
        aoSalvar={aoSalvar}
      />
    );
  if (
    recurso === "extrato" &&
    (nome === "entrada" || nome === "saida" || nome === "transferencia")
  )
    return (
      <MovimentoFormulario
        url={url}
        tipo={nome}
        editar={false}
        opcoes={opcoes}
        aoSalvar={aoSalvar}
      />
    );
  const painel = () => {
    if (
      recurso === "extrato" &&
      consulta.dados &&
      "movimento" in consulta.dados
    ) {
      const { movimento, tipo } = consulta.dados as {
        movimento: Registro;
        tipo: TipoManual;
      };
      const manual = ["entrada", "saida", "transferencia"].includes(tipo);
      const alteravel =
        manual &&
        !movimento.compensado &&
        !movimento.canceladoEm &&
        !movimento.estornoDeId;
      if (nome === "editar" && alteravel)
        return (
          <MovimentoFormulario
            url={individual}
            tipo={tipo}
            editar
            registro={movimento}
            opcoes={opcoes}
            aoSalvar={aoSalvar}
          />
        );
      return (
        <div className="space-y-3">
          <p className="text-sm">{movimento.historico || "Sem histórico"}</p>
          <StatCard label="Entrada" value={moeda(movimento.entradaValor)} />
          <StatCard label="Saída" value={moeda(movimento.saidaValor)} />
          <div className="flex flex-wrap gap-2">
            {alteravel && acoes.editar && (
              <Button
                variant="outline"
                onClick={() => mudar({ nome: "editar", id })}
              >
                Editar movimento
              </Button>
            )}
            {alteravel && acoes.excluir && (
              <Button
                variant="outline"
                onClick={() => mudar({ nome: "estornar", id })}
              >
                Estornar movimento
              </Button>
            )}
            {movimento.compensado &&
              acoes.descompensar &&
              !movimento.canceladoEm &&
              !movimento.estornoDeId && (
                <Button
                  variant="outline"
                  onClick={() =>
                    mudar({ nome: "descompensar", ids: [movimento.id] })
                  }
                >
                  Descompensar
                </Button>
              )}
            {!movimento.compensado &&
              acoes.compensar &&
              !movimento.canceladoEm &&
              !movimento.estornoDeId && (
                <Button
                  variant="outline"
                  onClick={() =>
                    mudar({ nome: "compensar", ids: [movimento.id] })
                  }
                >
                  Compensar
                </Button>
              )}
          </div>
        </div>
      );
    }
    if (nome === "detalhe" && registro)
      return (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold">{registro.nome}</h3>
          {recurso === "contas-caixa" ? (
            <>
              <StatCard
                label="Saldo compensado"
                value={moeda(registro.saldo)}
              />
              <StatCard
                label="Saldo pendente"
                value={moeda(registro.saldoNaoCompensado)}
              />
              <Button asChild variant="outline">
                <a href={"/financeiro/extrato?caixaId=" + registro.id}>
                  Ver extrato da conta-caixa
                </a>
              </Button>
            </>
          ) : (
            catalogoFinanceiro(recurso) && (
              <dl className="grid gap-2 text-sm">
                {camposCatalogo(recurso, opcoes)
                  .filter((c) => c.chave !== "nome")
                  .map((c) => (
                    <div key={c.chave}>
                      <dt className="text-muted-foreground">{c.rotulo}</dt>
                      <dd>
                        {typeof registro[c.chave] === "boolean"
                          ? registro[c.chave]
                            ? "Sim"
                            : "Não"
                          : (c.opcoes?.find(
                              (o) => o.id === texto(registro[c.chave]),
                            )?.nome ??
                            (texto(registro[c.chave]) || "—"))}
                      </dd>
                    </div>
                  ))}
              </dl>
            )
          )}
          <div className="flex flex-wrap gap-2">
            {acoes.editar && (
              <Button
                variant="outline"
                onClick={() => mudar({ nome: "editar", id })}
              >
                Editar
              </Button>
            )}
            {acoes.excluir && catalogoFinanceiro(recurso) && (
              <Button
                variant="outline"
                onClick={() => mudar({ nome: "inativar", id })}
              >
                Inativar
              </Button>
            )}
          </div>
        </div>
      );
    if (recurso === "contas-caixa")
      return (
        <CaixaFormulario
          url={individual}
          registro={registro}
          opcoes={opcoes}
          aoSalvar={aoSalvar}
        />
      );
    if (catalogoFinanceiro(recurso)) {
      if (nome === "inativar")
        return (
          <FormularioFinanceiro
            campos={[]}
            schema={vazio}
            url={individual + "/inativar"}
            extras={<p className="text-sm">Inativar {registro?.nome}?</p>}
            textoAcao="Confirmar inativação"
            aoSalvar={aoSalvar}
          />
        );
      return (
        <FormularioFinanceiro
          campos={camposCatalogo(recurso, opcoes)}
          iniciais={
            registro
              ? formRegistro(registro)
              : { ativo: true, geraCodigo: false }
          }
          schema={schemasCatalogoFinanceiro[recurso]}
          url={individual}
          textoAcao="Salvar cadastro"
          aoSalvar={aoSalvar}
        />
      );
    }
    return <EmptyState title="Nenhuma informação para exibir" />;
  };
  return (
    <EstadoFinanceiro
      erro={consulta.erro}
      carregar={ler && !consulta.dados && !consulta.erro}
      tentar={consulta.tentarNovamente}
    >
      {painel()}
    </EstadoFinanceiro>
  );
}
