"use client";

import { useEstadoListagem } from "@curciol/ui";
import {
  Button,
  ConfigurableTable,
  consultarTabelaLocal,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageContainer,
  PageHeader,
  Textarea,
  type ColunaDef,
  type TableQuery,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@curciol/ui";
import { Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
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
  rotulosStatus,
  Selecao,
  SelecaoOpcoes,
  type Opcao,
} from "./comum";

type Catalogo =
  | "configuracao"
  | "clones"
  | "status"
  | "opcoes-de-pagamento"
  | "eventos"
  | "indexadores"
  | "unidades"
  | "tipos-de-modelo"
  | "modelos-de-documento";
type Item = Opcao & {
  cor?: string;
  codigo?: string;
  recebeValor?: boolean;
  recebeData?: boolean;
  recebeEvento?: boolean;
  recebeIndexador?: boolean;
  descricao1?: string;
  descricaon?: string;
  simbolo?: string;
  extenso?: string;
  ativo?: boolean;
  tipoModeloDocumentoId?: string;
  clausulaPagamento?: number;
  aplicacoes?: string[];
  areasIds?: (string | null)[];
  variantes?: Record<string, Record<string, unknown> | null>;
};
type AcoesCatalogo = { criar: boolean; editar: boolean; excluir: boolean };
type Config = {
  qtd?: number;
  clausulaPagamento?: number;
  pessoaEscritorioId?: string | null;
};
const catalogoUrl = (recurso: Catalogo) => "catalogos/" + recurso;

function Checkbox({
  nome,
  valor,
  mudar,
}: {
  nome: string;
  valor: boolean;
  mudar: (valor: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={valor}
        onChange={(e) => mudar(e.target.checked)}
      />
      <span>{nome}</span>
    </label>
  );
}

const aplicacoes = [
  ["financeiro", "Financeiro"],
  ["atendimento", "Atendimento"],
  ["contrato", "Contrato"],
  ["processo", "Processo"],
  ["gerar", "Assistente de contrato"],
];
const rotulosVariantes = {
  pf: "Pessoa física",
  pj: "Pessoa jurídica",
  pfrep: "PF com representante",
  misto: "Misto",
};
type Variante = keyof typeof rotulosVariantes;
const baseFlags = [
  ["objeto", "Objeto"],
  ["informacoesPagamento", "Informações de pagamento"],
] as const;
const flagsPf = [
  ["cpf", "CPF"],
  ["rg", "RG e órgão emissor"],
  ["dataNascimento", "Data de nascimento"],
  ["nacionalidade", "Nacionalidade"],
  ["estadoCivil", "Estado civil"],
  ["profissao", "Profissão"],
  ["endereco", "Endereço principal"],
] as const;
const flagsPj = [
  ["cnpj", "CNPJ"],
  ["dataAbertura", "Data de abertura"],
  ["endereco", "Endereço principal"],
] as const;
const flagsRep = flagsPf.map(([chave, rotulo]) => [
  chave + "Rep",
  rotulo + " do representante",
]);
const prefixar = (
  prefixo: string,
  campos: readonly (readonly [string, string])[],
  rotulo: string,
) =>
  campos.map(([chave, nome]) => [
    prefixo + chave[0].toUpperCase() + chave.slice(1),
    nome + " " + rotulo,
  ]);
const flagsPorTipo = {
  pf: [...flagsPf],
  pj: [...flagsPj, ...flagsRep],
  pfrep: [...flagsPf, ...flagsRep],
  misto: [
    ...prefixar("pf", flagsPf, "da pessoa física"),
    ...prefixar("pj", flagsPj, "da pessoa jurídica"),
    ...prefixar("pjRep", flagsPf, "do representante da pessoa jurídica"),
  ],
};

function ArquivoVariante({
  id,
  tipo,
  atual,
  carregar,
}: {
  id: string;
  tipo: Variante;
  atual?: Record<string, unknown> | null;
  carregar: () => void;
}) {
  const [arquivo, setArquivo] = useState<File>();
  const [campos, setCampos] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      [...baseFlags, ...flagsPorTipo[tipo]].map(([chave]) => [
        chave,
        atual?.[chave] === true,
      ]),
    ),
  );
  const acao = usarAcao();
  return (
    <form
      className="grid gap-3 rounded-lg border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void acao.executar(async () => {
          const dado = new FormData();
          if (arquivo) dado.append("arquivo", arquivo);
          for (const [chave, valor] of Object.entries(campos))
            dado.append(chave, String(valor));
          await enviar(
            "catalogos/modelos-de-documento/" + id + "/" + tipo,
            dado,
          );
          carregar();
        }, "Variante salva.");
      }}
    >
      <h3 className="text-sm font-semibold">{rotulosVariantes[tipo]}</h3>
      <Campo nome={"Word · " + rotulosVariantes[tipo]}>
        <Input
          type="file"
          accept=".docx"
          required={!atual}
          onChange={(e) => setArquivo(e.target.files?.[0])}
        />
      </Campo>
      <fieldset className="grid gap-1 sm:grid-cols-2">
        <legend className="text-sm font-medium">Campos obrigatórios</legend>
        {[...baseFlags, ...flagsPorTipo[tipo]].map(([chave, rotulo]) => (
          <Checkbox
            key={chave}
            nome={rotulo}
            valor={campos[chave] ?? false}
            mudar={(v) => setCampos({ ...campos, [chave]: v })}
          />
        ))}
      </fieldset>
      {acao.feedback}
      <Button
        type="submit"
        variant="outline"
        className="justify-self-start"
        disabled={acao.ocupado}
      >
        Salvar variante
      </Button>
    </form>
  );
}

