"use client";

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
  Textarea,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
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

export const categoriasApchat = {
  CONFIRMACAO: "Confirma/Cancela Agendamento",
  CONFIRMADO: "Confirmado",
  CANCELAMENTO: "Cancelado",
  LEMBRETE: "Lembrete",
  OUTROS: "Outros",
} as const;
const situacoes = {
  APPROVED: "Aprovado",
  PENDING: "Em análise",
  REJECTED: "Reprovado",
  PAUSED: "Pausado",
  DISABLED: "Desativado",
  IN_APPEAL: "Em recurso",
  REMOVIDO: "Excluído da Meta",
} as Record<string, string>;
type Categoria = keyof typeof categoriasApchat;
type Campos = {
  descricao: string;
  tipoTemplate: "WHATSAPP" | "EMAIL";
  categoria: Categoria | "";
  titulo: string;
  template: string;
  rodape: string;
  botoes: string;
  respostasConfirmar: string;
  respostasCancelar: string;
  ignorarMaiusculas: boolean;
  templateConfirmadoId: string;
  templateCanceladoId: string;
  habilitado: boolean;
  observacao: string;
};
type Modelo = Omit<Campos, "categoria"> & {
  id: string;
  categoria: Categoria | null;
  origem: "META" | "CURCIOL";
  readonly: boolean;
  metaStatus?: string;
};
type Ramo = { id: string; descricao: string; categoria: Categoria };
type Dados = ListaApchat<Modelo> & { ramos: Ramo[] };
type Acoes = { criar: boolean; editar: boolean; excluir: boolean };
const select =
  "h-10 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function formatarBalão(texto: string) {
  return texto.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/gu).map((parte, i) => {
    if (i % 2 === 0) return parte;
    const conteudo = parte.slice(1, -1);
    if (parte.startsWith("*"))
      return (
        <strong key={i} className="font-semibold">
          {conteudo}
        </strong>
      );
    if (parte.startsWith("_")) return <em key={i}>{conteudo}</em>;
    return <s key={i}>{conteudo}</s>;
  });
}

function dadosForm(modelo?: Modelo): Campos {
  return {
    descricao: modelo?.descricao ?? "",
    tipoTemplate: modelo?.tipoTemplate ?? "WHATSAPP",
    categoria: modelo?.categoria ?? (modelo ? "" : "CONFIRMACAO"),
    titulo: modelo?.titulo ?? "",
    template: modelo?.template ?? "",
    rodape: modelo?.rodape ?? "",
    botoes: modelo?.botoes ?? "",
    respostasConfirmar: modelo?.respostasConfirmar ?? "Sim",
    respostasCancelar: modelo?.respostasCancelar ?? "Não",
    ignorarMaiusculas: modelo?.ignorarMaiusculas ?? true,
    templateConfirmadoId: modelo?.templateConfirmadoId ?? "",
    templateCanceladoId: modelo?.templateCanceladoId ?? "",
    habilitado: modelo?.habilitado ?? true,
    observacao: modelo?.observacao ?? "",
  };
}

function corpoForm(campos: Campos) {
  return {
    ...campos,
    categoria: campos.categoria || null,
    templateConfirmadoId: campos.templateConfirmadoId || null,
    templateCanceladoId: campos.templateCanceladoId || null,
  };
}

