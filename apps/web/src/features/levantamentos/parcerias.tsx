"use client";

import {
  Badge,
  Button,
  ConfigurableTable,
  ConfirmDialog,
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
  type ColunaDef,
} from "@curciol/ui";
import { Money } from "@curciol/shared/money";
import { ArrowDown, ArrowUp, Download, Eraser, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ErroApi } from "../../lib/api-cliente";
import { Painel } from "../processos/comum";
import {
  apiLevantamentos,
  CampoLev,
  enviarLevantamento,
  EstadoLevantamentos,
  SeletorLev,
  usarLevantamentos,
  usarListaLevantamentos,
  type Opcao,
} from "./comum";

type Tipo = "FIXA" | "TEMPORAL";
type Nivel = "FIXO" | "MARCO1" | "MARCO2" | "MARCO12";
type Parceria = {
  id: string;
  nome: string;
  tipo: Tipo;
  ativo: boolean;
  participantes: number;
};
type Participante = {
  chave: number;
  pessoaId: string;
  nivel: Nivel;
  percentual: string;
  percentualAntes: string;
  percentualEntre: string;
  percentualDepois: string;
  recebeResiduo: boolean;
};
type Ficha = Omit<Parceria, "participantes"> & {
  marco1: string | null;
  marco2: string | null;
  participantes: Omit<Participante, "chave">[];
};
type Acoes = {
  criar: boolean;
  editar: boolean;
  excluir: boolean;
  exportar: boolean;
};
const niveis = [
  { id: "FIXO", nome: "Fixo" },
  { id: "MARCO1", nome: "Nível 1" },
  { id: "MARCO2", nome: "Nível 2" },
  { id: "MARCO12", nome: "Níveis 1 e 2" },
];
const tipos = [
  { id: "FIXA", nome: "Fixa" },
  { id: "TEMPORAL", nome: "Por tempo" },
];
const novo = (chave: number, recebeResiduo = false): Participante => ({
  chave,
  pessoaId: "",
  nivel: "FIXO",
  percentual: "",
  percentualAntes: "",
  percentualEntre: "",
  percentualDepois: "",
  recebeResiduo,
});
function percentual(valor?: string | null) {
  return valor == null
    ? ""
    : Money.of(valor)
        .times("100")
        .toString(6)
        .replace(/0+$/u, "")
        .replace(/\.$/u, "");
}

