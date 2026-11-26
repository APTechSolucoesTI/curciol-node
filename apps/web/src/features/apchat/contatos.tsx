"use client";

import {
  formatarDocumentoPessoa,
  papeisPessoa,
  type SecaoPessoa,
} from "@curciol/shared/pessoas";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";
import {
  Button,
  ConfigurableTable,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Link2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { abaInicial } from "../pessoas/dados";
import { ConteudoPessoa } from "../pessoas/lista";
import {
  apiApchat,
  consultaInicial,
  enviarApchat,
  erroApchat,
  EstadoApchat,
  queryApchat,
  usarApchat,
  type ListaApchat,
} from "./dados";

type Contato = {
  id: number;
  name?: string | null;
  number?: string | null;
  ultima_mensagem?: string | null;
  ultima_mensagem_em?: string | null;
  criado_em?: string | null;
  ticket_id?: number | null;
  atendente?: string | null;
  fila?: string | null;
};
type Pessoa = {
  id: string;
  nome: string;
  telefone?: string | null;
  idapchat?: string | null;
};
const select =
  "h-10 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

type CampoFiltro = readonly [
  nome: string,
  rotulo: string,
  tipo?: "date" | "email",
];
const filtrosRemotos: CampoFiltro[] = [
  ["nome", "Nome no APChat"],
  ["numero", "Telefone"],
  ["criado_de", "Criado a partir de", "date"],
  ["criado_ate", "Criado até", "date"],
  ["mensagem", "Última mensagem"],
  ["atendente", "Atendente"],
  ["fila", "Fila"],
];
const filtrosLocais: CampoFiltro[] = [
  ["nome", "Nome"],
  ["documento", "CPF/CNPJ"],
  ["email", "E-mail"],
  ["telefone", "Telefone"],
];

function FiltrosContatos({
  campos,
  valores,
  aplicar,
}: {
  campos: CampoFiltro[];
  valores: Record<string, string>;
  aplicar: (valores: Record<string, string>) => void;
}) {
  const prefixo = useId();
  const [rascunho, setRascunho] = useState(valores);
  const datasInvalidas =
    rascunho.criado_de &&
    rascunho.criado_ate &&
    rascunho.criado_de > rascunho.criado_ate;
  const ativos = Object.keys(valores).length;
  return (
    <details className="min-w-0 rounded-md border bg-card px-2 py-1">
      <summary className="cursor-pointer rounded px-1 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
        {ativos ? `Filtros adicionais (${ativos})` : "Filtros adicionais"}
      </summary>
      <form
        className="mt-2 space-y-2"
        onSubmit={(evento) => {
          evento.preventDefault();
          if (datasInvalidas) return;
          aplicar(
            Object.fromEntries(
              Object.entries(rascunho)
                .filter(([, valor]) => valor.trim())
                .map(([campo, valor]) => [campo, valor.trim()]),
            ),
          );
        }}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {campos.map(([nome, rotulo, tipo]) => (
            <div key={nome} className="min-w-0 space-y-1">
              <Label htmlFor={prefixo + nome}>{rotulo}</Label>
              <Input
                id={prefixo + nome}
                type={tipo ?? "text"}
                maxLength={120}
                value={rascunho[nome] ?? ""}
                onChange={(evento) =>
                  setRascunho((atual) => ({
                    ...atual,
                    [nome]: evento.target.value,
                  }))
                }
              />
            </div>
          ))}
        </div>
        {datasInvalidas && (
          <p role="alert" className="text-sm text-destructive">
            A data inicial deve ser anterior ou igual à final.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={Boolean(datasInvalidas)}>
            Aplicar filtros
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setRascunho({});
              aplicar({});
            }}
          >
            Limpar filtros adicionais
          </Button>
        </div>
      </form>
    </details>
  );
}

function FormularioVinculo({
  url,
  contato,
  fechar,
  onSalvo,
  modo = "vincular",
}: {
  url: string;
  contato: Contato;
  fechar: () => void;
  onSalvo: (aviso?: string) => void;
  modo?: "vincular" | "trocar";
}) {
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const prefixo = useId();
  type CamposVinculo = {
    pessoaId: string;
    contatoLocalId: string;
    nome: string;
    descricao: string;
    principal: boolean;
  };
  const { register, formState, handleSubmit, setValue, watch } =
    useForm<CamposVinculo>();
  type NumerosTroca = { anterior: string; novo: string };
  const [pendente, confirmar] = useState<{
    dados: CamposVinculo;
    numeros: NumerosTroca;
  }>();
  const pessoaId = watch("pessoaId");
  const telefones = usarApchat<
    { id: string; nome: string | null; telefone: string }[]
  >(modo === "trocar" && pessoaId ? url + "/pessoas/" + pessoaId : null);
  const pessoas = usarApchat<Pessoa[]>(
    busca.trim().length >= 2
      ? url + "/pessoas?q=" + encodeURIComponent(busca.trim())
      : null,
  );
  async function concluir(dados: CamposVinculo, numeros?: NumerosTroca) {
    setErro("");
    try {
      const { aviso } = await enviarApchat<{ aviso?: string }>(
        url + "/" + contato.id + "/" + modo,
        "POST",
        modo === "trocar"
          ? {
              pessoaId: dados.pessoaId,
              contatoLocalId: dados.contatoLocalId,
              confirmado: Boolean(numeros),
              ...numeros,
            }
          : {
              pessoaId: dados.pessoaId,
              nome: dados.nome || undefined,
              descricao: dados.descricao || undefined,
              principal: dados.principal,
            },
      );
      onSalvo(aviso);
    } catch (falha) {
      if (
        falha instanceof ErroApi &&
        falha.codigo === "confirmar_troca_telefone"
      ) {
        const atual = telefones.dados?.find(
          ({ id }) => id === dados.contatoLocalId,
        );
        if (atual?.telefone && contato.number) {
          confirmar({
            dados,
            numeros: { anterior: atual.telefone, novo: contato.number },
          });
          return;
        }
      }
      confirmar(undefined);
      setErro(erroApchat(falha));
    }
  }
  return (
    <form
      className="space-y-3"
      onSubmit={handleSubmit((dados) => concluir(dados))}
    >
      <SearchInput
        label="Buscar cadastro"
        placeholder="Buscar por nome ou telefone…"
        onSearch={(valor) => {
          setBusca(valor);
          setValue("pessoaId", "");
          setValue("contatoLocalId", "");
          confirmar(undefined);
        }}
      />
      <div className="space-y-1">
        <Label htmlFor={prefixo + "pessoa"}>Pessoa</Label>
        <select
          id={prefixo + "pessoa"}
          className={select}
          required
          disabled={pessoas.carregando}
          {...register("pessoaId", {
            onChange: () => {
              setValue("contatoLocalId", "");
              confirmar(undefined);
            },
          })}
        >
          <option value="">Selecione a pessoa</option>
          {busca.trim().length >= 2 &&
            pessoas.dados?.map(({ id, nome, telefone }) => (
              <option key={id} value={id}>
                {nome}
                {telefone ? " · " + telefone : ""}
              </option>
            ))}
        </select>
      </div>
      <EstadoApchat {...pessoas} />
      {busca.trim().length >= 2 &&
        !pessoas.carregando &&
        pessoas.dados?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma pessoa encontrada.
          </p>
        )}
      {modo === "trocar" ? (
        <div className="space-y-1">
          <Label htmlFor={prefixo + "telefone"}>
            Contato que recebe este número
          </Label>
          <select
            id={prefixo + "telefone"}
            className={select}
            required
            disabled={!pessoaId || telefones.carregando}
            {...register("contatoLocalId", {
              onChange: () => confirmar(undefined),
            })}
          >
            <option value="">Selecione o telefone atual</option>
            {pessoaId &&
              !telefones.carregando &&
              telefones.dados?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nome} · {item.telefone}
                </option>
              ))}
          </select>
          <EstadoApchat {...telefones} />
          {pessoaId && telefones.dados?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhum contato com telefone.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <Label htmlFor={prefixo + "nome"}>Nome do contato</Label>
            <Input
              id={prefixo + "nome"}
              maxLength={180}
              {...register("nome")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={prefixo + "descricao"}>Descrição do contato</Label>
            <Input
              id={prefixo + "descricao"}
              maxLength={255}
              {...register("descricao")}
            />
          </div>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" {...register("principal")} /> Usar como
            telefone principal
          </label>
        </>
      )}
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={fechar}>
          Cancelar
        </Button>
        {pendente ? (
          <ConfirmDialog
            trigger={<Button type="button">Confirmar a troca</Button>}
            title="Trocar o telefone do cadastro?"
            description={`Substituir ${pendente.numeros.anterior} por ${pendente.numeros.novo}. Se o telefone anterior deixar de ser usado, a transferência do histórico será processada pela fila.`}
            confirmLabel="Confirmar a troca"
            onConfirm={() => concluir(pendente.dados, pendente.numeros)}
          />
        ) : (
          <Button disabled={formState.isSubmitting} type="submit">
            {modo === "trocar" ? "Trocar número" : "Vincular contato"}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

function ConfirmarIgnorarContato({
  trigger,
  onConfirm,
}: {
  trigger: ReactNode;
  onConfirm: () => Promise<void>;
}) {
  return (
    <ConfirmDialog
      trigger={trigger}
      title="Ignorar contato?"
      description="O contato sai da lista de contatos sem vínculo. Você pode restaurá-lo pelo filtro Ignorados."
      confirmLabel="Ignorar contato"
      onConfirm={onConfirm}
    />
  );
}

function ConversaContato({
  url,
  editar,
  acao,
  cadastrosPermitidos,
  atualizarLista,
  fechar,
  ignorar,
}: {
  url: string;
  editar: boolean;
  acao: (modo: "vincular" | "trocar") => void;
  cadastrosPermitidos: SecaoPessoa[];
  atualizarLista: () => void;
  fechar: () => void;
  ignorar: () => Promise<void>;
}) {
  const router = useRouter();
  const [novoCadastro, setNovoCadastro] = useState<SecaoPessoa>();
  const [salvandoCadastro, setSalvandoCadastro] = useState(false);
  const [avisoCadastro, setAvisoCadastro] = useState("");
  const criarCadastro = useRef<HTMLButtonElement>(null);
  const estado = usarApchat<{
    contato: {
      nome: string | null;
      numero: string | null;
      criadoEm: string | null;
    };
    possuiTelefone: boolean;
    telefoneCadastro: string | null;
    cadastros: { id: string; nome: string }[];
    ticketId: number | null;
    mensagens: {
      id: string;
      texto: string;
      nossa: boolean;
      data: string;
      arquivada: boolean;
      atendente: string | null;
    }[];
  }>(url);
  const [erro, setErro] = useState("");
  const [abrindo, setAbrindo] = useState(false);
  if (!estado.dados) return <EstadoApchat {...estado} />;
  const {
    contato,
    cadastros,
    possuiTelefone,
    telefoneCadastro,
    mensagens,
    ticketId,
  } = estado.dados;
  const nomeContato = contato.nome?.trim() ?? "";
  async function abrir() {
    setAbrindo(true);
    setErro("");
    try {
      const { url: link } = await requisitar<{ url: string }>(url + "/abrir");
      if (!/^web\+apchat:\/\/ticket\/\d+$/u.test(link))
        throw new Error("O link do APChat está indisponível.");
      window.location.href = link;
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      setAbrindo(false);
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <p>
        {[
          contato.nome,
          contato.numero,
          contato.criadoEm ? formatarDataApchat(contato.criadoEm) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <section className="space-y-2">
        <h3 className="font-semibold">Cadastros com este telefone</h3>
        {cadastros.length ? (
          <ul>
            {cadastros.map((cadastro) => (
              <li key={cadastro.id}>{cadastro.nome}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            Nenhum cadastro com este telefone.
          </p>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        {telefoneCadastro && cadastrosPermitidos.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button ref={criarCadastro} variant="outline">
                Criar novo cadastro
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {cadastrosPermitidos.map((secao) => {
                const { singular } = papeisPessoa[secao];
                return (
                  <DropdownMenuItem
                    key={secao}
                    onSelect={() => setNovoCadastro(secao)}
                  >
                    {singular[0]!.toLocaleUpperCase("pt-BR") +
                      singular.slice(1)}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {editar && possuiTelefone && (
          <>
            <Button variant="outline" onClick={() => acao("vincular")}>
              Vincular a um cadastro
            </Button>
            <Button variant="outline" onClick={() => acao("trocar")}>
              Trocar número de um contato
            </Button>
          </>
        )}
        {ticketId && (
          <Button
            variant="outline"
            disabled={abrindo}
            onClick={() => void abrir()}
          >
            Abrir no APChat
          </Button>
        )}
        {editar && (
          <ConfirmarIgnorarContato
            trigger={<Button variant="outline">Ignorar contato</Button>}
            onConfirm={ignorar}
          />
        )}
        <Button variant="outline" onClick={fechar}>
          Voltar para a lista
        </Button>
      </div>
      {avisoCadastro && <p role="status">{avisoCadastro}</p>}
      {!possuiTelefone && (
        <p className="text-muted-foreground">
          O contato precisa de um telefone válido para ser vinculado.
        </p>
      )}
      {erro && (
        <p role="alert" className="text-destructive">
          {erro}
        </p>
      )}
      <section>
        <h3 className="font-semibold">Mensagens</h3>
        {mensagens.length ? (
          <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto p-1">
            {mensagens.map((item) => (
              <li
                key={item.id}
                className={
                  "max-w-[90%] rounded-lg border p-2 " +
                  (item.nossa
                    ? "ml-auto bg-accent text-accent-foreground"
                    : "bg-muted")
                }
              >
                <p className="whitespace-pre-wrap break-words">{item.texto}</p>
                <p className="mt-1 text-xs opacity-80">
                  {[
                    item.atendente ?? (item.nossa ? "Atendimento" : "Contato"),
                    formatarDataApchat(item.data),
                    item.arquivada ? "Arquivada" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nenhuma mensagem na conversa" />
        )}
      </section>
      <Sheet
        open={Boolean(novoCadastro)}
        onOpenChange={(aberto) => {
          if (!aberto && !salvandoCadastro) setNovoCadastro(undefined);
        }}
      >
        <SheetContent
          className="w-full overflow-y-auto sm:w-[75vw] sm:max-w-5xl"
          onCloseAutoFocus={(event) => {
            if (!criarCadastro.current?.isConnected) return;
            event.preventDefault();
            criarCadastro.current.focus();
          }}
        >
          {novoCadastro && telefoneCadastro && (
            <>
              <SheetHeader>
                <SheetTitle>
                  Cadastro de {papeisPessoa[novoCadastro].singular}
                </SheetTitle>
                <SheetDescription>
                  Confira o nome e o telefone trazidos do APChat.
                </SheetDescription>
              </SheetHeader>
              <ConteudoPessoa
                key={novoCadastro}
                secao={novoCadastro}
                selecao="novo"
                aba={abaInicial}
                dadosIniciais={{
                  nome: /\p{L}/u.test(nomeContato)
                    ? nomeContato.toLocaleUpperCase("pt-BR").slice(0, 255)
                    : "",
                  telefone: formatarTelefonePessoa(telefoneCadastro),
                }}
                podeEditar
                podeCriar
                podeExcluir={false}
                podeCriarRepresentante={cadastrosPermitidos.includes(
                  "representantes-legais",
                )}
                onMutacao={setSalvandoCadastro}
                onAbrir={(id) =>
                  router.push(
                    "/pessoas/" +
                      novoCadastro +
                      "?id=" +
                      encodeURIComponent(id),
                  )
                }
                onInativado={setAvisoCadastro}
                onSalvo={(_id, _aba, aviso) => {
                  setNovoCadastro(undefined);
                  setAvisoCadastro(aviso ?? "Cadastro salvo.");
                  estado.atualizar();
                  atualizarLista();
                }}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function PaginaContatosApchat({
  escritorioId,
  editar,
  exportar,
  cadastrosPermitidos,
}: {
  escritorioId: number;
  editar: boolean;
  exportar: boolean;
  cadastrosPermitidos: SecaoPessoa[];
}) {
  const url = apiApchat(escritorioId, "contatos");
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [q, setBusca] = useState("");
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [situacao, setSituacao] = useState("SEM_VINCULO");
  const [contato, setContato] = useState<Contato>();
  const [modo, setModo] = useState<"conversa" | "vincular" | "trocar">(
    "conversa",
  );
  const [mensagem, setMensagem] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [mutacao, setMutacao] = useState<number>();
  const ocupado = useRef(false);
  const query = queryApchat(consulta, {
    ...filtros,
    situacao,
    q,
  });
  const estado = usarApchat<ListaApchat<Contato>>(url + query);
  async function alterarIgnorado(id: number, restaurar: boolean) {
    if (ocupado.current) return;
    ocupado.current = true;
    setMutacao(id);
    setErroAcao("");
    try {
      await enviarApchat(
        url + "/" + id + "/ignorar",
        restaurar ? "DELETE" : "POST",
      );
      setMensagem(restaurar ? "Contato restaurado." : "Contato ignorado.");
      estado.atualizar();
    } finally {
      ocupado.current = false;
      setMutacao(undefined);
    }
  }
  const colunas: ColunaDef<Contato>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={"Visualizar " + (row.original.name ?? "contato")}
            onClick={() => {
              setModo("conversa");
              setContato(row.original);
            }}
          >
            <Eye aria-hidden="true" />
          </Button>
          {editar && situacao !== "IGNORADOS" && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={"Vincular " + (row.original.name ?? "contato")}
              onClick={() => {
                setModo("vincular");
                setContato(row.original);
              }}
            >
              <Link2 aria-hidden="true" />
            </Button>
          )}
          {editar && situacao === "IGNORADOS" && (
            <Button
              size="sm"
              variant="ghost"
              className="whitespace-nowrap"
              disabled={mutacao != null}
              onClick={() =>
                void alterarIgnorado(row.original.id, true).catch(
                  (falha: unknown) => setErroAcao(erroApchat(falha)),
                )
              }
            >
              {mutacao === row.original.id ? "Salvando…" : "Restaurar"}
            </Button>
          )}
          {editar && situacao !== "IGNORADOS" && (
            <ConfirmarIgnorarContato
              trigger={
                <Button size="sm" variant="ghost" disabled={mutacao != null}>
                  Ignorar
                </Button>
              }
              onConfirm={() => alterarIgnorado(row.original.id, false)}
            />
          )}
        </div>
      ),
    },
    {
      id: "name",
      header: "Contato",
      accessorKey: "name",
      identificadora: true,
    },
    {
      id: "number",
      header: "Telefone",
      accessorKey: "number",
      cell: ({ row }) => {
        const numero = row.original.number;
        return numero
          ? formatarTelefonePessoa(numero.replace(/^55(?=\d{10,11}$)/u, ""))
          : "—";
      },
    },
    {
      id: "criado_em",
      header: "Criado em",
      accessorKey: "criado_em",
      cell: ({ row }) =>
        row.original.criado_em
          ? (formatarDataApchat(row.original.criado_em) ?? "—")
          : "—",
    },
    {
      id: "ultima_mensagem",
      header: "Última mensagem",
      accessorKey: "ultima_mensagem",
      cell: ({ row }) => {
        const {
          ultima_mensagem: texto,
          ultima_mensagem_em: dia,
          ticket_id: ticket,
        } = row.original;
        if (!ticket && !texto) return "Sem conversa";
        return (
          <div>
            {dia && (
              <div className="whitespace-nowrap text-muted-foreground">
                {formatarDataApchat(dia)}
              </div>
            )}
            {texto && (
              <span title={texto}>
                {texto.length > 70 ? texto.slice(0, 70) + "…" : texto}
              </span>
            )}
          </div>
        );
      },
    },
    { id: "atendente", header: "Atendente", accessorKey: "atendente" },
    { id: "fila", header: "Fila", accessorKey: "fila" },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Contatos do APChat"
        actions={
          exportar && (
            <Button asChild variant="outline">
              <a href={url + "/exportar" + query}>Exportar CSV</a>
            </Button>
          )
        }
      />
      {mensagem && (
        <p role="status" className="text-sm">
          {mensagem}
        </p>
      )}
      {erroAcao && (
        <p role="alert" className="text-sm text-destructive">
          {erroAcao}
        </p>
      )}
      {estado.erro ? (
        <EstadoApchat {...estado} />
      ) : (
        <ConfigurableTable
          listKey="apchat-contatos"
          columns={colunas}
          data={estado.dados ?? { ...consulta, itens: [], total: 0 }}
          onChange={setConsulta}
          loading={estado.carregando}
          getRowId={({ id }) => String(id)}
          ariaLabel="Contatos do APChat"
          empty={
            <EmptyState
              title={
                q || Object.keys(filtros).length
                  ? "Nenhum contato para a busca"
                  : "Nenhum contato nesta situação"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap gap-2">
              <SearchInput
                label="Buscar contato"
                placeholder="Buscar contato ou telefone…"
                onSearch={(valor) => {
                  setBusca(valor);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              />
              <select
                className={select + " w-auto"}
                aria-label="Situação do vínculo"
                value={situacao}
                onChange={(e) => {
                  setSituacao(e.target.value);
                  setConsulta(consultaInicial);
                }}
              >
                <option value="SEM_VINCULO">Sem vínculo</option>
                <option value="VINCULADOS">Vinculados</option>
                <option value="IGNORADOS">Ignorados</option>
              </select>
              <FiltrosContatos
                campos={filtrosRemotos}
                valores={filtros}
                aplicar={(novos) => {
                  setFiltros(novos);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              />
            </div>
          }
        />
      )}
      <Dialog
        open={Boolean(contato)}
        onOpenChange={(aberto) => {
          if (!aberto) setContato(undefined);
        }}
      >
        <DialogContent
          className={modo === "conversa" ? "sm:max-w-3xl" : undefined}
        >
          <DialogHeader>
            <DialogTitle>
              {modo === "conversa"
                ? "Conversa do APChat"
                : modo === "trocar"
                  ? "Trocar número"
                  : "Vincular contato"}
            </DialogTitle>
            <DialogDescription>
              {modo === "conversa"
                ? "Histórico de mensagens em leitura."
                : [contato?.name, contato?.number].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {contato && modo === "conversa" && (
            <ConversaContato
              url={url + "/" + contato.id}
              editar={editar && situacao !== "IGNORADOS"}
              acao={setModo}
              cadastrosPermitidos={
                situacao === "SEM_VINCULO" ? cadastrosPermitidos : []
              }
              atualizarLista={estado.atualizar}
              fechar={() => setContato(undefined)}
              ignorar={async () => {
                await alterarIgnorado(contato.id, false);
                setContato(undefined);
              }}
            />
          )}
          {contato && modo !== "conversa" && (
            <FormularioVinculo
              key={modo}
              modo={modo}
              contato={contato}
              url={url}
              fechar={() => setContato(undefined)}
              onSalvo={(aviso) => {
                setContato(undefined);
                estado.atualizar();
                const texto =
                  modo === "trocar" ? "Número trocado." : "Contato vinculado.";
                setMensagem(aviso ? texto + " " + aviso : texto);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

const situacoesSincronizacao = {
  SUCESSO: { label: "Sincronizado", status: "success" },
  PENDENTE: { label: "Pendente", status: "warning" },
  ERRO: { label: "Erro", status: "destructive" },
  IGNORADO: { label: "Não sincronizado", status: "default" },
} as const;
type Situacao = keyof typeof situacoesSincronizacao;
type RegistroSincronizacao = Pessoa & {
  situacao: Situacao | null;
  ultimaSincronizacao: string | null;
  detalhe: string | null;
  cpfCnpj: string | null;
  email: string | null;
};
type ListaSincronizacao = ListaApchat<RegistroSincronizacao> & {
  fila: {
    total: number;
    itens: {
      id: string;
      numero: string;
      motivo: string;
      proximaTentativa: string;
    }[];
  };
};
type PosicaoLote = {
  depois: string;
  criados: number;
  atualizados: number;
  iguais: number;
  problemas: number;
  ignorados: number;
};
const inicioLote: PosicaoLote = {
  depois: "",
  criados: 0,
  atualizados: 0,
  iguais: 0,
  problemas: 0,
  ignorados: 0,
};
const dataSincronizacao = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});
function formatarDataApchat(valor: string) {
  const data = new Date(valor);
  return Number.isFinite(data.getTime())
    ? dataSincronizacao.format(data)
    : null;
}
type DetalheSincronizacao = {
  pessoa: RegistroSincronizacao;
  preparado: Record<string, string> | null;
  remoto: Record<string, string> | null;
  consulta: string;
  historico: {
    id: string;
    situacao: Situacao;
    operacao: string;
    numero: string | null;
    mensagem: string | null;
    data: string;
  }[];
};

function DetalheSincronizacao({ url }: { url: string }) {
  const estado = usarApchat<DetalheSincronizacao>(url);
  if (!estado.dados) return <EstadoApchat {...estado} />;
  const { pessoa, historico, preparado, remoto, consulta } = estado.dados;
  return (
    <div className="space-y-4 text-sm">
      <p className="font-semibold">{pessoa.nome}</p>
      <p>
        {[pessoa.telefone, pessoa.email, pessoa.cpfCnpj]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { titulo: "Dados preparados para o envio", dados: preparado },
          { titulo: "No APChat agora", dados: remoto },
        ].map(({ titulo, dados }) => (
          <section key={titulo} className="min-w-0 rounded-lg border p-3">
            <h3 className="font-semibold">{titulo}</h3>
            {dados ? (
              <dl className="mt-2 space-y-2">
                {Object.entries({
                  name: "Nome",
                  number: "Telefone",
                  email: "E-mail",
                  cpf: "CPF",
                  firstName: "Primeiro nome",
                  lastName: "Sobrenome",
                  businessName: "Razão social",
                  birthdayDate: "Nascimento",
                }).flatMap(([chave, rotulo]) =>
                  dados[chave]
                    ? [
                        <div key={chave}>
                          <dt className="text-xs text-muted-foreground">
                            {rotulo}
                          </dt>
                          <dd className="break-words">{dados[chave]}</dd>
                        </div>,
                      ]
                    : [],
                )}
              </dl>
            ) : (
              <p className="mt-2 text-muted-foreground">
                {titulo === "Dados preparados para o envio"
                  ? "Nenhum telefone elegível."
                  : consulta === "NAO_ENCONTRADO"
                    ? "Contato ainda não encontrado."
                    : "Consulta indisponível."}
              </p>
            )}
          </section>
        ))}
      </div>
      <section>
        <h3 className="font-semibold">Últimas sincronizações</h3>
        {historico.length ? (
          <ul className="mt-2 divide-y">
            {historico.map((item) => (
              <li key={item.id} className="space-y-1 py-2">
                <span className="mr-2">
                  {dataSincronizacao.format(new Date(item.data))}
                </span>
                <StatusBadge {...situacoesSincronizacao[item.situacao]} />
                <p className="break-words text-muted-foreground">
                  {item.mensagem ?? item.numero}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted-foreground">
            Nenhuma sincronização registrada.
          </p>
        )}
      </section>
    </div>
  );
}

export function PaginaSincronizacaoApchat({
  escritorioId,
  usuarioId,
  editar,
  exportar,
}: {
  escritorioId: number;
  usuarioId: number;
  editar: boolean;
  exportar: boolean;
}) {
  const url = apiApchat(escritorioId, "sincronizacao");
  const chaveLote =
    "curciol:apchat:sincronizacao:" + escritorioId + ":" + usuarioId;
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [busca, setBusca] = useState("");
  const [progresso, setProgresso] = useState<string>();
  const [situacao, setSituacao] = useState("");
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const emCurso = useRef(false);
  const controleLote = useRef<AbortController | null>(null);
  const [retomada, setRetomada] = useState<PosicaoLote>();
  const [detalhe, setDetalhe] = useState<RegistroSincronizacao>();
  const estado = usarApchat<ListaSincronizacao>(
    url + queryApchat(consulta, { ...filtros, q: busca, situacao }),
  );
  useEffect(() => {
    let ativa = true;
    void Promise.resolve().then(() => {
      if (!ativa) return;
      try {
        const salvo = JSON.parse(
          sessionStorage.getItem(chaveLote) ?? "null",
        ) as PosicaoLote | null;
        if (
          salvo &&
          /^(?:[1-9]\d{0,18})?$/u.test(salvo.depois) &&
          ["criados", "atualizados", "iguais", "problemas", "ignorados"].every(
            (chave) =>
              Number.isSafeInteger(salvo[chave as keyof PosicaoLote]) &&
              Number(salvo[chave as keyof PosicaoLote]) >= 0,
          )
        )
          setRetomada(salvo);
        else setRetomada(undefined);
      } catch {
        // O navegador pode bloquear o armazenamento da sessão.
      }
    });
    return () => {
      ativa = false;
      controleLote.current?.abort();
    };
  }, [chaveLote]);
  function guardar(posicao?: PosicaoLote) {
    setRetomada(posicao);
    try {
      if (posicao) sessionStorage.setItem(chaveLote, JSON.stringify(posicao));
      else sessionStorage.removeItem(chaveLote);
    } catch {
      // A posição continua disponível enquanto a página estiver aberta.
    }
  }
  async function sincronizar(unico?: string, posicao = inicioLote) {
    if (emCurso.current) return;
    emCurso.current = true;
    const controle = new AbortController();
    controleLote.current = controle;
    setOcupado(true);
    setFalha("");
    const lote = { ...posicao };
    if (!unico) guardar(lote);
    const inicio = Date.now();
    const mostrarProgresso = () =>
      setProgresso(
        `Criados ${lote.criados} · Atualizados ${lote.atualizados} · Já iguais ${lote.iguais} · Com pendências ${lote.problemas} · Ignorados ${lote.ignorados} · ${Math.floor((Date.now() - inicio) / 1000)} s`,
      );
    if (lote.depois) mostrarProgresso();
    try {
      while (!controle.signal.aborted) {
        const registros = unico
          ? { itens: [{ id: unico }] }
          : await requisitar<{ itens: { id: string }[] }>(
              url +
                queryApchat(
                  { page: 1, pageSize: 100 },
                  { lote: "1", depois: lote.depois },
                ),
              { signal: controle.signal },
            );
        if (controle.signal.aborted) return;
        if (!registros.itens.length) break;
        const respostas = await enviarApchat<
          ({ situacao: Situacao; operacao: string } | null)[]
        >(
          url,
          "POST",
          { ids: registros.itens.map(({ id }) => id) },
          controle.signal,
        );
        if (controle.signal.aborted) return;
        if (respostas.length !== registros.itens.length)
          throw new Error(
            "O lote retornou um resultado incompleto. Tente novamente.",
          );
        for (const item of respostas) {
          if (!item || item.situacao === "IGNORADO") lote.ignorados++;
          else if (item.situacao !== "SUCESSO") lote.problemas++;
          else if (item.operacao === "CREATE") lote.criados++;
          else if (item.operacao === "NENHUMA") lote.iguais++;
          else lote.atualizados++;
        }
        mostrarProgresso();
        if (unico) break;
        // PENDENCIA PEND-073: só avançar após receber o resultado de todo o lote.
        lote.depois = registros.itens.at(-1)!.id;
        guardar({ ...lote });
      }
      if (controle.signal.aborted) return;
      if (!unico && !lote.depois)
        setProgresso("Nenhum cadastro com telefone para sincronizar.");
      if (!unico) guardar();
      estado.atualizar();
    } catch (erro) {
      if (!controle.signal.aborted) setFalha(erroApchat(erro));
    } finally {
      controleLote.current = null;
      emCurso.current = false;
      setOcupado(false);
    }
  }
  const colunas: ColunaDef<RegistroSincronizacao>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            size="icon"
            variant="ghost"
            aria-label={"Visualizar " + row.original.nome}
            onClick={() => setDetalhe(row.original)}
          >
            <Eye aria-hidden="true" />
          </Button>
          {editar && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={"Sincronizar " + row.original.nome}
              disabled={ocupado}
              onClick={() => void sincronizar(row.original.id)}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          )}
        </div>
      ),
    },
    {
      id: "id",
      header: "Código",
      accessorKey: "id",
      enableSorting: false,
      numerica: true,
    },
    { id: "nome", header: "Pessoa", accessorKey: "nome", identificadora: true },
    {
      id: "cpfCnpj",
      header: "CPF/CNPJ",
      enableSorting: false,
      cell: ({ row }) =>
        formatarDocumentoPessoa(row.original.cpfCnpj ?? "") || "—",
    },
    { id: "telefone", header: "Telefone", accessorKey: "telefone" },
    {
      id: "email",
      header: "E-mail",
      accessorKey: "email",
      enableSorting: false,
    },
    {
      id: "situacao",
      header: "Situação no APChat",
      enableSorting: false,
      cell: ({ row }) => (
        <StatusBadge
          {...(row.original.situacao
            ? situacoesSincronizacao[row.original.situacao]
            : { label: "Nunca sincronizado", status: "default" })}
        />
      ),
    },
    {
      id: "ultimaSincronizacao",
      header: "Última sincronização",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.ultimaSincronizacao
          ? dataSincronizacao.format(new Date(row.original.ultimaSincronizacao))
          : "—",
    },
    {
      id: "detalhe",
      header: "Detalhe",
      enableSorting: false,
      cell: ({ row }) => (
        <span title={row.original.detalhe ?? undefined}>
          {row.original.detalhe && row.original.detalhe.length > 70
            ? row.original.detalhe.slice(0, 70) + "…"
            : (row.original.detalhe ?? "—")}
        </span>
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Integração de contatos"
        actions={
          <>
            {exportar &&
              (["csv", "pdf", "xlsx"] as const).map((formato) => (
                <Button key={formato} asChild variant="outline">
                  <a
                    href={
                      url +
                      "/exportar" +
                      queryApchat(consulta, {
                        ...filtros,
                        q: busca,
                        situacao,
                        formato,
                      })
                    }
                  >
                    Exportar {formato.toUpperCase()}
                  </a>
                </Button>
              ))}
            {editar && (
              <ConfirmDialog
                trigger={
                  <Button disabled={ocupado}>
                    <RefreshCw aria-hidden="true" /> Sincronizar todos
                  </Button>
                }
                title="Sincronizar todos os contatos?"
                description="Os cadastros com telefone válido deste escritório serão processados em lotes."
                confirmLabel="Sincronizar"
                onConfirm={() => sincronizar()}
              />
            )}
          </>
        }
      />
      {editar && retomada && !ocupado && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void sincronizar(undefined, retomada)}>
            Continuar de onde parou
          </Button>
          <ConfirmDialog
            trigger={<Button variant="outline">Recomeçar do início</Button>}
            title="Recomeçar a sincronização?"
            description="Os cadastros serão conferidos novamente desde o primeiro lote."
            confirmLabel="Recomeçar"
            onConfirm={() => sincronizar()}
          />
        </div>
      )}
      {(estado.dados?.fila.total ?? 0) > 0 && (
        <section className="rounded-lg border bg-card p-3 text-sm">
          <h2 className="font-semibold">
            Na fila ({estado.dados?.fila.total})
          </h2>
          <p className="text-muted-foreground">
            Envios ao APChat são repetidos automaticamente.
          </p>
          <ul className="mt-2 space-y-1">
            {estado.dados?.fila.itens.map((item) => (
              <li key={item.id}>
                {item.numero} ·{" "}
                {item.motivo === "ENVIO" ? "Envio" : "Transferência"} ·{" "}
                {dataSincronizacao.format(new Date(item.proximaTentativa))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {ocupado && (
        <p role="status" className="text-sm">
          Sincronização em andamento.
        </p>
      )}
      {progresso && (
        <p role="status" className="text-sm">
          {progresso}
        </p>
      )}
      {falha && (
        <p role="alert" className="text-sm text-destructive">
          {falha}
        </p>
      )}
      {estado.erro ? (
        <EstadoApchat {...estado} />
      ) : (
        <ConfigurableTable
          listKey="apchat-sincronizacao"
          columns={colunas}
          data={estado.dados ?? { ...consulta, itens: [], total: 0 }}
          onChange={setConsulta}
          loading={estado.carregando}
          getRowId={({ id }) => id}
          ariaLabel="Cadastros para sincronização"
          empty={
            <EmptyState
              title={
                busca || situacao || Object.keys(filtros).length
                  ? "Nenhum cadastro para a busca"
                  : "Nenhum cadastro elegível"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                label="Buscar cadastro"
                placeholder="Buscar nome, telefone, documento ou e-mail…"
                onSearch={(valor) => {
                  setBusca(valor);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              />
              <select
                className={select + " w-auto"}
                aria-label="Filtrar situação da sincronização"
                value={situacao}
                onChange={(evento) => {
                  setSituacao(evento.target.value);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              >
                <option value="">Todas as situações</option>
                <option value="NUNCA">Nunca sincronizado</option>
                {Object.entries(situacoesSincronizacao).map(([id, item]) => (
                  <option key={id} value={id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <FiltrosContatos
                campos={filtrosLocais}
                valores={filtros}
                aplicar={(novos) => {
                  setFiltros(novos);
                  setConsulta((atual) => ({ ...atual, page: 1 }));
                }}
              />
            </div>
          }
        />
      )}
      <Dialog
        open={Boolean(detalhe)}
        onOpenChange={(aberto) => {
          if (!aberto) setDetalhe(undefined);
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Detalhes da sincronização</DialogTitle>
            <DialogDescription>
              Cadastro, consulta no APChat e histórico.
            </DialogDescription>
          </DialogHeader>
          {detalhe && <DetalheSincronizacao url={url + "/" + detalhe.id} />}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
