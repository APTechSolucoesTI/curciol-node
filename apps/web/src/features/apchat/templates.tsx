"use client";

import { tamanhoEmail } from "@curciol/shared/email";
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
  DialogTrigger,
  EmptyState,
  Input,
  Label,
  PageContainer,
  PageHeader,
  SearchInput,
  StatusBadge,
  Textarea,
  toast,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
import { useDadosEmail } from "../email/apmail";
import { CorpoEmail } from "../email/corpo-email";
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
  assinaturaModo?: "PADRAO" | "OUTRA" | "NENHUMA";
  botaoConfirmarTexto?: string | null;
  botaoConfirmarCor?: string | null;
  botaoCancelarTexto?: string | null;
  botaoCancelarCor?: string | null;
};
type AnexoEmail = { id: string; nomeOriginal: string; tamanho: number };
type ExtrasSalvos = { assinatura: string | null; anexos: AnexoEmail[] };
type PreviaEmail = { assunto: string; html: string; avisos: string[]; anexos: AnexoEmail[] };
type Ramo = { id: string; descricao: string; categoria: Categoria };
type CategoriaResposta = "CONFIRMADO" | "CANCELAMENTO";
const camposResposta = {
  CONFIRMADO: { rotulo: "SIM", campo: "templateConfirmadoId" },
  CANCELAMENTO: { rotulo: "NÃO", campo: "templateCanceladoId" },
} as const;
const variaveisResposta = [
  "cliente",
  "data_inicial",
  "profissional",
  "agenda_nome",
  "escritorio",
];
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