function FormCatalogo({
  recurso,
  item,
  fechar,
  atualizar,
}: {
  recurso: Catalogo;
  item?: Item;
  fechar: () => void;
  atualizar: (id?: string) => void;
}) {
  const [valores, setValores] = useState(item ?? { id: "", nome: "" });
  const [tipoVariante, setTipoVariante] = useState<Variante>("pf");
  const [versao, recarregar] = usarVersao();
  const conjunto = usarDados<{ tipos: Opcao[]; areas: Opcao[] }>(
    recurso === "modelos-de-documento"
      ? base + "catalogos/modelos-de-documento/opcoes"
      : undefined,
    versao,
  );
  const detalhe = usarDados<Item>(
    recurso === "modelos-de-documento" && item?.id
      ? base + "catalogos/modelos-de-documento/" + item.id
      : undefined,
    versao,
  );
  const acao = usarAcao();
  const mudar = (p: Partial<Item>) => setValores({ ...valores, ...p });
  const salvar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void acao.executar(async () => {
      const nome = valores.nome;
      const dados =
        recurso === "status"
          ? { nome, cor: valores.cor || null, codigo: valores.codigo || null }
          : recurso === "opcoes-de-pagamento"
            ? {
                nome,
                descricao1: valores.descricao1 ?? "",
                descricaon: valores.descricaon ?? "",
                recebeValor: valores.recebeValor ?? false,
                recebeData: valores.recebeData ?? false,
                recebeEvento: valores.recebeEvento ?? false,
                recebeIndexador: valores.recebeIndexador ?? false,
              }
            : recurso === "unidades"
              ? {
                  nome,
                  simbolo: valores.simbolo ?? "",
                  extenso: valores.extenso ?? "",
                }
              : recurso === "modelos-de-documento"
                ? {
                    nome,
                    ativo: valores.ativo ?? true,
                    tipoModeloDocumentoId: valores.tipoModeloDocumentoId ?? "",
                    clausulaPagamento: valores.clausulaPagamento || null,
                    aplicacoes: valores.aplicacoes ?? item?.aplicacoes ?? [],
                    areasIds: valores.areasIds ?? item?.areasIds ?? [],
                  }
                : { nome };
      const resultado = await enviar<Item>(
        catalogoUrl(recurso) + (item?.id ? "/" + item.id : ""),
        dados,
      );
      atualizar(recurso === "modelos-de-documento" ? resultado.id : undefined);
      if (recurso !== "modelos-de-documento") fechar();
    });
  };
  return (
    <div className="grid gap-4">
      <form onSubmit={salvar} className="grid gap-3">
        <Campo nome="Nome">
          <Input
            value={valores.nome}
            required
            maxLength={255}
            onChange={(e) => mudar({ nome: e.target.value })}
          />
        </Campo>
        {recurso === "status" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo nome="Código operacional">
              <Selecao
                value={valores.codigo ?? ""}
                onChange={(e) => mudar({ codigo: e.target.value })}
              >
                <option value="">Sem código</option>
                {Object.entries(rotulosStatus).map(([codigo, nome]) => (
                  <option key={codigo} value={codigo}>
                    {nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo nome="Cor">
              <Input
                type="color"
                value={valores.cor || "#1686a7"}
                onChange={(e) => mudar({ cor: e.target.value })}
              />
            </Campo>
          </div>
        )}
        {recurso === "opcoes-de-pagamento" && (
          <>
            <div className="grid gap-1 sm:grid-cols-2">
              {(
                [
                  ["recebeValor", "Recebe valor"],
                  ["recebeData", "Recebe data"],
                  ["recebeEvento", "Recebe evento"],
                  ["recebeIndexador", "Recebe indexador"],
                ] as const
              ).map(([chave, rotulo]) => (
                <Checkbox
                  key={chave}
                  nome={rotulo}
                  valor={valores[chave] ?? false}
                  mudar={(v) => mudar({ [chave]: v })}
                />
              ))}
            </div>
            <Campo nome="Descrição para uma parcela">
              <Textarea
                required
                value={valores.descricao1 ?? ""}
                onChange={(e) => mudar({ descricao1: e.target.value })}
              />
            </Campo>
            <Campo nome="Descrição para várias parcelas">
              <Textarea
                required
                value={valores.descricaon ?? ""}
                onChange={(e) => mudar({ descricaon: e.target.value })}
              />
            </Campo>
            <details className="text-sm">
              <summary className="cursor-pointer">
                Marcadores de pagamento
              </summary>
              <p className="mt-2 break-words font-mono text-xs text-muted-foreground">
                [opcao_pagamento] [valor] [valor_extenso] [data] [data_extenso]
                [numero_parcelas] [numero_parcelas_extenso] [numero_indexador]
                [numero_indexador_extenso] [unidade_indexador]
                [unidade_indexador_extenso] [indexador] [evento]
              </p>
            </details>
          </>
        )}
        {recurso === "unidades" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo nome="Símbolo">
              <Input
                maxLength={10}
                value={valores.simbolo ?? ""}
                onChange={(e) => mudar({ simbolo: e.target.value })}
              />
            </Campo>
            <Campo nome="Por extenso">
              <Input
                maxLength={255}
                value={valores.extenso ?? ""}
                onChange={(e) => mudar({ extenso: e.target.value })}
              />
            </Campo>
          </div>
        )}
        {recurso === "modelos-de-documento" && (
          <EstadoConsulta consulta={conjunto} carregar={recarregar}>
            {({ tipos, areas }) => (
              <div className="grid gap-3">
                <SelecaoOpcoes
                  nome="Tipo de modelo"
                  itens={tipos}
                  valor={valores.tipoModeloDocumentoId}
                  mudar={(v) => mudar({ tipoModeloDocumentoId: v })}
                  requerido
                />
                <Campo nome="Número da cláusula de pagamento">
                  <Input
                    type="number"
                    min={1}
                    value={valores.clausulaPagamento ?? ""}
                    onChange={(e) =>
                      mudar({
                        clausulaPagamento: Number(e.target.value) || undefined,
                      })
                    }
                  />
                </Campo>
                <Checkbox
                  nome="Modelo ativo"
                  valor={valores.ativo ?? true}
                  mudar={(v) => mudar({ ativo: v })}
                />
                <fieldset className="grid gap-1 sm:grid-cols-2">
                  <legend className="text-sm font-semibold">Aplicações</legend>
                  {aplicacoes.map(([id, nome]) => (
                    <Checkbox
                      key={id}
                      nome={nome}
                      valor={(valores.aplicacoes ?? []).includes(id)}
                      mudar={(v) => {
                        const atuais = valores.aplicacoes ?? [];
                        mudar({
                          aplicacoes: v
                            ? [...atuais, id]
                            : atuais.filter((item) => item !== id),
                        });
                      }}
                    />
                  ))}
                </fieldset>
                <fieldset className="grid gap-1 sm:grid-cols-2">
                  <legend className="text-sm font-semibold">
                    Áreas que usam o modelo padrão
                  </legend>
                  {[{ id: null, nome: "Sem área" }, ...areas].map(
                    ({ id, nome }) => (
                      <Checkbox
                        key={id ?? "sem-area"}
                        nome={nome}
                        valor={(valores.areasIds ?? []).includes(id)}
                        mudar={(v) => {
                          const atuais = valores.areasIds ?? [];
                          mudar({
                            areasIds: v
                              ? [...atuais, id]
                              : atuais.filter((item) => item !== id),
                          });
                        }}
                      />
                    ),
                  )}
                </fieldset>
              </div>
            )}
          </EstadoConsulta>
        )}
        {acao.feedback}
        <Button
          type="submit"
          className="justify-self-start"
          disabled={acao.ocupado}
        >
          Salvar cadastro
        </Button>
      </form>
      {recurso === "modelos-de-documento" && item?.id && (
        <EstadoConsulta consulta={detalhe} carregar={recarregar}>
          {(d) => (
            <section className="grid gap-3">
              <Campo nome="Variante do modelo">
                <Selecao
                  value={tipoVariante}
                  onChange={(e) => setTipoVariante(e.target.value as Variante)}
                >
                  {Object.entries(rotulosVariantes).map(([id, nome]) => (
                    <option key={id} value={id}>
                      {nome}
                    </option>
                  ))}
                </Selecao>
              </Campo>
              <ArquivoVariante
                key={tipoVariante}
                id={item.id}
                tipo={tipoVariante}
                atual={d.variantes?.[tipoVariante]}
                carregar={recarregar}
              />
            </section>
          )}
        </EstadoConsulta>
      )}
    </div>
  );
}

function Configuracao({
  recurso,
  dados,
  editar,
  carregar,
}: {
  recurso: "configuracao" | "clones";
  dados: Config;
  editar: boolean;
  carregar: () => void;
}) {
  const [numero, setNumero] = useState(
    recurso === "clones" ? (dados.qtd ?? 9) : (dados.clausulaPagamento ?? 1),
  );
  const [pessoa, setPessoa] = useState<Opcao | undefined>(
    dados.pessoaEscritorioId
      ? { id: dados.pessoaEscritorioId, nome: "Pessoa cadastrada" }
      : undefined,
  );
  const acao = usarAcao();
  return (
    <Cartao>
      <form
        className="grid max-w-xl gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void acao.executar(async () => {
            await enviar(
              catalogoUrl(recurso),
              recurso === "clones"
                ? { qtd: numero }
                : {
                    clausulaPagamento: numero,
                    pessoaEscritorioId: pessoa?.id ?? null,
                  },
            );
            carregar();
          });
        }}
      >
        <Campo
          nome={
            recurso === "clones"
              ? "Quantidade de clones"
              : "Cláusula de pagamento"
          }
        >
          <Input
            type="number"
            min={1}
            max={recurso === "clones" ? 99 : undefined}
            required
            disabled={!editar}
            value={numero}
            onChange={(e) => setNumero(Number(e.target.value))}
          />
        </Campo>
        {recurso === "configuracao" && (
          <div className="grid gap-2">
            <h2 className="text-sm font-semibold">
              Pessoa do escritório para repasse
            </h2>
            {pessoa && (
              <p className="text-sm">
                {pessoa.nome}
                {editar && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => setPessoa(undefined)}
                  >
                    Limpar
                  </Button>
                )}
              </p>
            )}
            {editar && (
              <BuscaPessoa
                recurso="escritorio-pessoas"
                adicionar={setPessoa}
                excluidos={pessoa ? [pessoa.id] : []}
              />
            )}
          </div>
        )}
        {acao.feedback}
        {editar && (
          <Button
            className="justify-self-start"
            type="submit"
            disabled={acao.ocupado}
          >
            Salvar configuração
          </Button>
        )}
      </form>
    </Cartao>
  );
}

