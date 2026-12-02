"use client";

import {
  Button,
  ConfirmDialog,
  EmptyState,
  PageContainer,
  PageHeader,
} from "@curciol/ui";
import { formatarBR } from "@curciol/shared/datas";
import { Money } from "@curciol/shared/money";
import { Download } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { requisitar } from "../../lib/api-cliente";
import {
  apiLevantamentos,
  CampoLev,
  dinheiro,
  enviarLevantamento,
  EstadoLevantamentos,
  SeletorLev,
  usarLevantamentos,
  type Opcao,
} from "./comum";

type Valores = {
  brutoDepositado: string;
  valorMle: string;
  valorLevantado: string;
  descontos: string;
  u: string;
  v: string;
  w: string;
  z: string;
  aa: string;
  ac: string;
  ad: string;
};
type Regra = "CLIENTE_E_HONORARIOS" | "SOMENTE_HONORARIOS" | "SOMENTE_CLIENTE";
type Previa = Valores & {
  repasses: {
    pessoaId: string;
    pessoa: string;
    percentual: string;
    valor: string;
    ajusteCentavos: string;
  }[];
  pesos: { antes: string; entre: string; depois: string } | null;
};
const camposDaSimulacao = [
  "contratoId",
  "beneficiarioCreditoId",
  "valorLevantado",
  "dataLevantamento",
  "pctHonorarios",
  "pctNf",
  "parceriaId",
  "dataDistribuicao",
  "descontoPrevidenciario",
  "descontoAssistencial",
  "descontoIrrf",
];
type ContextoPagamento = {
  historica: boolean;
  clienteNome: string;
  devedorNome: string;
  numeroProcesso: string;
  ordem: number;
  pagamento: {
    dataDeposito: string | null;
    dataDeferimentoMle: string | null;
    valorBrutoDepositado: string | null;
    valorMle: string | null;
  };
  financeiro:
    | (Valores & {
        regra: Regra;
        contaReceberId: string | null;
        contaPagarId: string | null;
        extratoId: string | null;
        dataLevantamento: string;
        dataDistribuicao: string | null;
        contratoId: string | null;
        parceriaLevantamentoId: string | null;
        contaCaixaId: string | null;
        descontoPrevidenciario: string | null;
        descontoAssistencial: string | null;
        descontoIrrf: string | null;
        pctHonorarios: string | null;
        pctNf: string | null;
        fracaoA: string | null;
        fracaoP: string | null;
        fatorD: string | null;
      })
    | null;
  contratos: { id: string; numero: string }[];
  contratoSugeridoId: string | null;
  parceriaSugeridaId: string | null;
  pctHonorariosSugerido: string | null;
  dataDistribuicaoSugerida: string | null;
  descontosPagamento: {
    descontoPrevidenciario: string | null;
    descontoAssistencial: string | null;
    descontoIrrf: string | null;
  } | null;
  podeGerar: boolean;
  elegivel: boolean;
  podeDesquitar: boolean;
  opcoes: {
    beneficiarios: (Opcao & { regra: Regra })[];
    caixas: Opcao[];
    categorias: (Opcao & { tipo: string })[];
    documentos: (Opcao & { tipo: string })[];
    pagamentos: Opcao[];
    parcerias: (Opcao & { tipo: "FIXA" | "TEMPORAL" })[];
    pctNf: string;
  } | null;
  repasses: {
    id: string;
    pessoa: string;
    percentual: string;
    valor: string;
    ajuste: string;
  }[];
  contasRepasse: {
    id: string;
    pessoaNome: string;
    contaPagarId: string;
    valor: string;
    recebimento: string;
    vencimento: string | null;
    pagamento: string | null;
  }[];
  contas: { id: string; quitada: boolean }[];
};