function NovoTemplateResposta({
  categoria,
  url,
  onSalvo,
}: {
  categoria: CategoriaResposta;
  url: string;
  onSalvo: (ramo: Ramo) => void;
}) {
  const prefixo = useId();
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");
  const pendente = useRef(false);
  const mensagem = useRef<HTMLTextAreaElement>(null);
  const { register, handleSubmit, setValue, reset, formState } = useForm({
    defaultValues: { descricao: "", template: "" },
  });
  const { ref, ...registroMensagem } = register("template", {
    validate: (valor) => Boolean(valor.trim()) || "Escreva a mensagem.",
  });

  async function salvar({
    descricao,
    template,
  }: {
    descricao: string;
    template: string;
  }) {
    if (pendente.current) return;
    pendente.current = true;
    setErro("");
    try {
      const nome = descricao.trim().toLocaleUpperCase("pt-BR");
      const ramo = await enviarApchat<Ramo>(url, "POST", {
        descricao: nome,
        titulo: nome,
        template: template.trim(),
        tipoTemplate: "WHATSAPP",
        categoria,
        habilitado: true,
      });
      onSalvo(ramo);
      setAberto(false);
      reset();
      toast.success("Template criado e escolhido para esta resposta.");
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      pendente.current = false;
    }
  }

  function inserirVariavel(variavel: string) {
    const campo = mensagem.current;
    if (!campo) return;
    const insercao = "{{" + variavel + "}}";
    const inicio = campo.selectionStart;
    const novo =
      campo.value.slice(0, inicio) +
      insercao +
      campo.value.slice(campo.selectionEnd);
    if (novo.length > campo.maxLength) return;
    setValue("template", novo, { shouldDirty: true, shouldValidate: true });
    campo.focus();
    campo.setSelectionRange(inicio + insercao.length, inicio + insercao.length);
  }

  function mudarAbertura(proximo: boolean) {
    if (pendente.current) return;
    if (!proximo) {
      reset();
      setErro("");
    }
    setAberto(proximo);
  }

  return (
    <Dialog open={aberto} onOpenChange={mudarAbertura}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Criar template para {camposResposta[categoria].rotulo}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Criar template de resposta</DialogTitle>
          <DialogDescription>
            Resposta de WhatsApp na categoria {categoriasApchat[categoria]}.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(evento) => {
            evento.stopPropagation();
            void handleSubmit(salvar)(evento);
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={prefixo + "descricao"}>Descrição</Label>
            <Input
              id={prefixo + "descricao"}
              required
              maxLength={180}
              aria-invalid={Boolean(formState.errors.descricao)}
              aria-describedby={
                formState.errors.descricao
                  ? prefixo + "erro-descricao"
                  : undefined
              }
              {...register("descricao", {
                validate: (valor) =>
                  Boolean(valor.trim()) || "Informe a descrição.",
              })}
            />
            {formState.errors.descricao && (
              <p
                id={prefixo + "erro-descricao"}
                role="alert"
                className="text-sm text-destructive"
              >
                {formState.errors.descricao.message}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor={prefixo + "mensagem"}>Mensagem</Label>
            <Textarea
              id={prefixo + "mensagem"}
              required
              rows={5}
              maxLength={20_000}
              aria-invalid={Boolean(formState.errors.template)}
              aria-describedby={
                formState.errors.template
                  ? prefixo + "erro-mensagem"
                  : undefined
              }
              {...registroMensagem}
              ref={(campo) => {
                ref(campo);
                mensagem.current = campo;
              }}
            />
            {formState.errors.template && (
              <p
                id={prefixo + "erro-mensagem"}
                role="alert"
                className="text-sm text-destructive"
              >
                {formState.errors.template.message}
              </p>
            )}
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Inserir variável"
          >
            {variaveisResposta.map((variavel) => (
              <Button
                key={variavel}
                type="button"
                variant="outline"
                size="sm"
                className="font-mono"
                onClick={() => inserirVariavel(variavel)}
              >
                {"{{" + variavel + "}}"}
              </Button>
            ))}
          </div>
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={formState.isSubmitting}
              onClick={() => mudarAbertura(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting ? "Salvando…" : "Salvar resposta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FormularioTemplate({
  modelo,
  ramos,
  url,
  fechar,
  atualizar,
  atualizarRamos,
  podeCriarResposta,
}: {
  modelo?: Modelo;
  ramos: Ramo[];
  url: string;
  fechar: () => void;
  atualizar: () => void;
  atualizarRamos: () => void;
  podeCriarResposta: boolean;
}) {
  const prefixo = useId();
  const { register, control, handleSubmit, setValue } = useForm<Campos>({
    defaultValues: dadosForm(modelo),
  });
  const [erro, setErro] = useState("");
  const [previa, setPrevia] = useState<{ texto: string; botoes: string[] }>();
  const [previaAberta, setPreviaAberta] = useState(false);
  const [previaCarregando, setPreviaCarregando] = useState(false);
  const [erroPrevia, setErroPrevia] = useState("");
  const [versaoPrevia, atualizarPrevia] = useState(0);
  const ultimaVersao = useRef(-1);
  const botaoPrevia = useRef<HTMLButtonElement>(null);
  const [salvando, setSalvando] = useState(false);
  const [ramosNovos, setRamosNovos] = useState<Ramo[]>([]);
  const ocupada = useRef(false);
  const meta = modelo?.origem === "META";
  const campos = { ...dadosForm(modelo), ...useWatch({ control }) };
  const canal =
    modelo?.readonly || meta ? modelo.tipoTemplate : campos.tipoTemplate;
  const categoria = campos.categoria;
  const confirma = canal === "WHATSAPP" && categoria === "CONFIRMACAO";
  const arquivosUrl = url.replace("/api/apchat/", "/api/email/");
  const extrasSalvos = useDadosEmail<ExtrasSalvos>(modelo?.tipoTemplate === "EMAIL" ? arquivosUrl + "/" + modelo.id : null);
  const [extras, setExtras] = useState({
    assinaturaModo: modelo?.assinaturaModo ?? "PADRAO",
    botaoConfirmarTexto: modelo?.botaoConfirmarTexto ?? "Confirmar presença",
    botaoConfirmarCor: modelo?.botaoConfirmarCor ?? "#2e7d32",
    botaoCancelarTexto: modelo?.botaoCancelarTexto ?? "Cancelar agendamento",
    botaoCancelarCor: modelo?.botaoCancelarCor ?? "#c62828",
  });
  const [arquivoAssinatura, setArquivoAssinatura] = useState<File>();
  const [anexosNovos, setAnexosNovos] = useState<File[]>([]);
  const [anexosTirados, setAnexosTirados] = useState<Set<string>>(new Set());
  const [previaEmail, setPreviaEmail] = useState<PreviaEmail>();
  const temBotoesEmail = categoria === "CONFIRMACAO" &&
    /(?:\{\{\s*\$?|\{\$)(?:botoes|link_confirmacao|link_cancelamento)(?:\s*\}\}|\})/iu.test(campos.template);
  const entradaEmailPrevia = JSON.stringify({ ...corpoForm({
    ...campos, tipoTemplate: "EMAIL", descricao: campos.descricao || "Prévia",
  }), email: extras });
  const ramosDisponiveis = [
    ...new Map(
      [...ramosNovos, ...ramos].map((ramo) => [ramo.id, ramo]),
    ).values(),
  ];
  function selecionarRamo(categoriaResposta: CategoriaResposta, ramo: Ramo) {
    setRamosNovos((anteriores) => [...anteriores, ramo]);
    setValue(camposResposta[categoriaResposta].campo, ramo.id, {
      shouldDirty: true,
    });
    atualizarRamos();
  }
  const entradaPrevia = JSON.stringify(
    corpoForm({
      ...campos,
      tipoTemplate: canal,
      descricao: campos.descricao || "Prévia",
    }),
  );

  useEffect(() => {
    if (!previaAberta || canal !== "WHATSAPP") return;
    const controle = new AbortController();
    const espera = ultimaVersao.current === versaoPrevia ? 800 : 0;
    ultimaVersao.current = versaoPrevia;
    const timer = setTimeout(() => {
      setPreviaCarregando(true);
      setErroPrevia("");
      void requisitar<{ texto: string; botoes: string[] }>(url + "/previa", {
        method: "POST",
        body: entradaPrevia,
        signal: controle.signal,
      })
        .then((resultado) => {
          if (!controle.signal.aborted) setPrevia(resultado);
        })
        .catch((falha: unknown) => {
          if (!controle.signal.aborted) setErroPrevia(erroApchat(falha));
        })
        .finally(() => {
          if (!controle.signal.aborted) setPreviaCarregando(false);
        });
    }, espera);
    return () => {
      controle.abort();
      clearTimeout(timer);
    };
  }, [canal, entradaPrevia, previaAberta, url, versaoPrevia]);

  useEffect(() => {
    if (!previaAberta || canal !== "EMAIL") return;
    const controle = new AbortController();
    const espera = ultimaVersao.current === versaoPrevia ? 800 : 0;
    ultimaVersao.current = versaoPrevia;
    const timer = setTimeout(() => {
      setPreviaCarregando(true);
      setErroPrevia("");
      void requisitar<PreviaEmail>(url + (modelo?.tipoTemplate === "EMAIL" ? "/" + modelo.id : "") + "/previa", {
        method: "POST", body: entradaEmailPrevia, signal: controle.signal,
      }).then((resposta) => {
        if (!controle.signal.aborted) setPreviaEmail(resposta);
      }, (falha: unknown) => {
        if (!controle.signal.aborted) setErroPrevia(erroApchat(falha));
      }).finally(() => {
        if (!controle.signal.aborted) setPreviaCarregando(false);
      });
    }, espera);
    return () => { controle.abort(); clearTimeout(timer); };
  }, [canal, entradaEmailPrevia, modelo?.id, modelo?.tipoTemplate, previaAberta, url, versaoPrevia]);

  async function enviarArquivo(arquivo: File, recurso: string) {
    const formulario = new FormData();
    formulario.append("arquivo", arquivo);
    return (await requisitar<{ id: string }>(arquivosUrl + "/" + recurso, { method: "POST", body: formulario })).id;
  }

  async function salvar(valores: Campos) {
    if (ocupada.current) return;
    ocupada.current = true;
    setSalvando(true);
    setErro("");
    const dados = {
      ...valores,
      tipoTemplate:
        modelo?.readonly || meta ? modelo.tipoTemplate : valores.tipoTemplate,
    };
    try {
      const email = dados.tipoTemplate === "EMAIL" ? {
        ...extras,
        assinaturaVersaoId: arquivoAssinatura && extras.assinaturaModo === "OUTRA"
          ? await enviarArquivo(arquivoAssinatura, "assinatura") : undefined,
        manter: extrasSalvos.dados?.anexos.filter(({ id }) => !anexosTirados.has(id)).map(({ id }) => id),
        novos: await Promise.all(anexosNovos.map((anexo) => enviarArquivo(anexo, "anexos"))),
      } : undefined;
      await enviarApchat(
        url + (modelo ? "/" + modelo.id : ""),
        modelo ? "PUT" : "POST",
        { ...corpoForm(dados), email },
      );
      atualizar();
      fechar();
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      ocupada.current = false;
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(salvar)} className="grid gap-4">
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
                {(["CONFIRMADO", "CANCELAMENTO"] as const).map((ramo) => {
                  const { rotulo, campo } = camposResposta[ramo];
                  return (
                    <div key={ramo} className="space-y-2">
                      <Label htmlFor={prefixo + campo}>
                        Resposta automática ao {rotulo}
                      </Label>
                      <select
                        id={prefixo + campo}
                        className={select}
                        value={campos[campo]}
                        {...register(campo)}
                      >
                        <option value="">Selecione</option>
                        {ramosDisponiveis
                          .filter(({ categoria }) => categoria === ramo)
                          .map(({ id, descricao }) => (
                            <option key={id} value={id}>
                              {descricao}
                            </option>
                          ))}
                      </select>
                      {podeCriarResposta && (
                        <NovoTemplateResposta
                          categoria={ramo}
                          url={url}
                          onSalvo={(salvo) => selecionarRamo(ramo, salvo)}
                        />
                      )}
                    </div>
                  );
                })}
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
            {canal === "EMAIL" && <div className="space-y-3 sm:col-span-2">
              {temBotoesEmail && <div className="space-y-2">
                <h3 className="text-sm font-semibold">Botões do cliente</h3>
                {([
                  ["botaoConfirmarTexto", "botaoConfirmarCor", "Texto do botão que confirma"],
                  ["botaoCancelarTexto", "botaoCancelarCor", "Texto do botão que cancela"],
                ] as const).map(([texto, cor, rotulo]) => <div key={texto} className="flex flex-wrap items-end gap-2">
                  <label className="min-w-44 flex-1 space-y-1 text-sm"><span>{rotulo}</span>
                    <Input maxLength={60} value={extras[texto]} onChange={(evento) => setExtras({ ...extras, [texto]: evento.target.value })} />
                  </label>
                  <label className="space-y-1 text-sm"><span>Cor</span>
                    <Input aria-label={"Cor · " + rotulo} type="color" className="w-16" value={extras[cor]} onChange={(evento) => setExtras({ ...extras, [cor]: evento.target.value })} />
                  </label>
                </div>)}
              </div>}
              <label className="block space-y-1 text-sm"><span>Assinatura</span>
                <select className={select} value={extras.assinaturaModo} onChange={(evento) =>
                  setExtras({ ...extras, assinaturaModo: evento.target.value as typeof extras.assinaturaModo })}>
                  <option value="PADRAO">Padrão do escritório</option>
                  <option value="OUTRA">Outra</option>
                  <option value="NENHUMA">Sem assinatura</option>
                </select>
              </label>
              {extras.assinaturaModo === "OUTRA" && <label className="block space-y-1 text-sm">
                <span>Arquivo da assinatura</span>
                {extrasSalvos.dados?.assinatura && <span className="block text-muted-foreground">Atual · {extrasSalvos.dados.assinatura}</span>}
                <Input type="file" accept=".png,.jpg,.jpeg,.gif,.html,.htm,.zip" onChange={(evento) => setArquivoAssinatura(evento.target.files?.[0])} />
              </label>}
              <p className="text-sm font-medium">Anexos do template</p>
              {extrasSalvos.dados?.anexos.map((anexo) => <label key={anexo.id} className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={!anexosTirados.has(anexo.id)} onChange={(evento) => {
                  const proximos = new Set(anexosTirados);
                  if (evento.target.checked) proximos.delete(anexo.id); else proximos.add(anexo.id);
                  setAnexosTirados(proximos);
                }} /> {anexo.nomeOriginal} · {tamanhoEmail(anexo.tamanho)}
              </label>)}
              {Boolean(extrasSalvos.erro) && <p className="text-sm text-destructive" role="alert">{erroApchat(extrasSalvos.erro)}</p>}
              <label className="block space-y-1 text-sm">
                <span>Acrescentar anexos (10 MB cada, 20 MB no total)</span>
                <Input type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.txt,.zip"
                  onChange={(evento) => setAnexosNovos(Array.from(evento.target.files ?? []))} />
              </label>
            </div>}
          </div>
          {canal === "EMAIL" && <section className="min-w-0 space-y-2 self-start rounded-lg border bg-muted/50 p-3">
            <h3 className="text-base font-semibold">Prévia do e-mail (como o cliente vê)</h3>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => {
                setPreviaAberta(!previaAberta);
                atualizarPrevia((versao) => versao + 1);
              }}>{previaAberta ? "Ocultar prévia" : "Mostrar prévia"}</Button>
              {previaAberta && <Button type="button" variant="outline" onClick={() => atualizarPrevia((versao) => versao + 1)}>Atualizar prévia</Button>}
            </div>
            {previaAberta && previaCarregando && <p role="status" className="text-sm">Atualizando prévia…</p>}
            {previaAberta && erroPrevia && <p role="alert" className="text-sm text-destructive">{erroPrevia}</p>}
            {previaAberta && previaEmail && <>
              <p className="text-sm font-semibold">Assunto · {previaEmail.assunto}</p>
              <CorpoEmail titulo="Prévia do template de e-mail" html={previaEmail.html} />
              {previaEmail.avisos.map((aviso) => <p key={aviso} className="text-sm text-muted-foreground">{aviso}</p>)}
              {arquivoAssinatura && <p className="text-sm">A assinatura nova aparece na prévia depois de salvar o template.</p>}
              {previaEmail.anexos.filter(({ id }) => !anexosTirados.has(id)).map((anexo) =>
                <p key={anexo.id} className="text-sm">{anexo.nomeOriginal} · {tamanhoEmail(anexo.tamanho)}</p>
              )}
              {anexosNovos.map((anexo, indice) => <p key={indice} className="rounded border border-dashed p-2 text-sm">{anexo.name} · {tamanhoEmail(anexo.size)} (novo)</p>)}
            </>}
          </section>}
          {canal === "WHATSAPP" && (
            <section className="min-w-0 self-start rounded-lg border bg-muted/50 p-3">
              <h3 className="mb-2 text-base font-semibold">
                Prévia do WhatsApp
              </h3>
              {previaAberta && previa?.texto ? (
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
              {previaAberta && previaCarregando && (
                <p role="status" className="mt-2 text-sm text-muted-foreground">
                  Atualizando prévia…
                </p>
              )}
              {previaAberta && erroPrevia && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {erroPrevia}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  ref={botaoPrevia}
                  disabled={salvando}
                  onClick={() => {
                    setPreviaAberta(true);
                    atualizarPrevia((versao) => versao + 1);
                  }}
                >
                  {previaAberta ? "Atualizar prévia" : "Mostrar prévia"}
                </Button>
                {previaAberta && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setPreviaAberta(false);
                      setPreviaCarregando(false);
                      setErroPrevia("");
                      setPrevia(undefined);
                      botaoPrevia.current?.focus();
                    }}
                  >
                    Ocultar prévia
                  </Button>
                )}
              </div>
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
          disabled={salvando}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar template"}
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
  const [origem, setOrigem] = useState("");
  const [habilitado, setHabilitado] = useState("");
  const [versaoBusca, renovarBusca] = useState(0);
  const [form, setForm] = useState<Modelo | "novo">();
  const [resultado, setResultado] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [importando, setImportando] = useState(false);
  const estado = usarApchat<Dados>(
    url +
      queryApchat(consulta, { q: busca, canal, categoria, origem, habilitado }),
  );
  const filtrosAtivos = [busca, canal, categoria, origem, habilitado].filter(
    (valor) => valor.trim(),
  ).length;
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
          {acoes.excluir && !row.original.readonly && (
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
                filtrosAtivos
                  ? "Nenhum template para os filtros"
                  : "Nenhum template cadastrado"
              }
            />
          }
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                key={versaoBusca}
                defaultValue={busca}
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
                <option value="SEM_CATEGORIA">Sem categoria</option>
                {Object.entries(categoriasApchat).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrar origem"
                className={select + " w-auto"}
                value={origem}
                onChange={(e) => filtrar(setOrigem, e.target.value)}
              >
                <option value="">Todas as origens</option>
                <option value="CURCIOL">Curciol</option>
                <option value="META">Meta</option>
              </select>
              <select
                aria-label="Filtrar habilitação"
                className={select + " w-auto"}
                value={habilitado}
                onChange={(e) => filtrar(setHabilitado, e.target.value)}
              >
                <option value="">Todos os status</option>
                <option value="1">Habilitado</option>
                <option value="0">Desabilitado</option>
              </select>
              {filtrosAtivos > 0 && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    filtrar(setCanal, "");
                    setCategoria("");
                    setOrigem("");
                    setHabilitado("");
                    setBusca("");
                    renovarBusca((versao) => versao + 1);
                  }}
                >
                  Limpar filtros ({filtrosAtivos})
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
              podeCriarResposta={acoes.criar}
              atualizarRamos={estado.atualizar}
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