function FormularioParceria({
  ficha,
  acoes,
  fechar,
  atualizar,
}: {
  ficha?: Ficha;
  acoes: Acoes;
  fechar: () => void;
  atualizar: () => void;
}) {
  const [tipo, mudarTipo] = useState<Tipo>(ficha?.tipo ?? "FIXA");
  const [linhas, mudarLinhas] = useState<Participante[]>(
    () =>
      ficha?.participantes.map((p, i) => ({
        ...p,
        chave: i,
        percentual: percentual(p.percentual),
        percentualAntes: percentual(p.percentualAntes),
        percentualEntre: percentual(p.percentualEntre),
        percentualDepois: percentual(p.percentualDepois),
      })) ?? [novo(0, true)],
  );
  const [proxima, mudarProxima] = useState(linhas.length);
  const [busca, mudarBusca] = useState("");
  const [pendente, mudarPendente] = useState(false);
  const [erro, mudarErro] = useState("");
  const pessoas = usarLevantamentos<Opcao[]>(
    "parcerias/pessoas?q=" + encodeURIComponent(busca),
  );
  const editavel = ficha ? acoes.editar : acoes.criar;
  function modificar(chave: number, mudancas: Partial<Participante>) {
    mudarLinhas((lista) =>
      lista.map((p) =>
        p.chave === chave
          ? { ...p, ...mudancas }
          : mudancas.recebeResiduo
            ? { ...p, recebeResiduo: false }
            : p,
      ),
    );
  }
  function mover(i: number, delta: number) {
    mudarLinhas((lista) => {
      const ordem = [...lista];
      const [linha] = ordem.splice(i, 1);
      ordem.splice(i + delta, 0, linha);
      return ordem;
    });
  }
  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (pendente) return;
    const campos = new FormData(evento.currentTarget);
    mudarPendente(true);
    mudarErro("");
    try {
      await enviarLevantamento("parcerias" + (ficha ? "/" + ficha.id : ""), {
        nome: campos.get("nome"),
        tipo,
        ativo: campos.get("ativo") === "on",
        marco1: tipo === "TEMPORAL" ? campos.get("marco1") || null : null,
        marco2: tipo === "TEMPORAL" ? campos.get("marco2") || null : null,
        participantes: linhas.map((p) => ({
          pessoaId: p.pessoaId || null,
          nivel: tipo === "TEMPORAL" ? p.nivel : "FIXO",
          percentual: tipo === "FIXA" ? p.percentual || null : null,
          percentualAntes:
            tipo === "TEMPORAL" ? p.percentualAntes || null : null,
          percentualEntre:
            tipo === "TEMPORAL" && p.nivel === "MARCO12"
              ? p.percentualEntre || null
              : null,
          percentualDepois:
            tipo === "TEMPORAL" && p.nivel !== "FIXO"
              ? p.percentualDepois || null
              : null,
          recebeResiduo: p.recebeResiduo,
        })),
      });
      atualizar();
      fechar();
    } catch (falha) {
      mudarErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível gravar a parceria.",
      );
    } finally {
      mudarPendente(false);
    }
  }
  return (
    <form className="grid gap-4 pb-4" onSubmit={salvar}>
      <fieldset disabled={!editavel || pendente} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoLev
            name="nome"
            rotulo="Nome"
            defaultValue={ficha?.nome}
            maxLength={120}
            required
          />
          <SeletorLev
            rotulo="Tipo"
            opcoes={tipos}
            value={tipo}
            required
            onChange={(e) => mudarTipo(e.target.value as Tipo)}
          />
          {tipo === "TEMPORAL" && (
            <>
              <CampoLev
                rotulo="Primeiro marco"
                name="marco1"
                type="date"
                required
                defaultValue={ficha?.marco1 ?? "2016-11-01"}
              />
              <CampoLev
                rotulo="Segundo marco"
                name="marco2"
                type="date"
                required
                defaultValue={ficha?.marco2 ?? "2018-06-01"}
              />
            </>
          )}
        </div>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="ativo"
            defaultChecked={ficha?.ativo ?? true}
          />{" "}
          Ativa
        </label>
        <CampoLev
          rotulo="Buscar pessoa para adicionar"
          value={busca}
          onChange={(e) => mudarBusca(e.target.value)}
        />
        {pessoas.erro ? (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível buscar pessoas.
          </p>
        ) : null}
        <div className="grid gap-3">
          {linhas.map((p, i) => {
            const opcoes = pessoas.dados ?? [];
            const selecionada =
              p.pessoaId && !opcoes.some((v) => v.id === p.pessoaId)
                ? [{ id: p.pessoaId, nome: "Pessoa " + p.pessoaId }, ...opcoes]
                : opcoes;
            const campo = (
              chave:
                | "percentual"
                | "percentualAntes"
                | "percentualEntre"
                | "percentualDepois",
              rotulo: string,
            ) => (
              <CampoLev
                rotulo={rotulo}
                inputMode="decimal"
                value={p[chave]}
                onChange={(e) =>
                  modificar(p.chave, { [chave]: e.target.value })
                }
                required
              />
            );
            return (
              <div
                key={p.chave}
                className="grid gap-3 rounded-lg border border-border p-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <SeletorLev
                    rotulo="Pessoa"
                    opcoes={selecionada}
                    value={p.pessoaId}
                    onChange={(e) =>
                      modificar(p.chave, { pessoaId: e.target.value })
                    }
                    required
                  />
                  {tipo === "FIXA" ? (
                    campo("percentual", "Percentual (%)")
                  ) : (
                    <>
                      <SeletorLev
                        rotulo="Nível"
                        opcoes={niveis}
                        value={p.nivel}
                        onChange={(e) =>
                          modificar(p.chave, { nivel: e.target.value as Nivel })
                        }
                        required
                      />
                      {campo("percentualAntes", "Antes do primeiro marco (%)")}
                      {p.nivel === "MARCO12" &&
                        campo("percentualEntre", "Entre os marcos (%)")}
                      {p.nivel !== "FIXO" &&
                        campo(
                          "percentualDepois",
                          "Depois do segundo marco (%)",
                        )}
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="residuo"
                      checked={p.recebeResiduo}
                      onChange={() =>
                        modificar(p.chave, { recebeResiduo: true })
                      }
                    />{" "}
                    Recebe a diferença de centavos
                  </label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Mover participante para cima"
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Mover participante para baixo"
                      disabled={i === linhas.length - 1}
                      onClick={() => mover(i, 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Remover participante"
                      onClick={() =>
                        mudarLinhas(
                          linhas.filter((item) => item.chave !== p.chave),
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              mudarLinhas([...linhas, novo(proxima)]);
              mudarProxima(proxima + 1);
            }}
          >
            <Plus /> Adicionar participante
          </Button>
        </div>
      </fieldset>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {ficha && acoes.excluir && (
          <ConfirmDialog
            destructive
            title="Excluir parceria"
            description="A parceria ficará indisponível para novos levantamentos."
            trigger={
              <Button type="button" variant="destructive">
                Excluir parceria
              </Button>
            }
            onConfirm={async () => {
              await enviarLevantamento("parcerias/" + ficha.id + "/excluir", {
                confirmado: true,
              });
              atualizar();
              fechar();
            }}
          />
        )}
        <Button type="button" variant="outline" onClick={fechar}>
          Fechar
        </Button>
        {editavel && (
          <Button type="submit" disabled={pendente}>
            Salvar parceria
          </Button>
        )}
      </div>
    </form>
  );
}

export function ParceriasLevantamento({ acoes }: { acoes: Acoes }) {
  const [versaoFiltros, mudarVersaoFiltros] = useState(0);
  const [busca, mudarBusca] = useState("");
  const [selecionada, selecionar] = useState<string>();
  const [versao, mudarVersao] = useState(0);
  const lista = usarListaLevantamentos<Parceria>(
    "parcerias",
    {},
    busca,
    versao,
    (filtros) => filtros,
  );
  const filtrada = Boolean(busca.trim() || Object.keys(lista.query.filters ?? {}).length);
  const detalhe = usarLevantamentos<Ficha>(
    selecionada && selecionada !== "nova"
      ? "parcerias/" + selecionada
      : undefined,
    versao,
  );
  const atualizar = () => mudarVersao((n) => n + 1);
  const fechar = () => selecionar(undefined);
  const colunas: ColunaDef<Parceria>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          size="icon"
          variant="ghost"
          aria-label={"Abrir " + row.original.nome}
          onClick={() => selecionar(row.original.id)}
        >
          <Pencil />
        </Button>
      ),
    },
    { id: "nome", accessorKey: "nome", header: "Nome", identificadora: true, filtro: { tipo: "texto" } },
    {
      id: "tipo",
      accessorKey: "tipo",
      header: "Tipo",
      filtro: { tipo: "opcoes", opcoes: tipos.map(({ id, nome }) => ({ valor: id, rotulo: nome })) },
      cell: ({ row }) => (row.original.tipo === "FIXA" ? "Fixa" : "Por tempo"),
    },
    {
      id: "participantes",
      accessorKey: "participantes",
      header: "Participantes",
      numerica: true,
      filtro: { tipo: "inteiro" },
    },
    {
      id: "ativo",
      accessorKey: "ativo",
      header: "Situação",
      filtro: { tipo: "opcoes", opcoes: [{ valor: "sim", rotulo: "Ativa" }, { valor: "nao", rotulo: "Inativa" }] },
      cell: ({ row }) => (
        <Badge variant={row.original.ativo ? "active" : "default"}>
          {row.original.ativo ? "Ativa" : "Inativa"}
        </Badge>
      ),
    },
  ];
  const semPermissao =
    lista.consulta.erro instanceof ErroApi &&
    lista.consulta.erro.status === 403;
  return (
    <PageContainer>
      <PageHeader
        title="Parcerias de levantamento"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {acoes.exportar && (
              <details className="rounded-md border border-border px-3 py-2 text-sm">
                <summary className="cursor-pointer font-medium">
                  <Download size={16} className="mr-2 inline" aria-hidden /> Exportar
                </summary>
                <ul className="mt-2 flex gap-3">
                  {["pdf", "xlsx", "csv"].map((formato) => (
                    <li key={formato}>
                      <a
                        className="underline"
                        href={
                          apiLevantamentos +
                          "parcerias/relatorio/" +
                          formato +
                          "?" +
                          lista.parametros.toString()
                        }
                      >
                        {formato.toUpperCase()}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {acoes.criar && (
              <Button onClick={() => selecionar("nova")}>
                <Plus /> Cadastrar parceria
              </Button>
            )}
          </div>
        }
      />
      {semPermissao ? (
        <NoPermissionState />
      ) : (
        <ConfigurableTable
          key={versaoFiltros}
          limpezaExterna
          listKey="parcerias-levantamento"
          columns={colunas}
          data={lista.consulta.dados ?? { itens: [], total: 0, ...lista.query }}
          onChange={lista.mudar}
          loading={lista.consulta.carregando}
          error={lista.consulta.erro}
          onRetry={atualizar}
          empty={
            <EmptyState
              title={
                filtrada
                  ? "Nenhuma parceria para os filtros"
                  : "Nenhuma parceria cadastrada"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-end gap-2">
              <CampoLev
                rotulo="Buscar parceria"
                type="search"
                value={busca}
                onChange={(e) => mudarBusca(e.target.value)}
                placeholder="Buscar nome da parceria"
              />
              {filtrada && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    mudarBusca("");
                    lista.mudar({ page: 1, pageSize: lista.query.pageSize });
                    mudarVersaoFiltros((v) => v + 1);
                  }}
                >
                  <Eraser aria-hidden /> Limpar filtros
                </Button>
              )}
            </div>
          }
        />
      )}
      <Painel
        aberto={Boolean(selecionada)}
        fechar={fechar}
        titulo={
          selecionada === "nova"
            ? "Cadastrar parceria"
            : "Parceria de levantamento"
        }
        descricao="Defina os percentuais e quem recebe a diferença de centavos."
      >
        {selecionada === "nova" ? (
          <FormularioParceria
            key="nova"
            acoes={acoes}
            fechar={fechar}
            atualizar={atualizar}
          />
        ) : (
          <EstadoLevantamentos consulta={detalhe} tentar={atualizar}>
            {(dados) => (
              <FormularioParceria
                key={dados.id}
                ficha={dados}
                acoes={acoes}
                fechar={fechar}
                atualizar={atualizar}
              />
            )}
          </EstadoLevantamentos>
        )}
      </Painel>
    </PageContainer>
  );
}