function FormularioTemplate({
  modelo,
  ramos,
  url,
  fechar,
  atualizar,
}: {
  modelo?: Modelo;
  ramos: Ramo[];
  url: string;
  fechar: () => void;
  atualizar: () => void;
}) {
  const prefixo = useId();
  const { register, control, handleSubmit, getValues } = useForm<Campos>({
    defaultValues: dadosForm(modelo),
  });
  const [erro, setErro] = useState("");
  const [previa, setPrevia] = useState<{ texto: string; botoes: string[] }>();
  const [acao, setAcao] = useState<"salvar" | "previa">();
  const ocupada = useRef(false);
  const [canal, categoria] = useWatch({
    control,
    name: ["tipoTemplate", "categoria"],
  });
  const meta = modelo?.origem === "META";
  const confirma = canal === "WHATSAPP" && categoria === "CONFIRMACAO";

  async function executar(tipo: "salvar" | "previa", valores: Campos) {
    if (ocupada.current) return;
    ocupada.current = true;
    setAcao(tipo);
    setErro("");
    const dados = {
      ...valores,
      tipoTemplate:
        modelo?.readonly || meta ? modelo.tipoTemplate : valores.tipoTemplate,
    };
    try {
      if (tipo === "previa") {
        const resultado = await enviarApchat<{
          texto: string;
          botoes: string[];
        }>(
          url + "/previa",
          "POST",
          corpoForm({
            ...dados,
            descricao: dados.descricao || "Prévia",
          }),
        );
        setPrevia(resultado);
      } else {
        await enviarApchat(
          url + (modelo ? "/" + modelo.id : ""),
          modelo ? "PUT" : "POST",
          corpoForm(dados),
        );
        atualizar();
        fechar();
      }
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      ocupada.current = false;
      setAcao(undefined);
    }
  }

  return (
    <form
      onSubmit={handleSubmit((valores) => executar("salvar", valores))}
      className="grid gap-4"
    >
      <div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor={prefixo + "nome"}>Nome</Label>
              <Input
                id={prefixo + "nome"}
                required
                maxLength={180}
                {...register("descricao")}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={prefixo + "canal"}>Canal</Label>
              <select
                id={prefixo + "canal"}
                className={select}
                disabled={Boolean(meta || modelo?.readonly)}
                {...register("tipoTemplate")}
              >
                <option value="WHATSAPP">WhatsApp</option>
                <option value="EMAIL">E-mail</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={prefixo + "categoria"}>Categoria</Label>
              <select
                id={prefixo + "categoria"}
                className={select}
                {...register("categoria")}
              >
                <option value="">Sem categoria</option>
                {Object.entries(categoriasApchat).map(([valor, nome]) => (
                  <option key={valor} value={valor}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor={prefixo + "titulo"}>
                {canal === "EMAIL" ? "Assunto" : "Título"}
              </Label>
              <Input
                id={prefixo + "titulo"}
                maxLength={255}
                required={canal === "EMAIL"}
                readOnly={meta}
                {...register("titulo")}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor={prefixo + "texto"}>Mensagem do template</Label>
              <Textarea
                id={prefixo + "texto"}
                rows={5}
                readOnly={meta}
                required={confirma}
                {...register("template")}
              />
              <p className="text-xs text-muted-foreground">
                Variáveis disponíveis incluem {"{{cliente}}"},{" "}
                {"{{data_inicial}}"} e {"{{profissional}}"}.
              </p>
            </div>
            {canal === "WHATSAPP" && (
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={prefixo + "rodape"}>Rodapé</Label>
                <Input
                  id={prefixo + "rodape"}
                  maxLength={60}
                  readOnly={meta}
                  {...register("rodape")}
                />
              </div>
            )}
            {confirma && (
              <>
                <div className="space-y-1">
                  <Label htmlFor={prefixo + "sim"}>
                    Respostas que confirmam
                  </Label>
                  <Textarea
                    id={prefixo + "sim"}
                    rows={2}
                    {...register("respostasConfirmar")}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={prefixo + "nao"}>
                    Respostas que cancelam
                  </Label>
                  <Textarea
                    id={prefixo + "nao"}
                    rows={2}
                    {...register("respostasCancelar")}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={prefixo + "ramo-sim"}>
                    Resposta automática ao SIM
                  </Label>
                  <select
                    id={prefixo + "ramo-sim"}
                    className={select}
                    {...register("templateConfirmadoId")}
                  >
                    <option value="">Selecione</option>
                    {ramos
                      .filter(({ categoria }) => categoria === "CONFIRMADO")
                      .map(({ id, descricao }) => (
                        <option key={id} value={id}>
                          {descricao}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={prefixo + "ramo-nao"}>
                    Resposta automática ao NÃO
                  </Label>
                  <select
                    id={prefixo + "ramo-nao"}
                    className={select}
                    {...register("templateCanceladoId")}
                  >
                    <option value="">Selecione</option>
                    {ramos
                      .filter(({ categoria }) => categoria === "CANCELAMENTO")
                      .map(({ id, descricao }) => (
                        <option key={id} value={id}>
                          {descricao}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={prefixo + "botoes"}>
                    Botões, um por linha
                  </Label>
                  <Textarea
                    id={prefixo + "botoes"}
                    rows={2}
                    readOnly={meta}
                    {...register("botoes")}
                  />
                </div>
                <label className="flex min-h-10 items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" {...register("ignorarMaiusculas")} />{" "}
                  Ignorar maiúsculas, minúsculas e acentos
                </label>
              </>
            )}
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" {...register("habilitado")} /> Habilitado
            </label>
          </div>
          {canal === "WHATSAPP" && (
            <section className="min-w-0 self-start rounded-lg border bg-muted/50 p-3">
              <h3 className="mb-2 text-base font-semibold">
                Prévia do WhatsApp
              </h3>
              {previa?.texto ? (
                <div className="ml-auto max-w-prose rounded-lg rounded-br-sm border bg-card p-3">
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {formatarBalão(previa.texto)}
                  </p>
                  {previa.botoes.length > 0 && (
                    <ul className="mt-3 space-y-2 border-t pt-3">
                      {previa.botoes.map((rotulo, i) => (
                        <li
                          key={i}
                          className="rounded-md border p-2 text-center text-sm text-primary"
                        >
                          {rotulo}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-right text-xs tabular-nums text-muted-foreground">
                    12:00
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Veja como a mensagem ficará com dados de exemplo.
                </p>
              )}
              <Button
                variant="outline"
                type="button"
                className="mt-3"
                disabled={Boolean(acao)}
                onClick={() => void executar("previa", getValues())}
              >
                {acao === "previa"
                  ? "Carregando…"
                  : previa
                    ? "Atualizar prévia"
                    : "Mostrar prévia"}
              </Button>
            </section>
          )}
        </div>
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}
      </div>
      <DialogFooter className="border-t pt-3">
        <Button
          type="button"
          variant="outline"
          onClick={fechar}
          disabled={Boolean(acao)}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={Boolean(acao)}>
          {acao === "salvar" ? "Salvando…" : "Salvar template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PaginaTemplatesApchat({
  escritorioId,
  acoes,
}: {
  escritorioId: number;
  acoes: Acoes;
}) {
  const url = apiApchat(escritorioId, "templates");
  const [consulta, setConsulta] = useState<TableQuery>(consultaInicial);
  const [busca, setBusca] = useState("");
  const [canal, setCanal] = useState("");
  const [categoria, setCategoria] = useState("");
  const [form, setForm] = useState<Modelo | "novo">();
  const [resultado, setResultado] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [importando, setImportando] = useState(false);
  const estado = usarApchat<Dados>(
    url + queryApchat(consulta, { q: busca, canal, categoria }),
  );
  const filtrar = (atualizar: (valor: string) => void, valor: string) => {
    atualizar(valor);
    setConsulta((atual) => ({ ...atual, page: 1 }));
  };
  async function importar() {
    if (importando) return;
    setImportando(true);
    setErroAcao("");
    try {
      const resumo = await enviarApchat<{
        novos: number;
        atualizados: number;
        removidos: number;
      }>(url + "/importar", "POST");
      setResultado(
        `${resumo.novos} novos, ${resumo.atualizados} atualizados e ${resumo.removidos} removidos.`,
      );
      estado.atualizar();
    } catch (falha) {
      setErroAcao(erroApchat(falha));
    } finally {
      setImportando(false);
    }
  }
  const colunas: ColunaDef<Modelo>[] = [
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {acoes.editar && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={"Editar " + row.original.descricao}
              onClick={() => setForm(row.original)}
            >
              <Pencil aria-hidden="true" />
            </Button>
          )}
          {acoes.excluir && (
            <ConfirmDialog
              trigger={
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={"Excluir " + row.original.descricao}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              }
              title="Excluir template?"
              description={row.original.descricao}
              confirmLabel="Excluir"
              destructive
              onConfirm={async () => {
                try {
                  await enviarApchat(url + "/" + row.original.id, "DELETE");
                  estado.atualizar();
                } catch (falha) {
                  setErroAcao(erroApchat(falha));
                }
              }}
            />
          )}
        </div>
      ),
    },
    {
      id: "descricao",
      accessorKey: "descricao",
      header: "Nome",
      identificadora: true,
    },
    {
      id: "categoria",
      header: "Categoria",
      accessorFn: ({ categoria }) =>
        categoria ? categoriasApchat[categoria] : "Sem categoria",
    },
    {
      id: "tipoTemplate",
      header: "Canal",
      accessorFn: ({ tipoTemplate }) =>
        tipoTemplate === "EMAIL" ? "E-mail" : "WhatsApp",
    },
    {
      id: "origem",
      header: "Origem",
      enableSorting: false,
      accessorFn: ({ origem, metaStatus }) =>
        origem === "META"
          ? "Meta · " + (situacoes[metaStatus ?? ""] ?? metaStatus ?? "")
          : "Curciol",
    },
    {
      id: "habilitado",
      header: "Status",
      enableSorting: false,
      cell: ({ row }) => (
        <StatusBadge
          label={row.original.habilitado ? "Habilitado" : "Desabilitado"}
          status={row.original.habilitado ? "success" : "default"}
        />
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title="Templates de mensagens"
        actions={
          <>
            {acoes.editar && (
              <Button
                variant="outline"
                disabled={importando}
                onClick={() => void importar()}
              >
                <Download aria-hidden="true" />
                {importando ? "Importando…" : "Importar da Meta"}
              </Button>
            )}
            {acoes.criar && (
              <Button onClick={() => setForm("novo")}>
                <Plus aria-hidden="true" />
                Novo template
              </Button>
            )}
          </>
        }
      />
      {resultado && (
        <p role="status" className="text-sm">
          {resultado}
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
          listKey="apchat-templates"
          columns={colunas}
          data={estado.dados ?? { ...consulta, itens: [], total: 0 }}
          onChange={setConsulta}
          loading={estado.carregando}
          getRowId={({ id }) => id}
          ariaLabel="Templates do escritório"
          empty={
            <EmptyState
              title={
                busca || canal || categoria
                  ? "Nenhum template para os filtros"
                  : "Nenhum template cadastrado"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                placeholder="Buscar nome do template…"
                label="Buscar nome do template"
                onSearch={(valor) => filtrar(setBusca, valor)}
              />
              <select
                aria-label="Filtrar canal"
                className={select + " w-auto"}
                value={canal}
                onChange={(e) => filtrar(setCanal, e.target.value)}
              >
                <option value="">Todos os canais</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="EMAIL">E-mail</option>
              </select>
              <select
                aria-label="Filtrar categoria"
                className={select + " w-auto max-w-full"}
                value={categoria}
                onChange={(e) => filtrar(setCategoria, e.target.value)}
              >
                <option value="">Todas as categorias</option>
                {Object.entries(categoriasApchat).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
              {(canal || categoria) && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    filtrar(setCanal, "");
                    setCategoria("");
                  }}
                >
                  Limpar filtros (
                  {Number(Boolean(canal)) + Number(Boolean(categoria))})
                </Button>
              )}
            </div>
          }
        />
      )}
      <Dialog
        open={Boolean(form)}
        onOpenChange={(aberto) => {
          if (!aberto) setForm(undefined);
        }}
      >
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              {form === "novo" ? "Novo template" : "Editar template"}
            </DialogTitle>
            <DialogDescription>
              Configure os textos de mensagem deste escritório.
            </DialogDescription>
          </DialogHeader>
          {form && (
            <FormularioTemplate
              key={form === "novo" ? "novo" : form.id}
              modelo={form === "novo" ? undefined : form}
              ramos={estado.dados?.ramos ?? []}
              url={url}
              fechar={() => setForm(undefined)}
              atualizar={() => {
                estado.atualizar();
                setResultado("Template salvo.");
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
