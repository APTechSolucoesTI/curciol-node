"use client";

import {
  Button,
  EmptyState,
  Input,
  PageContainer,
  PageHeader,
  Textarea,
} from "@curciol/ui";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { dataISOEmSP } from "@curciol/shared/datas";
import {
  EstadoConsulta,
  usarAcao,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  base,
  BuscaPessoa,
  Campo,
  Cartao,
  enviar,
  Modelos,
  Selecao,
  SelecaoOpcoes,
  rotulosStatus,
  type Detalhe,
  type Documento,
  type Opcao,
  type Opcoes,
  type Pagamento,
  type Registro,
} from "./comum";

type PercentualPessoa = Opcao & { percentual: string };
const etapas = ["Dados", "Clientes", "Pagamentos", "Documentos"];

function pagamentoParaGravar(
  pagamento: Pagamento,
  descritivoAnterior?: string | null,
) {
  return {
    id: pagamento.id,
    contratoOpcaoPagamentoId: pagamento.contratoOpcaoPagamentoId,
    valor: pagamento.valor || null,
    dataPagamento: pagamento.dataPagamento || null,
    contratoEventoId: pagamento.contratoEventoId || null,
    complementoIndexador: pagamento.complementoIndexador || null,
    unidadeIndexadorId: pagamento.unidadeIndexadorId || null,
    contratoIndexadorId: pagamento.contratoIndexadorId || null,
    numeroParcelas: pagamento.numeroParcelas,
    descritivo:
      pagamento.descritivo === descritivoAnterior
        ? undefined
        : (pagamento.descritivo ?? undefined),
    regerarDescritivo: pagamento.regerarDescritivo,
  };
}

