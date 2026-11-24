"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from "@curciol/ui";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { dataISOEmSP } from "@curciol/shared/datas";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import {
  EstadoConsulta,
  usarAcao,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  base,
  Campo,
  enviar,
  SelecaoOpcoes,
  type Acoes,
  type Detalhe,
  type Opcao,
  type Pagamento,
} from "./comum";

type Repasse = {
  pessoaId: string;
  percentual: string;
  valor: string;
  nome?: string;
};
type Preparo = {
  disponivel: string;
  descricao: string;
  dataPagamento?: string | null;
  numeroParcelas: number;
  categoriaContaId?: string;
  contaCaixaId?: string | null;
  profissionais: Repasse[];
};
type OpcoesFinanceiro = {
  categorias: Opcao[];
  caixas: Opcao[];
  tipos: (Opcao & { codigo?: string })[];
};
type ResumoDesfazer = {
  parcelas: number;
  total: string;
  contas: { id: string; apagar: boolean }[];
};

function repartirIgualmente(itens: Repasse[], texto: string) {
  const quantia = normalizarMoedaTexto(texto);
  if (!quantia) return itens;
  const pesos = itens.map(() => "1");
  const percentuais = Money.of("100").ratear(pesos, "ultima");
  const valores = Money.of(quantia).ratear(pesos, "ultima");
  return itens.map((item, i) => ({
    ...item,
    percentual: percentuais[i].toString(),
    valor: valores[i].toString(),
  }));
}