function ListaCatalogo({
  recurso,
  acoes,
}: {
  recurso: Catalogo;
  acoes: AcoesCatalogo;
}) {
  const [versao, recarregar] = usarVersao();
  const [pagina, setPagina] = useEstadoListagem<TableQuery>(
    "consulta:" + recurso,
    {
      page: 1,
      pageSize: 20,
    },
  );
  const [busca, setBusca] = useEstadoListagem("busca:" + recurso, "", true);
  const [modal, setModal] = useState<Item | true | null>(null);
  const [remover, setRemover] = useState<Item>();
  const lista = usarDados<Item[]>(base + catalogoUrl(recurso), versao, true);
  const detalhes = usarDados<Item>(
    recurso === "modelos-de-documento" && modal && modal !== true
      ? base + catalogoUrl(recurso) + "/" + modal.id
      : undefined,
    versao,
  );
  const acao = usarAcao();
  const itens = (lista.dados ?? []).filter((item) =>
    item.nome
      .toLocaleLowerCase("pt-BR")
      .includes(busca.trim().toLocaleLowerCase("pt-BR")),
  );
  const colunas: ColunaDef<Item>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex">
          {acoes.editar && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={"Editar " + row.original.nome}
              onClick={() => setModal(row.original)}
            >
              <Pencil size={16} />
            </Button>
          )}
          {acoes.excluir && (
            <Button
              variant="ghost"
              size="icon"
              className="text-destructive"
              aria-label={"Inativar " + row.original.nome}
              onClick={() => setRemover(row.original)}
            >
              <Trash2 size={16} />
            </Button>
          )}
        </div>
      ),
    },
    {
      id: "nome",
      accessorKey: "nome",
      header: "Nome",
      identificadora: true,
      filtro: { tipo: "texto" },
    },
  ];
  const atualizar = (id?: string) => {
    recarregar();
    if (id && (modal === true || (modal && modal.id !== id)))
      setModal({ id, nome: "" });
  };
  return (
    <div className="grid gap-3">
      <ConfigurableTable
        consultaInicial={pagina}
        listKey={"config-contratos-" + recurso}
        ariaLabel="Cadastros"
        columns={colunas}
        onChange={setPagina}
        data={consultarTabelaLocal(itens, colunas, pagina)}
        loading={lista.carregando}
        error={lista.erro}
        onRetry={recarregar}
        empty={
          <EmptyState
            title={
              busca ? "Nenhum cadastro encontrado" : "Nenhum cadastro ativo"
            }
          />
        }
        toolbar={
          <div className="flex flex-wrap items-end gap-2">
            <Campo nome="Buscar cadastro">
              <Input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPagina({ ...pagina, page: 1 });
                }}
              />
            </Campo>
            {acoes.criar && (
              <Button onClick={() => setModal(true)}>
                <Plus size={16} /> Novo cadastro
              </Button>
            )}
          </div>
        }
      />
      {modal && (
        <Sheet
          open
          onOpenChange={(v) => {
            if (!v) setModal(null);
          }}
        >
          <SheetContent className="max-h-[90dvh] overflow-auto sm:max-w-3xl">
            <SheetHeader>
              <SheetTitle>
                {modal === true ? "Novo cadastro" : "Editar cadastro"}
              </SheetTitle>
              <SheetDescription>Informe os dados do cadastro.</SheetDescription>
            </SheetHeader>
            {recurso === "modelos-de-documento" && modal !== true ? (
              <EstadoConsulta consulta={detalhes} carregar={recarregar}>
                {(item) => (
                  <FormCatalogo
                    key={item.id}
                    recurso={recurso}
                    item={item}
                    fechar={() => setModal(null)}
                    atualizar={atualizar}
                  />
                )}
              </EstadoConsulta>
            ) : (
              <FormCatalogo
                recurso={recurso}
                item={modal === true ? undefined : modal}
                fechar={() => setModal(null)}
                atualizar={atualizar}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
      {remover && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v && !acao.ocupado) setRemover(undefined);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Inativar cadastro</DialogTitle>
              <DialogDescription>
                {remover.nome} será retirado das opções de novos registros.
              </DialogDescription>
            </DialogHeader>
            {acao.feedback}
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setRemover(undefined)}
                disabled={acao.ocupado}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={acao.ocupado}
                onClick={() =>
                  void acao.executar(async () => {
                    await enviar(
                      catalogoUrl(recurso) + "/" + remover.id + "/inativar",
                    );
                    setRemover(undefined);
                    recarregar();
                  })
                }
              >
                Inativar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export function PaginaCatalogoContrato({
  recurso,
  titulo,
  acoes,
}: {
  recurso: Catalogo;
  titulo: string;
  acoes: AcoesCatalogo;
}) {
  const [versao, recarregar] = usarVersao();
  const [unidades, setUnidades] = useEstadoListagem("unidades", false);
  const unico = recurso === "configuracao" || recurso === "clones";
  const consulta = usarDados<Config>(
    unico ? base + catalogoUrl(recurso) : undefined,
    versao,
  );
  return (
    <PageContainer>
      <PageHeader
        title={titulo}
        actions={
          recurso === "indexadores" && (
            <Button
              variant="outline"
              aria-pressed={unidades}
              onClick={() => setUnidades(!unidades)}
            >
              <Layers aria-hidden />
              {unidades ? "Ver indexadores" : "Ver unidades do indexador"}
            </Button>
          )
        }
      />
      {unico ? (
        <EstadoConsulta consulta={consulta} carregar={recarregar}>
          {(dados) => (
            <Configuracao
              recurso={recurso}
              dados={dados}
              editar={acoes.editar}
              carregar={recarregar}
            />
          )}
        </EstadoConsulta>
      ) : (
        <>
          <ListaCatalogo
            key={unidades ? "unidades" : recurso}
            recurso={unidades ? "unidades" : recurso}
            acoes={acoes}
          />
        </>
      )}
    </PageContainer>
  );
}