export function GradePagamentos({
  opcoes,
  pagamentos,
  mudar,
}: {
  opcoes: Opcoes;
  pagamentos: Pagamento[];
  mudar: (dados: Pagamento[]) => void;
}) {
  function ajustar(i: number, campos: Partial<Pagamento>) {
    mudar(
      pagamentos.map((p, indice) => (indice === i ? { ...p, ...campos } : p)),
    );
  }
  return (
    <section className="grid gap-4">
      {pagamentos.map((p, indice) => {
        const opcao = opcoes.opcoes.find(
          (item) => item.id === p.contratoOpcaoPagamentoId,
        );
        const bloqueado =
          p.status === "gerado" || p.status === "gerado_com_saldo";
        return (
          <fieldset
            key={p.id ?? indice}
            className="grid gap-3 rounded-lg border border-border p-4"
          >
            <legend className="px-1 text-sm font-semibold">
              Pagamento {indice + 1}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <SelecaoOpcoes
                nome="Opção de pagamento"
                itens={opcoes.opcoes}
                valor={p.contratoOpcaoPagamentoId}
                mudar={(id) =>
                  ajustar(indice, { contratoOpcaoPagamentoId: id })
                }
                requerido
                disabled={bloqueado}
              />
              {(opcao?.recebeValor || (bloqueado && p.valor)) && (
                <Campo nome="Valor do pagamento">
                  <Input
                    inputMode="decimal"
                    value={p.valor ?? ""}
                    required
                    disabled={bloqueado}
                    onChange={(e) => ajustar(indice, { valor: e.target.value })}
                  />
                </Campo>
              )}
              {(opcao?.recebeData || (bloqueado && p.dataPagamento)) && (
                <Campo nome="Vencimento">
                  <Input
                    type="date"
                    value={p.dataPagamento ?? ""}
                    required
                    disabled={bloqueado}
                    onChange={(e) =>
                      ajustar(indice, { dataPagamento: e.target.value })
                    }
                  />
                </Campo>
              )}
              {opcao?.recebeEvento && (
                <SelecaoOpcoes
                  nome="Evento"
                  itens={opcoes.eventos}
                  valor={p.contratoEventoId}
                  mudar={(id) => ajustar(indice, { contratoEventoId: id })}
                  requerido
                />
              )}
              {opcao?.recebeIndexador && (
                <>
                  <SelecaoOpcoes
                    nome="Indexador"
                    itens={opcoes.indexadores}
                    valor={p.contratoIndexadorId}
                    mudar={(id) => ajustar(indice, { contratoIndexadorId: id })}
                    requerido
                  />
                  <Campo nome="Complemento do indexador">
                    <Input
                      value={p.complementoIndexador ?? ""}
                      onChange={(e) =>
                        ajustar(indice, {
                          complementoIndexador: e.target.value,
                        })
                      }
                      required
                    />
                  </Campo>
                  <SelecaoOpcoes
                    nome="Unidade do indexador"
                    itens={opcoes.unidades}
                    valor={p.unidadeIndexadorId}
                    mudar={(id) => ajustar(indice, { unidadeIndexadorId: id })}
                  />
                </>
              )}
              <Campo nome="Número de parcelas">
                <Input
                  type="number"
                  min={1}
                  max={2000}
                  required
                  value={p.numeroParcelas}
                  disabled={bloqueado}
                  onChange={(e) =>
                    ajustar(indice, { numeroParcelas: Number(e.target.value) })
                  }
                />
              </Campo>
            </div>
            {p.id && (
              <Campo nome="Descritivo">
                <Textarea
                  value={p.regerarDescritivo ? "" : (p.descritivo ?? "")}
                  disabled={p.regerarDescritivo}
                  onChange={(e) =>
                    ajustar(indice, {
                      descritivo: e.target.value,
                      regerarDescritivo: false,
                    })
                  }
                />
              </Campo>
            )}
            <div className="flex flex-wrap gap-2">
              {p.id && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    ajustar(indice, { regerarDescritivo: !p.regerarDescritivo })
                  }
                >
                  {p.regerarDescritivo
                    ? "Manter descritivo"
                    : "Regerar descritivo"}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                aria-label={"Remover pagamento " + (indice + 1)}
                disabled={bloqueado}
                onClick={() =>
                  mudar(pagamentos.filter((_, id) => id !== indice))
                }
              >
                <Trash2 size={16} /> Remover
              </Button>
            </div>
          </fieldset>
        );
      })}
      <div>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            mudar([
              ...pagamentos,
              { contratoOpcaoPagamentoId: "", numeroParcelas: 1 },
            ])
          }
          disabled={!opcoes.opcoes.length}
        >
          <Plus size={16} /> Adicionar pagamento
        </Button>
      </div>
      {!opcoes.opcoes.length && (
        <EmptyState title="Nenhuma opção de pagamento cadastrada" />
      )}
    </section>
  );
}

function Selecionadas({
  itens,
  nome,
  editar,
  mudar,
}: {
  itens: PercentualPessoa[];
  nome: string;
  editar: boolean;
  mudar: (itens: PercentualPessoa[]) => void;
}) {
  if (!itens.length) return null;
  return (
    <ul className="grid gap-2">
      {itens.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2"
        >
          <span className="min-w-0 flex-1 break-words text-sm">
            {item.nome}
          </span>
          {editar && (
            <Input
              className="w-24"
              aria-label={"Percentual de " + item.nome}
              inputMode="decimal"
              value={item.percentual}
              onChange={(e) =>
                mudar(
                  itens.map((p) =>
                    p.id === item.id ? { ...p, percentual: e.target.value } : p,
                  ),
                )
              }
            />
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-destructive"
            aria-label={"Remover " + nome + " " + item.nome}
            onClick={() => mudar(itens.filter(({ id }) => id !== item.id))}
          >
            <Trash2 size={16} />
          </Button>
        </li>
      ))}
    </ul>
  );
}

type RetornoContrato = Registro & {
  documentos?: Documento[];
  pendenciaDocumentos?: string;
  pendenciaProcesso?: string;
};