function Memoria({ valores }: { valores: Valores }) {
  const campos: [string, keyof Valores][] = [
    ["Descontos legais", "descontos"],
    ["Honorários sobre o bruto", "u"],
    ["Parte do cliente no depósito", "v"],
    ["Líquido do depósito", "w"],
    ["Honorários levantados", "aa"],
    ["Custo de NF", "ac"],
    ["Honorários líquidos", "ad"],
    ["Valor ao cliente", "z"],
  ];
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-lg font-semibold">Memória de cálculo</h2>
      <dl className="grid gap-2 sm:grid-cols-2">
        {campos.map(([rotulo, campo]) => (
          <div
            key={campo}
            className="flex justify-between gap-2 rounded bg-muted/40 px-3 py-2 text-sm"
          >
            <dt>{rotulo}</dt>
            <dd className="font-semibold tabular-nums">
              {dinheiro(valores[campo])}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function percentualBR(valor: Money) {
  return (
    valor.toString(4).replace(/0+$/, "").replace(/\.$/, "").replace(".", ",") +
    "%"
  );
}

function PreviaFinanceiro({ previa }: { previa: Previa }) {
  const pesos = previa.pesos;
  const mle = Money.of(previa.valorMle);
  const levantado = Money.of(previa.valorLevantado);
  const proporcional = !mle.isZero() && !mle.equals(levantado);
  return (
    <>
      <Memoria valores={previa} />
      <section
        aria-label="Prévia das contas e dos repasses"
        className="grid gap-2 rounded-lg border border-border bg-card p-4 text-sm"
      >
        <h2 className="text-lg font-semibold">
          Prévia das contas e dos repasses
        </h2>
        <p>Conta a receber (quitada) · {dinheiro(previa.valorLevantado)}</p>
        {proporcional && (
          <p className="text-muted-foreground">
            Valores atualizados na proporção do levantamento · Bruto{" "}
            {levantado.times(previa.brutoDepositado).div(mle).toFormatoBR()} ·
            Descontos {levantado.times(previa.descontos).div(mle).toFormatoBR()}
          </p>
        )}
        <p>
          {Money.of(previa.z).isZero()
            ? "Sem conta a pagar ao cliente."
            : "Conta a pagar ao cliente (em aberto) · " + dinheiro(previa.z)}
        </p>
        {pesos && (
          <p>
            Antes do primeiro marco{" "}
            {percentualBR(Money.of(pesos.antes).times("100"))} · Entre os marcos{" "}
            {percentualBR(Money.of(pesos.entre).times("100"))} · Após o segundo
            marco {percentualBR(Money.of(pesos.depois).times("100"))}
          </p>
        )}
        {previa.repasses.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className="p-2">
                    Parceiro
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Percentual
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Repasse
                  </th>
                </tr>
              </thead>
              <tbody>
                {previa.repasses.map((repasse) => (
                  <tr key={repasse.pessoaId} className="border-t">
                    <th scope="row" className="p-2 font-medium">
                      {repasse.pessoa}
                    </th>
                    <td className="p-2 text-right tabular-nums">
                      {percentualBR(Money.of(repasse.percentual))}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {dinheiro(repasse.valor)}
                      {!Money.of(repasse.ajusteCentavos).isZero() && (
                        <span className="block text-muted-foreground">
                          Ajuste de {dinheiro(repasse.ajusteCentavos)}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Sem repasse a parceiros.</p>
        )}
      </section>
    </>
  );
}

function GerarFinanceiro({
  atual,
  recurso,
  atualizar,
}: {
  atual: ContextoPagamento;
  recurso: string;
  atualizar: () => void;
}) {
  const [beneficiario, escolherBeneficiario] = useState(
    atual.opcoes?.beneficiarios.length === 1
      ? atual.opcoes.beneficiarios[0].id
      : "",
  );
  const [contrato, escolherContrato] = useState(atual.contratoSugeridoId ?? "");
  const [parceria, escolherParceria] = useState(atual.parceriaSugeridaId ?? "");
  const [honorarios, mudarHonorarios] = useState(
    atual.pctHonorariosSugerido ?? "",
  );
  const [previa, mudarPrevia] = useState<Previa>();
  const [erroPrevia, mudarErroPrevia] = useState("");
  const [revisao, mudarRevisao] = useState(0);
  const [carregandoContrato, mudarCarregandoContrato] = useState(false);
  const [pendente, mudarPendente] = useState(false);
  const [erro, mudarErro] = useState("");
  const formulario = useRef<HTMLFormElement>(null);
  const pedidoPrevia = useRef<AbortController>(null);
  const pedidoContrato = useRef<AbortController>(null);
  const trava = useRef(false);
  function atualizarPrevia() {
    pedidoPrevia.current?.abort();
    mudarPrevia(undefined);
    mudarErroPrevia("");
    mudarRevisao((valor) => valor + 1);
  }
  useEffect(() => {
    if (carregandoContrato || !formulario.current) return;
    const dados = Object.fromEntries(
      Array.from(new FormData(formulario.current)).filter(
        ([nome, valor]) => camposDaSimulacao.includes(nome) && valor !== "",
      ),
    );
    if (
      !dados.contratoId ||
      !dados.beneficiarioCreditoId ||
      !dados.valorLevantado ||
      !dados.dataLevantamento ||
      !dados.pctNf
    )
      return;
    const pedido = new AbortController();
    pedidoPrevia.current = pedido;
    const timer = window.setTimeout(async () => {
      try {
        const resposta = await enviarLevantamento<Previa>(
          recurso + "/simular",
          dados,
          pedido.signal,
        );
        if (!pedido.signal.aborted) mudarPrevia(resposta);
      } catch (falha) {
        if (!pedido.signal.aborted)
          mudarErroPrevia(
            falha instanceof Error
              ? falha.message
              : "Não foi possível calcular a prévia.",
          );
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      pedido.abort();
    };
  }, [carregandoContrato, recurso, revisao]);
  useEffect(() => () => pedidoContrato.current?.abort(), []);
  if (!atual.opcoes)
    return (
      <EmptyState
        title={
          atual.historica
            ? "Requisição histórica disponível para consulta"
            : atual.elegivel
            ? "Você não pode gerar o financeiro deste pagamento"
            : "Pagamento sem depósito lançado"
        }
      />
    );
  const opcoes = atual.opcoes;
  const regra = opcoes.beneficiarios.find(
    ({ id }) => id === beneficiario,
  )?.regra;
  const recebeCliente = regra !== "SOMENTE_HONORARIOS";
  const temHonorarios = regra !== "SOMENTE_CLIENTE";
  const temporal =
    opcoes.parcerias.find(({ id }) => id === parceria)?.tipo === "TEMPORAL";
  const tipos = (
    lista: { id: string; nome: string; tipo: string }[],
    tipo: string,
  ) => lista.filter((item) => item.tipo === tipo || item.tipo === "ambos");
  async function mudarContrato(valor: string) {
    pedidoContrato.current?.abort();
    escolherContrato(valor);
    atualizarPrevia();
    if (!valor) {
      mudarCarregandoContrato(false);
      return;
    }
    const pedido = new AbortController();
    pedidoContrato.current = pedido;
    mudarCarregandoContrato(true);
    mudarErro("");
    try {
      const sugerido = await requisitarContexto(
        recurso + "?contratoId=" + valor,
        pedido.signal,
      );
      if (pedido.signal.aborted) return;
      escolherParceria(sugerido.parceriaSugeridaId ?? "");
      mudarHonorarios(sugerido.pctHonorariosSugerido ?? "");
    } catch (falha) {
      if (pedido.signal.aborted) return;
      mudarErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível localizar o contrato.",
      );
    } finally {
      if (!pedido.signal.aborted) mudarCarregandoContrato(false);
    }
  }
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (trava.current) return;
    trava.current = true;
    mudarPendente(true);
    mudarErro("");
    const campos = new FormData(evento.currentTarget);
    const dados = Object.fromEntries(
      [...campos].filter(([, valor]) => valor !== ""),
    );
    try {
      await enviarLevantamento(recurso + "/gerar", {
        ...dados,
        compensado: dados.compensado === "sim",
      });
      atualizar();
    } catch (falha) {
      mudarErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível concluir a operação.",
      );
    } finally {
      trava.current = false;
      mudarPendente(false);
    }
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <form
        ref={formulario}
        onSubmit={salvar}
        onChange={(evento) => {
          const campo = evento.target;
          if (
            (campo instanceof HTMLInputElement ||
              campo instanceof HTMLSelectElement) &&
            camposDaSimulacao.includes(campo.name)
          )
            atualizarPrevia();
        }}
        className="grid gap-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SeletorLev
            rotulo="Contrato"
            name="contratoId"
            opcoes={atual.contratos.map((c) => ({ id: c.id, nome: c.numero }))}
            value={contrato}
            onChange={(e) => void mudarContrato(e.target.value)}
            required
          />
          <SeletorLev
            rotulo="Beneficiário do crédito"
            name="beneficiarioCreditoId"
            opcoes={opcoes.beneficiarios}
            value={beneficiario}
            onChange={(e) => escolherBeneficiario(e.target.value)}
            required
          />
          <CampoLev
            rotulo="Valor levantado"
            name="valorLevantado"
            inputMode="decimal"
            required
          />
          <CampoLev
            rotulo="Data do levantamento"
            name="dataLevantamento"
            type="date"
            defaultValue={
              atual.pagamento.dataDeferimentoMle ??
              atual.pagamento.dataDeposito ??
              undefined
            }
            required
          />
          {regra === "CLIENTE_E_HONORARIOS" && (
            <CampoLev
              rotulo="% de honorários"
              name="pctHonorarios"
              inputMode="decimal"
              value={honorarios}
              onChange={(e) => mudarHonorarios(e.target.value)}
              required
            />
          )}
          <CampoLev
            rotulo="% de custo de NF"
            name="pctNf"
            inputMode="decimal"
            defaultValue={opcoes.pctNf}
            required
          />
          {temHonorarios && (
            <SeletorLev
              rotulo="Parceria"
              name="parceriaId"
              opcoes={opcoes.parcerias}
              value={parceria}
              onChange={(e) => escolherParceria(e.target.value)}
            />
          )}
          {temHonorarios && temporal && (
            <CampoLev
              rotulo="Data de distribuição"
              name="dataDistribuicao"
              type="date"
              defaultValue={atual.dataDistribuicaoSugerida ?? undefined}
            />
          )}
        </div>
        <fieldset className="grid gap-3 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">
            Descontos detalhados
          </legend>
          <CampoLev
            rotulo="Previdenciário"
            name="descontoPrevidenciario"
            inputMode="decimal"
            readOnly={atual.descontosPagamento?.descontoPrevidenciario != null}
            defaultValue={
              atual.descontosPagamento?.descontoPrevidenciario ?? undefined
            }
          />
          <CampoLev
            rotulo="Assistencial"
            name="descontoAssistencial"
            inputMode="decimal"
            readOnly={atual.descontosPagamento?.descontoAssistencial != null}
            defaultValue={
              atual.descontosPagamento?.descontoAssistencial ?? undefined
            }
          />
          <CampoLev
            rotulo="IRRF"
            name="descontoIrrf"
            inputMode="decimal"
            readOnly={atual.descontosPagamento?.descontoIrrf != null}
            defaultValue={atual.descontosPagamento?.descontoIrrf ?? undefined}
          />
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">
            Conta a receber
          </legend>
          <SeletorLev
            rotulo="Conta-caixa"
            name="contaCaixaId"
            opcoes={opcoes.caixas}
            defaultValue={opcoes.caixas.length === 1 ? opcoes.caixas[0].id : ""}
            required
          />
          <SeletorLev
            rotulo="Categoria da receita"
            name="categoriaContaId"
            opcoes={tipos(opcoes.categorias, "receber")}
            required
          />
          <SeletorLev
            rotulo="Documento da receita"
            name="tipoDocumentoFinanceiroId"
            opcoes={tipos(opcoes.documentos, "receber")}
            required
          />
          <SeletorLev
            rotulo="Forma de pagamento"
            name="tipoPagamentoId"
            opcoes={opcoes.pagamentos}
            required
          />
          <SeletorLev
            rotulo="Já compensado?"
            name="compensado"
            opcoes={[
              { id: "sim", nome: "Sim" },
              { id: "nao", nome: "Não" },
            ]}
            required
          />
        </fieldset>
        {recebeCliente && (
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-semibold">
              Conta a pagar ao cliente
            </legend>
            <CampoLev
              rotulo="Vencimento do cliente"
              name="clienteVencimento"
              type="date"
            />
            <SeletorLev
              rotulo="Categoria do pagamento"
              name="clienteCategoriaContaId"
              opcoes={tipos(opcoes.categorias, "pagar")}
            />
            <SeletorLev
              rotulo="Documento do pagamento"
              name="clienteTipoDocumentoFinanceiroId"
              opcoes={tipos(opcoes.documentos, "pagar")}
            />
          </fieldset>
        )}
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="submit" disabled={pendente || carregandoContrato}>
            Gerar financeiro
          </Button>
        </div>
      </form>
      {erroPrevia && (
        <p
          role="status"
          className="rounded-lg border border-border bg-card p-4 text-sm"
        >
          {erroPrevia}
        </p>
      )}
      {previa && <PreviaFinanceiro previa={previa} />}
    </div>
  );
}

function requisitarContexto(recurso: string, signal?: AbortSignal) {
  return requisitar<ContextoPagamento>(apiLevantamentos + recurso, { signal });
}

function FichaFinanceira({
  atual,
  recurso,
  atualizar,
}: {
  atual: ContextoPagamento;
  recurso: string;
  atualizar: () => void;
}) {
  const ficha = atual.financeiro!;
  const [motivo, mudarMotivo] = useState("");
  const prestacao = ficha.regra !== "SOMENTE_HONORARIOS" && ficha.z !== "0.00";
  const receber = atual.contas.find(({ id }) => id === ficha.contaReceberId);
  const pagar = atual.contas.find(({ id }) => id === ficha.contaPagarId);
  const pesos =
    ficha.fracaoA != null && ficha.fracaoP != null && ficha.fatorD == null
      ? ([
          ["Antes do primeiro marco", Money.of(ficha.fracaoA)],
          ["Entre os marcos", Money.of(ficha.fracaoP).minus(ficha.fracaoA)],
          ["Depois do segundo marco", Money.of("1").minus(ficha.fracaoP)],
        ] as const)
      : [];
  const regras: Record<Regra, string> = {
    CLIENTE_E_HONORARIOS: "Cliente e honorários",
    SOMENTE_HONORARIOS: "Somente honorários",
    SOMENTE_CLIENTE: "Somente cliente",
  };
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap gap-2">
        {prestacao && (
          <>
            <Button asChild variant="outline">
              <a href={apiLevantamentos + recurso + "/prestacao/pdf"}>
                <Download size={16} /> Prestação de contas (PDF)
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={apiLevantamentos + recurso + "/prestacao/docx"}>
                <Download size={16} /> Prestação de contas (Word)
              </a>
            </Button>
          </>
        )}
        {atual.podeDesquitar && ficha.extratoId && (
          <details className="rounded-md border p-2">
            <summary className="cursor-pointer text-sm font-medium">
              Desquitar recebimento
            </summary>
            <div className="mt-2 grid gap-2">
              <CampoLev
                rotulo="Motivo do estorno"
                value={motivo}
                maxLength={500}
                onChange={(e) => mudarMotivo(e.target.value)}
              />
              <ConfirmDialog
                destructive
                title="Desquitar recebimento"
                description="O saldo será estornado e as contas da baixa serão removidas se estiverem em aberto."
                trigger={
                  <Button variant="outline" disabled={!motivo.trim()}>
                    Revisar estorno
                  </Button>
                }
                onConfirm={async () => {
                  await enviarLevantamento(recurso + "/desquitar", {
                    motivo,
                  });
                  atualizar();
                }}
              />
            </div>
          </details>
        )}
        {atual.podeGerar && !ficha.extratoId && (
          <ConfirmDialog
            destructive
            title="Desfazer financeiro"
            description="O financeiro deste pagamento será removido e poderá ser gerado novamente."
            trigger={<Button variant="destructive">Desfazer financeiro</Button>}
            onConfirm={async () => {
              await enviarLevantamento(recurso + "/desfazer", {
                confirmado: true,
              });
              atualizar();
            }}
          />
        )}
      </div>
      <Memoria valores={ficha} />
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">Dados do cálculo</h2>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {(
            [
              ["Contrato", ficha.contratoId && "#" + ficha.contratoId],
              ["Beneficiário", regras[ficha.regra]],
              [
                "Parceria",
                ficha.parceriaLevantamentoId &&
                  "#" + ficha.parceriaLevantamentoId,
              ],
              ["Conta-caixa", ficha.contaCaixaId && "#" + ficha.contaCaixaId],
              ["Data do levantamento", formatarBR(ficha.dataLevantamento)],
              ["Valor levantado", dinheiro(ficha.valorLevantado)],
              [
                "Distribuição",
                ficha.dataDistribuicao && formatarBR(ficha.dataDistribuicao),
              ],
              [
                "Honorários",
                ficha.pctHonorarios &&
                  percentualBR(Money.of(ficha.pctHonorarios)),
              ],
              [
                "Custo de NF",
                ficha.pctNf && percentualBR(Money.of(ficha.pctNf)),
              ],
              [
                "Previdenciário",
                ficha.descontoPrevidenciario &&
                  dinheiro(ficha.descontoPrevidenciario),
              ],
              [
                "Assistencial",
                ficha.descontoAssistencial &&
                  dinheiro(ficha.descontoAssistencial),
              ],
              ["IRRF", ficha.descontoIrrf && dinheiro(ficha.descontoIrrf)],
              ...pesos.map(
                ([rotulo, peso]) =>
                  [rotulo, percentualBR(peso.times("100"))] as const,
              ),
              ["Fração até o primeiro marco", ficha.fatorD && ficha.fracaoA],
              ["Fração até o segundo marco", ficha.fatorD && ficha.fracaoP],
              ["Fator de distribuição", ficha.fatorD],
            ] as const
          )
            .filter(([, valor]) => valor != null)
            .map(([rotulo, valor]) => (
              <div key={rotulo} className="flex justify-between gap-2">
                <dt>{rotulo}</dt>
                <dd className="tabular-nums">{valor}</dd>
              </div>
            ))}
        </dl>
      </section>
      <section className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">Contas geradas</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {ficha.contaReceberId && (
            <Button asChild variant="outline">
              <Link
                href={
                  "/financeiro/contas-a-receber?contaId=" + ficha.contaReceberId
                }
              >
                Conta a receber
                {receber && (receber.quitada ? " · Quitada" : " · Em aberto")}
              </Link>
            </Button>
          )}
          {ficha.contaPagarId ? (
            <Button asChild variant="outline">
              <Link
                href={
                  "/financeiro/contas-a-pagar?contaId=" + ficha.contaPagarId
                }
              >
                Conta a pagar ao cliente
                {pagar && (pagar.quitada ? " · Paga" : " · Em aberto")}
              </Link>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Sem conta a pagar ao cliente.
            </p>
          )}
        </div>
        {atual.contasRepasse.length > 0 && (
          <ul className="mt-3 divide-y divide-border">
            {atual.contasRepasse.map((conta) => (
              <li
                key={conta.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <Link
                  className="font-medium underline underline-offset-4"
                  href={
                    "/financeiro/contas-a-pagar?contaId=" + conta.contaPagarId
                  }
                >
                  Conta de {conta.pessoaNome}
                </Link>
                <p className="tabular-nums">{dinheiro(conta.valor)}</p>
                <p>Recebido em {formatarBR(conta.recebimento)}</p>
                <p>
                  {conta.pagamento
                    ? "Paga em " + formatarBR(conta.pagamento)
                    : conta.vencimento
                      ? "Em aberto · vence em " + formatarBR(conta.vencimento)
                      : "Em aberto"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {atual.repasses.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-lg font-semibold">Repasses</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {["Pessoa", "Percentual", "Valor", "Ajuste de centavos"].map(
                    (r, indice) => (
                      <th
                        scope="col"
                        key={r}
                        className={indice === 0 ? "p-2" : "p-2 text-right"}
                      >
                        {r}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {atual.repasses.map((r) => (
                  <tr key={r.id} className="border-t">
                    <th scope="row" className="p-2 font-medium">
                      {r.pessoa}
                    </th>
                    <td className="whitespace-nowrap p-2 text-right tabular-nums">
                      {percentualBR(Money.of(r.percentual))}
                    </td>
                    <td className="whitespace-nowrap p-2 text-right tabular-nums">
                      {dinheiro(r.valor)}
                    </td>
                    <td className="whitespace-nowrap p-2 text-right tabular-nums">
                      {dinheiro(r.ajuste)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export function PagamentoLevantamento({
  pagamentoId,
}: {
  pagamentoId: string;
}) {
  const [versao, mudarVersao] = useState(0);
  const [recemGerado, mudarRecemGerado] = useState(false);
  const recurso = "pagamentos/" + pagamentoId;
  const consulta = usarLevantamentos<ContextoPagamento>(recurso, versao);
  const atualizar = () => mudarVersao((v) => v + 1);
  return (
    <PageContainer>
      <PageHeader
        title={
          consulta.dados?.financeiro
            ? "Financeiro do levantamento"
            : consulta.dados?.historica
              ? "Levantamento histórico"
              : "Gerar financeiro do levantamento"
        }
      />
      <EstadoLevantamentos consulta={consulta} tentar={atualizar}>
        {(atual) => (
          <>
            <div className="rounded-lg border border-border bg-card p-4 text-sm">
              <p className="font-semibold">{atual.clienteNome}</p>
              <p>
                {atual.numeroProcesso} · {atual.ordem}º pagamento
              </p>
              <p>Entidade devedora · {atual.devedorNome}</p>
              <p className="mt-2 text-muted-foreground">
                Depósito{" "}
                {atual.pagamento.dataDeposito
                  ? formatarBR(atual.pagamento.dataDeposito)
                  : "—"}{" "}
                · Bruto {dinheiro(atual.pagamento.valorBrutoDepositado)} · MLE{" "}
                {dinheiro(atual.pagamento.valorMle)}
              </p>
            </div>
            {atual.financeiro ? (
              <>
                {recemGerado && (
                  <p
                    role="status"
                    className="rounded-md border bg-card px-3 py-2 text-sm font-medium"
                  >
                    Financeiro gerado.
                  </p>
                )}
                <FichaFinanceira
                  atual={atual}
                  recurso={recurso}
                  atualizar={atualizar}
                />
              </>
            ) : (
              <GerarFinanceiro
                atual={atual}
                recurso={recurso}
                atualizar={() => {
                  mudarRecemGerado(true);
                  atualizar();
                }}
              />
            )}
          </>
        )}
      </EstadoLevantamentos>
    </PageContainer>
  );
}