function FormFinanceiro({
  preparo,
  opcoes,
  profissionais,
  caminho,
  quitar,
  carregar,
}: {
  preparo: Preparo;
  opcoes: OpcoesFinanceiro;
  profissionais: Opcao[];
  caminho: string;
  quitar: boolean;
  carregar: () => void;
}) {
  const [valor, setValor] = useState(preparo.disponivel);
  const [descricao, setDescricao] = useState(preparo.descricao);
  const [vencimento, setVencimento] = useState(
    preparo.dataPagamento ?? dataISOEmSP(new Date()),
  );
  const [parcelas, setParcelas] = useState(preparo.numeroParcelas);
  const [categoria, setCategoria] = useState(preparo.categoriaContaId ?? "");
  const [caixa, setCaixa] = useState(preparo.contaCaixaId ?? "");
  const [tipo, setTipo] = useState("");
  const [solidario, setSolidario] = useState(true);
  const [quitado, setQuitado] = useState(false);
  const [dataBaixa, setDataBaixa] = useState(dataISOEmSP(new Date()));
  const [repasses, setRepasses] = useState<Repasse[]>(
    preparo.profissionais.length
      ? preparo.profissionais.map(({ pessoaId, percentual, valor }) => ({
          pessoaId,
          percentual,
          valor,
        }))
      : [{ pessoaId: "", percentual: "100", valor: preparo.disponivel }],
  );
  const [conta, setConta] = useState("");
  const acao = usarAcao();
  const alternativas = [
    ...profissionais,
    ...preparo.profissionais.flatMap((p) =>
      p.nome && !profissionais.some(({ id }) => id === p.pessoaId)
        ? [{ id: p.pessoaId, nome: p.nome }]
        : [],
    ),
  ];
  function alterarRateio(
    i: number,
    chave: "percentual" | "valor",
    texto: string,
  ) {
    const total = Money.of(normalizarMoedaTexto(valor) ?? "0");
    const numerico = normalizarMoedaTexto(texto);
    setRepasses(
      repasses.map((item, indice) => {
        if (indice !== i) return item;
        if (numerico === null || total.isZero())
          return { ...item, [chave]: texto };
        return chave === "valor"
          ? {
              ...item,
              valor: texto,
              percentual: Money.of(numerico).div(total).times("100").toString(),
            }
          : {
              ...item,
              percentual: texto,
              valor: total.times(numerico).div("100").toString(),
            };
      }),
    );
  }

  if (conta)
    return (
      <div className="grid gap-3">
        <p role="status">Financeiro gerado.</p>
        <Button asChild>
          <Link href={"/financeiro/contas-a-receber?contaId=" + conta}>
            Abrir conta a receber
          </Link>
        </Button>
      </div>
    );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void acao.executar(async () => {
          const resultado = await enviar<{ contas: { id: string }[] }>(
            caminho,
            {
              valor,
              descricao,
              numeroParcelas: parcelas,
              primeiroVencimento: vencimento,
              solidario,
              categoriaContaId: categoria,
              contaCaixaId: caixa || null,
              tipoPagamentoId: tipo,
              profissionais: repasses,
              quitacao: quitado
                ? { contaCaixaId: caixa, tipoPagamentoId: tipo, dataBaixa }
                : undefined,
            },
          );
          setConta(resultado.contas[0]?.id ?? "");
          carregar();
        }, "Financeiro gerado.");
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo nome="Valor financeiro">
          <Input
            required
            inputMode="decimal"
            value={valor}
            onChange={(e) => {
              setValor(e.target.value);
              setRepasses(repartirIgualmente(repasses, e.target.value));
            }}
          />
        </Campo>
        <Campo nome="Descrição da conta">
          <Input
            required
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </Campo>
        <Campo nome="Primeiro vencimento">
          <Input
            type="date"
            required
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
          />
        </Campo>
        <Campo nome="Número de parcelas">
          <Input
            type="number"
            min={1}
            max={2000}
            required
            value={parcelas}
            onChange={(e) => setParcelas(Number(e.target.value))}
          />
        </Campo>
        <SelecaoOpcoes
          nome="Categoria"
          itens={opcoes.categorias}
          valor={categoria}
          mudar={setCategoria}
          requerido
        />
        <SelecaoOpcoes
          nome="Tipo de pagamento"
          itens={opcoes.tipos}
          valor={tipo}
          mudar={setTipo}
          requerido
        />
        <SelecaoOpcoes
          nome="Conta-caixa prevista"
          itens={opcoes.caixas}
          valor={caixa}
          mudar={setCaixa}
          requerido={quitado}
        />
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={solidario}
          onChange={(e) => setSolidario(e.target.checked)}
        />{" "}
        Pagamento solidário
      </label>
      {quitar && (
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={quitado}
            onChange={(e) => setQuitado(e.target.checked)}
          />{" "}
          Gerar já quitado
        </label>
      )}
      {quitado && (
        <Campo nome="Data da baixa">
          <Input
            type="date"
            required
            value={dataBaixa}
            onChange={(e) => setDataBaixa(e.target.value)}
          />
        </Campo>
      )}
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-semibold">Profissionais</legend>
        {repasses.map((p, i) => (
          <div
            key={i}
            className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
          >
            <SelecaoOpcoes
              nome="Profissional do repasse"
              valor={p.pessoaId}
              itens={alternativas.filter(
                ({ id }) =>
                  id === p.pessoaId || !repasses.some((r) => r.pessoaId === id),
              )}
              mudar={(pessoaId) =>
                setRepasses(
                  repartirIgualmente(
                    repasses.map((item, indice) =>
                      indice === i ? { ...item, pessoaId } : item,
                    ),
                    valor,
                  ),
                )
              }
              requerido
            />
            <Campo nome="Percentual do repasse">
              <Input
                required
                inputMode="decimal"
                value={p.percentual}
                onChange={(e) => alterarRateio(i, "percentual", e.target.value)}
              />
            </Campo>
            <Campo nome="Valor do repasse">
              <Input
                required
                inputMode="decimal"
                value={p.valor}
                onChange={(e) => alterarRateio(i, "valor", e.target.value)}
              />
            </Campo>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="self-end text-destructive"
              aria-label={"Remover profissional " + (i + 1)}
              disabled={repasses.length === 1}
              onClick={() =>
                setRepasses(
                  repartirIgualmente(
                    repasses.filter((_, indice) => indice !== i),
                    valor,
                  ),
                )
              }
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setRepasses(
                repartirIgualmente(
                  [...repasses, { pessoaId: "", percentual: "", valor: "" }],
                  valor,
                ),
              )
            }
          >
            <Plus size={16} /> Adicionar profissional
          </Button>
        </div>
      </fieldset>
      {acao.feedback}
      <Button
        type="submit"
        className="justify-self-start"
        disabled={acao.ocupado}
      >
        Confirmar geração
      </Button>
    </form>
  );
}

function FormDesfazer({
  preparo,
  caminho,
  carregar,
  fechar,
}: {
  preparo: ResumoDesfazer;
  caminho: string;
  carregar: () => void;
  fechar: () => void;
}) {
  const acao = usarAcao();
  return (
    <div className="grid gap-3">
      <p>
        {preparo.parcelas} parcela(s) em aberto serão removidas. Total de R${" "}
        {preparo.total.replace(".", ",")}.
      </p>
      {preparo.contas.some((item) => item.apagar) && (
        <p>As contas que ficarem sem parcelas serão removidas.</p>
      )}
      {acao.feedback}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={fechar} disabled={acao.ocupado}>
          Cancelar
        </Button>
        <Button
          variant="destructive"
          disabled={acao.ocupado}
          onClick={() =>
            void acao.executar(async () => {
              await enviar(caminho, { confirmado: true });
              carregar();
              fechar();
            }, "Financeiro desfeito.")
          }
        >
          Desfazer financeiro
        </Button>
      </div>
    </div>
  );
}

export function FinanceiroContrato({
  registro,
  pagamento,
  tipo,
  acoes,
  fechar,
  carregar,
}: {
  registro: Detalhe;
  pagamento: Pagamento;
  tipo: "gerar" | "desfazer";
  acoes: Acoes;
  fechar: () => void;
  carregar: () => void;
}) {
  const [versao, recarregar] = usarVersao();
  const caminho =
    "registro/" + registro.id + "/pagamentos/" + pagamento.id + "/" + tipo;
  const preparo = usarDados<Preparo>(
    tipo === "gerar" ? base + caminho : undefined,
    versao,
  );
  const opcoes = usarDados<OpcoesFinanceiro>(
    tipo === "gerar" ? base + "opcoes/financeiro" : undefined,
    versao,
  );
  const profissionais = usarDados<Opcao[]>(
    tipo === "gerar" ? base + "opcoes/repasses" : undefined,
    versao,
  );
  const desfazer = usarDados<ResumoDesfazer>(
    tipo === "desfazer" ? base + caminho : undefined,
    versao,
  );
  const titulo = tipo === "gerar" ? "Gerar financeiro" : "Desfazer financeiro";
  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>Contrato {registro.numero}</DialogDescription>
        </DialogHeader>
        {tipo === "desfazer" ? (
          <EstadoConsulta consulta={desfazer} carregar={recarregar}>
            {(dados) => (
              <FormDesfazer
                preparo={dados}
                caminho={caminho}
                carregar={carregar}
                fechar={fechar}
              />
            )}
          </EstadoConsulta>
        ) : (
          <EstadoConsulta consulta={preparo} carregar={recarregar}>
            {(dados) => (
              <EstadoConsulta consulta={opcoes} carregar={recarregar}>
                {(op) => (
                  <EstadoConsulta
                    consulta={profissionais}
                    carregar={recarregar}
                  >
                    {(p) => (
                      <FormFinanceiro
                        preparo={dados}
                        opcoes={op}
                        profissionais={p}
                        caminho={caminho}
                        quitar={acoes.quitar && registro.status === "assinado"}
                        carregar={carregar}
                      />
                    )}
                  </EstadoConsulta>
                )}
              </EstadoConsulta>
            )}
          </EstadoConsulta>
        )}
      </DialogContent>
    </Dialog>
  );
}