export function FormContrato({
  opcoes,
  inicial,
  assistente = false,
  aoSalvar,
  podeStatus = false,
  podePre = false,
  podeRepasses = false,
}: {
  opcoes: Opcoes;
  inicial?: Detalhe;
  assistente?: boolean;
  aoSalvar?: (registro: Registro) => void;
  podeStatus?: boolean;
  podePre?: boolean;
  podeRepasses?: boolean;
}) {
  const [etapa, setEtapa] = useState(0);
  const [objeto, setObjeto] = useState(inicial?.objeto ?? "");
  const [ano, setAno] = useState(Number(dataISOEmSP(new Date()).slice(0, 4)));
  const [tipo, setTipo] = useState(inicial?.tipoProcessoId ?? "");
  const [area, setArea] = useState(inicial?.areaId ?? "");
  const [assunto, setAssunto] = useState(inicial?.assuntoId ?? "");
  const [envolvimento, setEnvolvimento] = useState(
    inicial?.envolvimentoId ?? "",
  );
  const [status, setStatus] = useState<string>(inicial?.status ?? "");
  const [clientes, setClientes] = useState<PercentualPessoa[]>(
    inicial?.clientes.map((p) => ({
      id: p.clienteId,
      nome: p.nome,
      percentual: p.percentual ?? "",
    })) ?? [],
  );
  const [representantes, setRepresentantes] = useState<PercentualPessoa[]>(
    inicial?.representantes.map((p) => ({ ...p, percentual: "" })) ?? [],
  );
  const [repasses, setRepasses] = useState<PercentualPessoa[]>(
    inicial?.repasses.map((p) => ({
      id: p.pessoaId,
      nome: p.nome,
      percentual: p.percentual ?? "",
    })) ?? [],
  );
  const [pagamentos, setPagamentos] = useState<Pagamento[]>(
    inicial?.pagamentos ?? [],
  );
  const [modelos, setModelos] = useState<string[]>([]);
  const [criarPreProcesso, setPre] = useState(false);
  const [aviso, setAviso] = useState("");
  const [resultado, setResultado] = useState<RetornoContrato>();
  const acao = usarAcao();

  function proxima(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!objeto.trim()) {
      setAviso("Informe o objeto do contrato.");
      return;
    }
    if ((!assistente || etapa >= 1) && !clientes.length) {
      setAviso("Selecione pelo menos um cliente.");
      return;
    }
    setAviso("");
    if (assistente && etapa < etapas.length - 1) {
      setEtapa(etapa + 1);
      return;
    }
    void acao.executar(
      async () => {
        const comuns = {
          objeto,
          tipoProcessoId: tipo || null,
          areaId: area || null,
          assuntoId: assunto || null,
          envolvimentoId: envolvimento || null,
          pagamentos: pagamentos.map((p) =>
            pagamentoParaGravar(
              p,
              inicial?.pagamentos.find(({ id }) => id === p.id)?.descritivo,
            ),
          ),
          repasses:
            podeRepasses && (repasses.length || inicial)
              ? repasses.map(({ id, percentual }) => ({
                  pessoaId: id,
                  percentual,
                }))
              : undefined,
        };
        const corpo = assistente
          ? {
              ...comuns,
              clientesIds: clientes.map(({ id }) => id),
              modelosIds: modelos,
              criarPreProcesso,
            }
          : {
              ...comuns,
              ano: inicial ? undefined : ano,
              status: status || undefined,
              representantesIds: representantes.map(({ id }) => id),
              clientes: clientes.map(({ id, percentual }) => ({
                clienteId: id,
                percentual,
              })),
            };
        const salvo = await enviar<RetornoContrato>(
          assistente
            ? "registro/gerar"
            : inicial
              ? "registro/" + inicial.id
              : "registro",
          corpo,
        );
        setResultado(salvo);
        aoSalvar?.(salvo);
      },
      assistente ? "Contrato gerado." : "Contrato salvo.",
    );
  }
  if (assistente && resultado)
    return (
      <Cartao>
        <p role="status">Contrato {resultado.numero} gerado.</p>
        {[resultado.pendenciaDocumentos, resultado.pendenciaProcesso]
          .filter(Boolean)
          .map((pendencia, i) => (
            <p key={i} role="alert" className="text-sm text-destructive">
              {pendencia}
            </p>
          ))}
        {acao.feedback}
        {Boolean(resultado.documentos?.length) && (
          <ul className="grid gap-2 py-2">
            {resultado.documentos?.map((item) => {
              const arquivo =
                base +
                `registro/${resultado.id}/documentos-assistente/${item.id}`;
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span>{item.nome ?? "Documento gerado"}</span>
                  <Button asChild variant="outline" size="sm">
                    <a href={arquivo + "/docx"}>Baixar Word</a>
                  </Button>
                  {item.arquivoPdfId && (
                    <Button asChild variant="outline" size="sm">
                      <a href={arquivo + "/pdf"}>Baixar PDF</a>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={"/contratos?contrato=" + resultado.id}>
              Abrir contrato
            </Link>
          </Button>
          {resultado.pendenciaDocumentos && (
            <Button
              variant="outline"
              disabled={acao.ocupado}
              onClick={() => {
                void acao.executar(async () => {
                  const documentos = await enviar<Documento[]>(
                    `registro/${resultado.id}/documentos-assistente`,
                    { modelosIds: modelos },
                  );
                  setResultado({
                    ...resultado,
                    documentos,
                    pendenciaDocumentos: undefined,
                  });
                }, "Documentos gerados.");
              }}
            >
              Tentar gerar documentos novamente
            </Button>
          )}
          <Button
            variant="outline"
            disabled={acao.ocupado}
            onClick={() => window.location.reload()}
          >
            Gerar outro contrato
          </Button>
        </div>
      </Cartao>
    );
  return (
    <form onSubmit={proxima} aria-busy={acao.ocupado} className="grid gap-5">
      {assistente && (
        <ol
          aria-label="Etapas do contrato"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {etapas.map((nome, i) => (
            <li
              key={nome}
              aria-current={etapa === i ? "step" : undefined}
              className={
                etapa === i
                  ? "rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
                  : "rounded-md bg-muted px-3 py-2 text-sm text-foreground"
              }
            >
              {nome}
            </li>
          ))}
        </ol>
      )}
      {(!assistente || etapa === 0) && (
        <section className="grid gap-3">
          <Campo nome="Objeto do contrato">
            <Textarea
              required
              value={objeto}
              onChange={(e) => setObjeto(e.target.value)}
            />
          </Campo>
          <div className="grid gap-3 sm:grid-cols-2">
            {!assistente && !inicial && (
              <Campo nome="Ano de referência">
                <Input
                  type="number"
                  required
                  value={ano}
                  onChange={(e) => setAno(Number(e.target.value))}
                />
              </Campo>
            )}
            {podeStatus && !assistente && (
              <Campo nome="Status">
                <Selecao
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Gerado por padrão</option>
                  {Object.entries(rotulosStatus).map(([id, nome]) => (
                    <option key={id} value={id}>
                      {nome}
                    </option>
                  ))}
                </Selecao>
              </Campo>
            )}
            <SelecaoOpcoes
              nome="Tipo de processo"
              itens={opcoes.tipos}
              valor={tipo}
              mudar={(v) => {
                setTipo(v);
                setEnvolvimento("");
              }}
            />
            <SelecaoOpcoes
              nome="Envolvimento"
              itens={opcoes.envolvimentos.filter(
                (i) => i.tipoProcessoId === tipo,
              )}
              valor={envolvimento}
              mudar={setEnvolvimento}
            />
            <SelecaoOpcoes
              nome="Área"
              itens={opcoes.areas}
              valor={area}
              mudar={(v) => {
                setArea(v);
                setAssunto("");
              }}
            />
            <SelecaoOpcoes
              nome="Assunto"
              itens={opcoes.assuntos.filter((i) => i.areaId === area)}
              valor={assunto}
              mudar={setAssunto}
            />
          </div>
        </section>
      )}
      {(!assistente || etapa === 1) && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">Clientes</h2>
          <BuscaPessoa
            adicionar={(p) =>
              setClientes([
                ...clientes,
                { ...p, percentual: clientes.length ? "" : "100" },
              ])
            }
            excluidos={clientes.map(({ id }) => id)}
          />
          <Selecionadas
            itens={clientes}
            nome="cliente"
            editar={!assistente}
            mudar={setClientes}
          />
          {!assistente && (
            <>
              <h2 className="text-lg font-semibold">Representantes</h2>
              <BuscaPessoa
                recurso="representantes"
                adicionar={(p) =>
                  setRepresentantes([
                    ...representantes,
                    { ...p, percentual: "" },
                  ])
                }
                excluidos={representantes.map(({ id }) => id)}
              />
              <Selecionadas
                itens={representantes}
                nome="representante"
                editar={false}
                mudar={setRepresentantes}
              />
            </>
          )}
        </section>
      )}
      {(!assistente || etapa === 2) && (
        <section className="grid gap-3">
          {!assistente && <h2 className="text-lg font-semibold">Pagamentos</h2>}
          <GradePagamentos
            opcoes={opcoes}
            pagamentos={pagamentos}
            mudar={setPagamentos}
          />
          {podeRepasses && (
            <details className="rounded-md border border-border p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                Repasse
              </summary>
              <div className="mt-3 grid gap-2">
                <BuscaPessoa
                  recurso="repasses"
                  adicionar={(p) =>
                    setRepasses([
                      ...repasses,
                      { ...p, percentual: repasses.length ? "" : "100" },
                    ])
                  }
                  excluidos={repasses.map(({ id }) => id)}
                />
                <Selecionadas
                  itens={repasses}
                  nome="profissional"
                  editar
                  mudar={setRepasses}
                />
              </div>
            </details>
          )}
        </section>
      )}
      {assistente && etapa === 3 && (
        <section className="grid gap-3">
          <Modelos origem="modelos" selecao={modelos} selecionar={setModelos} />
          {podePre && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={criarPreProcesso}
                onChange={(e) => setPre(e.target.checked)}
              />{" "}
              Criar pré-processo
            </label>
          )}
        </section>
      )}
      {aviso && (
        <p role="alert" className="text-sm text-destructive">
          {aviso}
        </p>
      )}
      {acao.feedback}
      <div className="flex flex-wrap gap-2">
        {assistente && etapa > 0 && (
          <Button
            type="button"
            variant="outline"
            disabled={acao.ocupado}
            onClick={() => {
              setEtapa(etapa - 1);
              setAviso("");
            }}
          >
            Etapa anterior
          </Button>
        )}
        <Button disabled={acao.ocupado} type="submit">
          {assistente
            ? etapa === etapas.length - 1
              ? "Gerar contrato"
              : "Próxima etapa"
            : "Salvar contrato"}
        </Button>
      </div>
    </form>
  );
}

export function AssistenteContrato({
  podePre,
  podeRepasses,
}: {
  podePre: boolean;
  podeRepasses: boolean;
}) {
  const [versao, recarregar] = usarVersao();
  const consulta = usarDados<Opcoes>(base + "opcoes", versao);
  return (
    <PageContainer>
      <PageHeader title="Gerar contrato" />
      <EstadoConsulta consulta={consulta} carregar={recarregar}>
        {(opcoes) => (
          <Cartao>
            <FormContrato
              opcoes={opcoes}
              assistente
              podePre={podePre}
              podeRepasses={podeRepasses}
            />
          </Cartao>
        )}
      </EstadoConsulta>
    </PageContainer>
  );
}
