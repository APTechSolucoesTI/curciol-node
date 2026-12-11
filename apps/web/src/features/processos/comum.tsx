"use client";

import {
  Button,
  ConfigurableTable,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  NoPermissionState,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { formatarBR } from "@curciol/shared/datas";
import { normalizarMoedaTexto } from "@curciol/shared/money";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Controller,
  FormProvider,
  useForm,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { type z } from "zod";
import { ErroApi, requisitar } from "../../lib/api-cliente";

export type Json<T> = T extends bigint | Date
  ? string
  : T extends Array<infer U>
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;
export type Acoes = {
  ver: boolean;
  criar: boolean;
  editar: boolean;
  excluir: boolean;
};
export type Opcao = { id: string; nome: string; codigo?: string | null };
type Valores = Record<string, unknown>;
export const api = "/api/processos/";
const seletor =
  "min-h-11 w-full min-w-0 rounded-md border border-input bg-card px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:min-h-9";
const consultaInicial = { page: 1, pageSize: 20 };

export function usarDados<T>(url?: string, versao = 0, manterDados = false) {
  const [resultado, atualizar] = useState<{
    chave: string;
    versao: number;
    dados?: T;
    erro?: unknown;
  }>();
  useEffect(() => {
    if (!url) return;
    const controle = new AbortController();
    requisitar<T>(url, { signal: controle.signal }).then(
      (dados) => {
        if (!controle.signal.aborted) atualizar({ chave: url, versao, dados });
      },
      (erro: unknown) => {
        if (!controle.signal.aborted) atualizar({ chave: url, versao, erro });
      },
    );
    return () => controle.abort();
  }, [url, versao]);
  const atual = resultado?.chave === url && resultado?.versao === versao;
  return {
    dados:
      manterDados || resultado?.chave === url ? resultado?.dados : undefined,
    erro: atual ? resultado?.erro : undefined,
    carregando: Boolean(url && !atual),
  };
}

export function usarConsulta(
  recurso: string,
  filtros: Record<string, string> = {},
  cursor = false,
  filtrosColunas: Record<string, string | ((valor: string) => Record<string, string>)> = {},
) {
  const [busca, mudarBusca] = useState("");
  const q = busca.trim();
  const [consulta, mudarConsulta] = useState<TableQuery>(consultaInicial);
  const [cursores, mudarCursores] = useState<(string | null)[]>([null]);
  const assinatura = JSON.stringify(filtros) + ":" + q;
  const [anterior, mudarAnterior] = useState(assinatura);
  if (anterior !== assinatura) {
    mudarAnterior(assinatura);
    mudarConsulta((atual) => ({ ...atual, page: 1 }));
    mudarCursores([null]);
  }
  const parametros = new URLSearchParams({
    pageSize: String(consulta.pageSize),
  });
  if (q) parametros.set("q", q);
  for (const [nome, valor] of Object.entries(filtros))
    if (valor) parametros.set(nome, valor);
  for (const [coluna, nome] of Object.entries(filtrosColunas)) {
    const valor = consulta.filters?.[coluna];
    if (!valor) continue;
    if (typeof nome === "string") parametros.set(nome, valor);
    else for (const [campo, filtro] of Object.entries(nome(valor)))
      if (filtro) parametros.set(campo, filtro);
  }
  if (cursor && !consulta.sort) {
    const atual = cursores[consulta.page - 1];
    if (atual) parametros.set("cursor", atual);
  } else {
    parametros.set("page", String(consulta.page));
    if (consulta.sort) parametros.set("sort", consulta.sort);
    if (consulta.dir) parametros.set("dir", consulta.dir);
  }
  function alterar(proxima: TableQuery, proximoCursor?: string | null) {
    if (consulta.pageSize !== proxima.pageSize) {
      mudarCursores([null]);
      mudarConsulta({ ...proxima, page: 1 });
      return;
    }
    if (cursor && !proxima.sort && proxima.page > consulta.page && proximoCursor) {
      mudarCursores(cursores.slice(0, proxima.page - 1).concat(proximoCursor));
    }
    mudarConsulta(proxima);
  }
  return {
    endereco: api + recurso + "?" + parametros,
    consulta,
    busca,
    mudarBusca,
    alterar,
  };
}

export function TabelaProcessual<T extends { id: string }>({
  nome,
  listKey = nome,
  colunas,
  fonte,
  consulta,
  versao,
  ferramentas,
  limpar,
  cursor = false,
}: {
  nome: string;
  listKey?: string;
  colunas: ColunaDef<T>[];
  fonte: ReturnType<typeof usarConsulta>;
  consulta: ReturnType<
    typeof usarDados<{ itens: T[]; total?: number; proximo?: string | null }>
  >;
  versao: () => void;
  ferramentas?: ReactNode;
  limpar?: () => void;
  cursor?: boolean;
}) {
  const { dados, erro, carregando } = consulta;
  const { page, pageSize } = fonte.consulta;
  const [buscaVersao, mudarBuscaVersao] = useState(0);
  const filtrosColunasAtivos = Object.keys(fonte.consulta.filters ?? {}).length;
  useEffect(() => {
    if (!cursor && !carregando && dados?.total !== undefined) {
      const ultima = Math.max(1, Math.ceil(dados.total / pageSize));
      if (page > ultima) fonte.alterar({ ...fonte.consulta, page: ultima });
    }
  }, [carregando, cursor, dados?.total, fonte, page, pageSize]);
  if (erro instanceof ErroApi && erro.status === 403)
    return <NoPermissionState />;
  return (
    <ConfigurableTable
      key={buscaVersao}
      limpezaExterna
      listKey={listKey}
      ariaLabel={nome}
      columns={colunas}
      getRowId={(item) => item.id}
      data={{
        itens: dados?.itens ?? [],
        total: dados?.total ?? 0,
        page,
        pageSize,
      }}
      temProxima={cursor ? !carregando && Boolean(dados?.proximo) : undefined}
      onChange={(valor) => fonte.alterar(valor, dados?.proximo)}
      loading={carregando}
      error={erro}
      onRetry={versao}
      toolbar={
        <>
          <SearchInput
            key={buscaVersao}
            defaultValue={fonte.busca}
            onSearch={fonte.mudarBusca}
            label="Buscar registros"
            placeholder="Buscar número ou descrição…"
            loading={carregando}
          />
          {ferramentas}
          {(limpar || filtrosColunasAtivos > 0) && (
            <Button
              variant="ghost"
              onClick={() => {
                limpar?.();
                fonte.alterar({ page: 1, pageSize: fonte.consulta.pageSize });
                mudarBuscaVersao((v) => v + 1);
              }}
            >
              Limpar filtros
            </Button>
          )}
        </>
      }
      empty={
        <EmptyState
          title={
            fonte.busca || limpar || filtrosColunasAtivos
              ? "Nenhum resultado para os filtros"
              : "Nenhum registro"
          }
          action={
            fonte.busca || limpar ? (
              <Button
                variant="outline"
                onClick={() => {
                  fonte.mudarBusca("");
                  mudarBuscaVersao((n) => n + 1);
                  limpar?.();
                }}
              >
                Limpar filtros
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}

export function EstadoConsulta<T>({
  consulta,
  carregar,
  children,
}: {
  consulta: ReturnType<typeof usarDados<T>>;
  carregar: () => void;
  children: (dados: T) => ReactNode;
}) {
  if (consulta.carregando && !consulta.dados) return <LoadingState />;
  if (consulta.erro instanceof ErroApi && consulta.erro.status === 403)
    return <NoPermissionState />;
  if (consulta.erro)
    return (
      <ErrorState onRetry={carregar} description={mensagem(consulta.erro)} />
    );
  return consulta.dados ? children(consulta.dados) : <EmptyState />;
}

export function mensagem(erro: unknown) {
  return erro instanceof ErroApi
    ? erro.message
    : "Não foi possível concluir a ação.";
}

export function dataVisivel(valor?: string | null) {
  return valor
    ? formatarBR(valor.length === 10 ? valor : new Date(valor))
    : "—";
}

export function Painel({
  aberto,
  fechar,
  titulo,
  descricao,
  children,
}: {
  aberto: boolean;
  fechar: () => void;
  titulo: string;
  descricao: string;
  children: ReactNode;
}) {
  const origem = useRef<HTMLElement>(null);
  return (
    <Sheet
      open={aberto}
      onOpenChange={(valor) => {
        if (!valor) fechar();
      }}
    >
      <SheetContent
        className="w-full max-w-3xl"
        onOpenAutoFocus={() => {
          origem.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(evento) => {
          if (origem.current?.isConnected) {
            evento.preventDefault();
            origem.current.focus();
          }
        }}
      >
        <SheetHeader className="mb-5 pr-10">
          <SheetTitle>{titulo}</SheetTitle>
          <SheetDescription>{descricao}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function Dados({ campos }: { campos: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
      {campos.map(([rotulo, valor]) => (
        <div key={rotulo} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{rotulo}</dt>
          <dd className="break-words text-sm">{valor ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function usarVersao() {
  const [versao, mudar] = useState(0);
  return [versao, () => mudar((n) => n + 1)] as const;
}

export function usarAcao() {
  const trava = useRef(false);
  const [ocupado, mudarOcupado] = useState(false);
  const [erro, mudarErro] = useState("");
  const [retorno, mudarRetorno] = useState("");
  async function executar(
    acao: () => Promise<unknown>,
    confirmacao = "Alteração salva.",
  ) {
    if (trava.current) return;
    trava.current = true;
    mudarOcupado(true);
    mudarErro("");
    mudarRetorno("");
    try {
      await acao();
      mudarRetorno(confirmacao);
    } catch (falha) {
      mudarErro(mensagem(falha));
    } finally {
      trava.current = false;
      mudarOcupado(false);
    }
  }
  const feedback = erro ? (
    <p role="alert" className="text-sm text-destructive">
      {erro}
    </p>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      {ocupado ? "Salvando…" : retorno}
    </p>
  );
  return { executar, ocupado, feedback };
}

export function Formulario({
  esquema,
  inicial = {},
  salvar,
  children,
  rotulo = "Salvar",
  somenteLeitura,
}: {
  esquema: z.ZodType;
  inicial?: Valores;
  salvar: (dados: Valores) => Promise<void>;
  children: ReactNode;
  rotulo?: string;
  somenteLeitura?: boolean;
}) {
  const form = useForm<Valores>({
    defaultValues: inicial,
    shouldUnregister: true,
  });
  const [falha, mudarFalha] = useState("");
  const { isSubmitting } = form.formState;
  return (
    <FormProvider {...form}>
      <form
        className="grid gap-4"
        noValidate
        onSubmit={form.handleSubmit(async (entrada) => {
          mudarFalha("");
          const validada = esquema.safeParse(entrada);
          if (!validada.success) {
            for (const problema of validada.error.issues)
              form.setError(problema.path.join("."), {
                message: problema.message,
              });
            mudarFalha("Confira os campos do formulário.");
            return;
          }
          try {
            await salvar(validada.data as Valores);
          } catch (erro) {
            mudarFalha(mensagem(erro));
            if (erro instanceof ErroApi)
              for (const [chave, lista] of Object.entries(erro.campos ?? {}))
                form.setError(chave, { message: lista[0] });
          }
        })}
      >
        <fieldset
          disabled={isSubmitting || somenteLeitura}
          className="grid min-w-0 gap-4 sm:grid-cols-2"
        >
          {children}
        </fieldset>
        {falha && (
          <p
            role="alert"
            className="whitespace-pre-line text-sm text-destructive"
          >
            {falha}
          </p>
        )}
        {!somenteLeitura && (
          <div>
            <Button type="submit" disabled={isSubmitting} className="min-h-11">
              {isSubmitting ? "Salvando…" : rotulo}
            </Button>
          </div>
        )}
      </form>
    </FormProvider>
  );
}

type CampoProps = {
  nome: string;
  rotulo?: string;
  tipo?:
    | "texto"
    | "multilinha"
    | "data"
    | "moeda"
    | "inteiro"
    | "marcacao"
    | "linhas"
    | "cor";
  opcoes?: Opcao[];
  url?: string;
  obrigatorio?: boolean;
  multiplas?: boolean;
  dependeDe?: string;
  ocultarSemPai?: boolean;
  bloqueado?: boolean;
  buscar?: boolean;
  oculto?: boolean;
};

function valorTexto(valor: unknown) {
  return typeof valor === "string" || typeof valor === "number"
    ? String(valor)
    : "";
}

export function Campo({
  nome,
  rotulo = nome,
  tipo = "texto",
  opcoes,
  url,
  obrigatorio,
  multiplas,
  dependeDe,
  ocultarSemPai,
  bloqueado,
  buscar,
  oculto,
}: CampoProps) {
  const id = useId();
  const { control, setValue } = useFormContext<Valores>();
  const pai = useWatch({ control, name: dependeDe ?? "_semDependencia" });
  const paiAnterior = useRef(pai);
  useEffect(() => {
    if (paiAnterior.current !== pai) {
      paiAnterior.current = pai;
      setValue(nome, null, { shouldDirty: true });
    }
  }, [nome, pai, setValue]);
  const [busca, mudarBusca] = useState("");
  const [q, mudarQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => mudarQ(busca), 350);
    return () => clearTimeout(timer);
  }, [busca]);
  const deveBuscar = Boolean(url && (!dependeDe || pai || !ocultarSemPai));
  const parametros = new URLSearchParams();
  if (q) parametros.set("q", q);
  if (dependeDe && pai) parametros.set("pai", String(pai));
  const consulta = usarDados<Opcao[]>(
    deveBuscar
      ? url +
          (parametros.size ? (url?.includes("?") ? "&" : "?") + parametros : "")
      : undefined,
  );
  const lista = opcoes ?? consulta.dados ?? [];
  if (ocultarSemPai && !pai) return null;
  return (
    <Controller
      control={control}
      name={nome}
      render={({ field, fieldState }) => {
        const erro = fieldState.error?.message;
        const props = {
          id,
          "aria-invalid": Boolean(erro),
          "aria-describedby": erro ? id + "-erro" : undefined,
          required: obrigatorio,
          disabled: bloqueado,
        };
        const visual = valorTexto(field.value);
        if (oculto)
          return (
            <input type="hidden" ref={field.ref} value={visual} readOnly />
          );
        if (tipo === "marcacao")
          return (
            <div className="grid content-start gap-1">
              <label
                className="flex min-h-11 items-center gap-2 text-sm"
                htmlFor={id}
              >
                <input
                  {...props}
                  ref={field.ref}
                  type="checkbox"
                  className="size-4 accent-primary-action"
                  checked={Boolean(field.value)}
                  onChange={(evento) => field.onChange(evento.target.checked)}
                />
                {rotulo}
              </label>
              {erro && (
                <span id={id + "-erro"} className="text-sm text-destructive">
                  {erro}
                </span>
              )}
            </div>
          );
        return (
          <div
            className={
              "grid content-start gap-2 " +
              (tipo === "multilinha" || tipo === "linhas"
                ? "sm:col-span-2"
                : "")
            }
          >
            <Label htmlFor={id}>
              {rotulo}
              {obrigatorio ? " *" : ""}
            </Label>
            {opcoes || url ? (
              <>
                {buscar && (
                  <Input
                    aria-label={"Buscar " + rotulo.toLowerCase()}
                    placeholder="Filtrar opções…"
                    value={busca}
                    onChange={(evento) => mudarBusca(evento.target.value)}
                  />
                )}
                <select
                  {...props}
                  ref={field.ref}
                  className={seletor}
                  multiple={multiplas}
                  value={
                    multiplas
                      ? Array.isArray(field.value)
                        ? (field.value as string[])
                        : []
                      : visual
                  }
                  onBlur={field.onBlur}
                  onChange={(evento) =>
                    field.onChange(
                      multiplas
                        ? [...evento.target.selectedOptions].map(
                            ({ value }) => value,
                          )
                        : evento.target.value || (obrigatorio ? "" : null),
                    )
                  }
                >
                  {!multiplas && <option value="">Selecione</option>}
                  {visual && !lista.some((item) => item.id === visual) && (
                    <option value={visual}>Registro #{visual}</option>
                  )}
                  {multiplas &&
                    Array.isArray(field.value) &&
                    field.value
                      .filter((item) => !lista.some(({ id }) => id === item))
                      .map((item) => (
                        <option key={String(item)} value={String(item)}>
                          Registro #{String(item)}
                        </option>
                      ))}
                  {lista.map(({ id, nome }) => (
                    <option key={id} value={id}>
                      {nome}
                    </option>
                  ))}
                </select>
                {consulta.carregando && (
                  <span className="text-xs text-muted-foreground" role="status">
                    Carregando opções…
                  </span>
                )}
                {consulta.erro ? (
                  <span className="text-xs text-destructive" role="alert">
                    {mensagem(consulta.erro)}
                  </span>
                ) : null}
              </>
            ) : tipo === "multilinha" || tipo === "linhas" ? (
              <textarea
                {...props}
                ref={field.ref}
                rows={4}
                className={seletor + " py-2"}
                value={
                  tipo === "linhas" && Array.isArray(field.value)
                    ? field.value.join("\n")
                    : visual
                }
                onChange={(evento) =>
                  field.onChange(
                    tipo === "linhas"
                      ? evento.target.value.split("\n")
                      : evento.target.value,
                  )
                }
                onBlur={(evento) => {
                  if (tipo === "linhas")
                    setValue(
                      nome,
                      evento.target.value
                        .split("\n")
                        .map((v) => v.trim())
                        .filter(Boolean),
                    );
                  field.onBlur();
                }}
              />
            ) : tipo === "data" || tipo === "moeda" ? (
              <CampoFormatado
                {...props}
                rotulo={rotulo}
                tipo={tipo}
                valor={visual}
                gravar={field.onChange}
              />
            ) : (
              <Input
                {...props}
                ref={field.ref}
                value={visual}
                type={tipo === "inteiro" ? "number" : "text"}
                placeholder={tipo === "cor" ? "#0D2B5E" : undefined}
                onBlur={field.onBlur}
                onChange={(evento) => {
                  const v = evento.target.value;
                  field.onChange(
                    tipo === "inteiro" && v
                      ? Number(v)
                      : v || (obrigatorio ? "" : null),
                  );
                }}
              />
            )}
            {erro && (
              <p id={id + "-erro"} className="text-sm text-destructive">
                {erro}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}

function CampoFormatado({
  tipo,
  valor,
  gravar,
  rotulo,
  ...props
}: {
  tipo: "data" | "moeda";
  valor: string;
  gravar: (valor: string | null) => void;
  rotulo: string;
  id: string;
  required?: boolean;
  disabled?: boolean;
  "aria-invalid": boolean;
  "aria-describedby"?: string;
}) {
  const [digitos, mudarDigitos] = useState(() =>
    tipo === "data" && /^\d{4}-\d{2}-\d{2}/u.test(valor)
      ? valor.slice(0, 10).split("-").reverse().join("/")
      : valor,
  );
  return (
    <Input
      {...props}
      value={digitos}
      inputMode={tipo === "data" ? "numeric" : "decimal"}
      placeholder={tipo === "data" ? "DD/MM/AAAA" : "0,00"}
      aria-label={rotulo}
      onChange={(evento) => {
        const v = evento.target.value;
        if (tipo === "data") {
          const raw = v.replace(/\D/gu, "").slice(0, 8);
          const partes = [
            raw.slice(0, 2),
            raw.slice(2, 4),
            raw.slice(4),
          ].filter(Boolean);
          mudarDigitos(partes.join("/"));
          gravar(raw.length === 8 ? partes.reverse().join("-") : raw || null);
        } else {
          mudarDigitos(v);
          gravar(v ? (normalizarMoedaTexto(v) ?? v) : null);
        }
      }}
    />
  );
}

export function Filtro({
  rotulo,
  valor,
  mudar,
  url,
  opcoes,
  opcaoVazia = "Todos",
}: {
  rotulo: string;
  valor: string;
  mudar: (valor: string) => void;
  url?: string;
  opcoes?: Opcao[];
  opcaoVazia?: string;
}) {
  const id = useId();
  const fonte = usarDados<Opcao[]>(url);
  return (
    <div className="grid min-w-32 gap-1">
      <Label htmlFor={id}>{rotulo}</Label>
      <select
        id={id}
        className={seletor}
        value={valor}
        onChange={(evento) => mudar(evento.target.value)}
      >
        <option value="">{opcaoVazia}</option>
        {valor &&
          !(opcoes ?? fonte.dados ?? []).some(({ id }) => id === valor) && (
            <option value={valor}>Registro #{valor}</option>
          )}
        {(opcoes ?? fonte.dados ?? []).map((item) => (
          <option key={item.id} value={item.id}>
            {item.nome}
          </option>
        ))}
      </select>
    </div>
  );
}

export function enviar<T = unknown>(caminho: string, dados: object = {}) {
  return requisitar<T>(api + caminho, {
    method: "POST",
    body: JSON.stringify(dados),
  });
}
