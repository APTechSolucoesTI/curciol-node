"use client";

import { formatarDocumentoPessoa } from "@curciol/shared/pessoas";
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
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  SearchInput,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Eye, Link2, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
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

function FormularioVinculo({
  url,
  contato,
  fechar,
  onSalvo,
}: {
  url: string;
  contato: Contato;
  fechar: () => void;
  onSalvo: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const prefixo = useId();
  const { register, formState, handleSubmit, setValue } = useForm<{
    pessoaId: string;
    nome: string;
    principal: boolean;
  }>();
  const pessoas = usarApchat<Pessoa[]>(
    busca.trim().length >= 2
      ? url + "/pessoas?q=" + encodeURIComponent(busca.trim())
      : null,
  );
  async function concluir(dados: {
    pessoaId: string;
    nome: string;
    principal: boolean;
  }) {
    setErro("");
    try {
      await enviarApchat(url + "/" + contato.id + "/vincular", "POST", {
        pessoaId: dados.pessoaId,
        nome: dados.nome || undefined,
        principal: dados.principal,
      });
      onSalvo();
    } catch (falha) {
      setErro(erroApchat(falha));
    }
  }
  return (
    <form className="space-y-3" onSubmit={handleSubmit(concluir)}>
      <SearchInput
        label="Buscar cadastro"
        placeholder="Buscar por nome ou telefone…"
        onSearch={(valor) => {
          setBusca(valor);
          setValue("pessoaId", "");
        }}
      />
      <div className="space-y-1">
        <Label htmlFor={prefixo + "pessoa"}>Pessoa</Label>
        <select
          id={prefixo + "pessoa"}
          className={select}
          required
          disabled={pessoas.carregando}
          {...register("pessoaId")}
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
      <div className="space-y-1">
        <Label htmlFor={prefixo + "nome"}>Nome do contato</Label>
        <Input id={prefixo + "nome"} maxLength={180} {...register("nome")} />
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" {...register("principal")} /> Usar como telefone
        principal
      </label>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={fechar}>
          Cancelar
        </Button>
        <Button disabled={formState.isSubmitting} type="submit">
          Vincular contato
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PaginaContatosApchat({
  escritorioId,
  editar,
}: {
  escritorioId: number;
  editar: boolean;
}) {
  const url = apiApchat(escritorioId, "contatos");
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [q, setBusca] = useState("");
  const [situacao, setSituacao] = useState("SEM_VINCULO");
  const [contato, setContato] = useState<Contato>();
  const [mensagem, setMensagem] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [mutacao, setMutacao] = useState<number>();
  const ocupado = useRef(false);
  const estado = usarApchat<ListaApchat<Contato>>(
    url +
      queryApchat(consulta, {
        situacao,
        q: /^[\d()+ .-]+$/u.test(q) ? undefined : q,
        numero: /^[\d()+ .-]+$/u.test(q) ? q : undefined,
      }),
  );
  async function ignorar(id: number, restaurar: boolean) {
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
    } catch (falha) {
      setErroAcao(erroApchat(falha));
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
      cell: ({ row }) =>
        editar && (
          <div className="flex flex-wrap items-center gap-1">
            {situacao !== "IGNORADOS" && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Vincular " + (row.original.name ?? "contato")}
                onClick={() => setContato(row.original)}
              >
                <Link2 aria-hidden="true" />
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="whitespace-nowrap"
              disabled={mutacao != null}
              onClick={() =>
                void ignorar(row.original.id, situacao === "IGNORADOS")
              }
            >
              {mutacao === row.original.id
                ? "Salvando…"
                : situacao === "IGNORADOS"
                  ? "Restaurar"
                  : "Ignorar"}
            </Button>
          </div>
        ),
    },
    {
      id: "name",
      header: "Contato",
      accessorKey: "name",
      identificadora: true,
    },
    { id: "number", header: "Telefone", accessorKey: "number" },
    {
      id: "ultima_mensagem",
      header: "Última mensagem",
      accessorKey: "ultima_mensagem",
    },
    { id: "atendente", header: "Atendente", accessorKey: "atendente" },
    { id: "fila", header: "Fila", accessorKey: "fila" },
  ];
  return (
    <PageContainer>
      <PageHeader title="Contatos do APChat" />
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
                q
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vincular contato</DialogTitle>
            <DialogDescription>
              {[contato?.name, contato?.number].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          {contato && (
            <FormularioVinculo
              contato={contato}
              url={url}
              fechar={() => setContato(undefined)}
              onSalvo={() => {
                setContato(undefined);
                estado.atualizar();
                setMensagem("Contato vinculado.");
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
}: {
  escritorioId: number;
  usuarioId: number;
  editar: boolean;
}) {
  const url = apiApchat(escritorioId, "sincronizacao");
  const chaveLote =
    "curciol:apchat:sincronizacao:" + escritorioId + ":" + usuarioId;
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [busca, setBusca] = useState("");
  const [progresso, setProgresso] = useState<string>();
  const [situacao, setSituacao] = useState("");
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const emCurso = useRef(false);
  const controleLote = useRef<AbortController | null>(null);
  const [retomada, setRetomada] = useState<PosicaoLote>();
  const [detalhe, setDetalhe] = useState<RegistroSincronizacao>();
  const estado = usarApchat<ListaSincronizacao>(
    url + queryApchat(consulta, { q: busca, situacao }),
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
    { id: "nome", header: "Pessoa", accessorKey: "nome", identificadora: true },
    { id: "telefone", header: "Telefone", accessorKey: "telefone" },
    {
      id: "cpfCnpj",
      header: "CPF/CNPJ",
      enableSorting: false,
      cell: ({ row }) =>
        formatarDocumentoPessoa(row.original.cpfCnpj ?? "") || "—",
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
      id: "email",
      header: "E-mail",
      accessorKey: "email",
      enableSorting: false,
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
          editar && (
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
          )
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
                busca || situacao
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
