"use client";

import { combinarDataHoraSP } from "@curciol/shared/datas";
import { tamanhoEmail } from "@curciol/shared/email";
import {
  Button, EmptyState, ErrorState, Input, LoadingState, NoPermissionState,
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger, StatusBadge, Textarea,
} from "@curciol/ui";
import { Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { CorpoEmail } from "./corpo-email";
import { EstadoDadosEmail, useDadosEmail } from "./apmail";

type Anexo = { id: string; nome: string; tamanho: number };
type Modelo = {
  id: string; nome: string; titulo: string | null;
  template: string | null; assinaturaModo: string;
};
type Saida = {
  id: string; assunto: string; destino: string; status: string | null;
  erro: string | null; tentativas: number | null; anexos: Anexo[];
};
type Dados = {
  aceitou: boolean; teste: boolean; podeEditar: boolean;
  categoria: "CONFIRMACAO" | "LEMBRETE" | null;
  inicio: string;
  contatos: { email: string; nome: string }[];
  modelos: Modelo[]; historico: Saida[];
};
type Previa = {
  assunto: string; html: string;
  anexos: { id: string; nomeOriginal: string; tamanho: number }[];
};
type Campos = {
  templateId: string; destino: string; manual: boolean; assunto: string;
  corpo: string; assinatura: "PADRAO" | "TEMPLATE" | "ARQUIVO" | "NENHUMA";
  agendar: boolean; horario: string;
};

const seletor = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring";
const estados: Record<string, string> = {
  enviado: "Enviado", falhou: "Falhou", bloqueado_ambiente: "Bloqueado",
  rejeitado: "Rejeitado",
  pendente: "Na fila", enviando: "Enviando",
};
const dataHora = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
});
const variaveis = ["cliente", "data_consulta", "profissional", "escritorio", "botoes"];

function falha(erro: unknown) {
  return erro instanceof Error ? erro.message : "Não foi possível concluir a ação.";
}

function DadosHistoricoEmail({ url }: { url: string }) {
  const consulta = useDadosEmail<{ html: string; tentativas: { tentativa: number; status: string; erro: string | null; feitoEm: string }[] }>(url);
  if (!consulta.dados || consulta.erro) return <EstadoDadosEmail {...consulta} />;
  return <div className="space-y-2">
    <CorpoEmail titulo="Corpo do e-mail enviado" html={consulta.dados.html} />
    {consulta.dados.tentativas.length > 0 && <ul className="space-y-1">
      {consulta.dados.tentativas.map((item) => <li key={item.tentativa} className="text-sm">
        {item.tentativa ? "Tentativa " + item.tentativa : "Validação do envio"} · {item.status}{item.erro ? " · " + item.erro : ""}
      </li>)}
    </ul>}
  </div>;
}

function EnvioEmail({ dados, url, concluir }: { dados: Dados; url: string; concluir: (texto: string) => void }) {
  const modeloInicial = dados.modelos[0];
  const dataSugerida = new Date(new Date(dados.inicio).getTime() - 86400000);
  const { register, control, handleSubmit, getValues, setValue } = useForm<Campos>({
    defaultValues: {
      templateId: modeloInicial?.id ?? "", destino: dados.teste ? "" : dados.contatos[0]?.email ?? "",
      assunto: modeloInicial?.titulo ?? "", corpo: modeloInicial?.template ?? "",
      assinatura: modeloInicial?.assinaturaModo === "OUTRA" ? "TEMPLATE" :
        modeloInicial?.assinaturaModo === "NENHUMA" ? "NENHUMA" : "PADRAO",
      manual: !modeloInicial, agendar: false,
      horario: dataSugerida > new Date() ? dataHora.format(dataSugerida).replace(" ", "T") : "",
    },
  });
  const [manual, agendar, templateId, assinatura] = useWatch({ control, name: ["manual", "agendar", "templateId", "assinatura"] });
  const [previa, setPrevia] = useState<Previa>();
  const [anexosModelo, setAnexosModelo] = useState<Previa["anexos"]>();
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [arquivoAssinatura, setArquivoAssinatura] = useState<File>();
  const [ignorados, setIgnorados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const lock = useRef(false);
  const editor = useRef<HTMLTextAreaElement | null>(null);
  const corpo = register("corpo");
  const template = register("templateId");

  function entrada(campos: Campos, novosAnexos?: string[]) {
    const [dia, hora] = campos.horario.split("T");
    return {
      templateId: campos.templateId || undefined, destino: campos.destino || undefined,
      enviarEm: campos.agendar && dia && hora ? combinarDataHoraSP(dia, hora).toISOString() : undefined,
      manual: campos.manual ? {
        assunto: campos.assunto, corpo: campos.corpo, assinatura: campos.assinatura,
        usarAnexos: anexosModelo?.filter(({ id }) => !ignorados.has(id)).map(({ id }) => id),
        novosAnexos,
      } : undefined,
    };
  }

  async function executar(tipo: "previa" | "envio", campos: Campos) {
    if (lock.current) return;
    lock.current = true;
    setOcupado(true);
    setErro("");
    try {
      if (tipo === "previa") {
        const resposta = await requisitar<Previa>(url + "/previa", {
          method: "POST", body: JSON.stringify({ ...entrada(campos), destino: undefined, enviarEm: undefined,
            manual: campos.manual ? { assunto: campos.assunto, corpo: campos.corpo, assinatura: campos.assinatura } : undefined }),
        });
        setPrevia(resposta);
        setAnexosModelo(resposta.anexos);
      } else {
        const ids: string[] = [];
        for (const arquivo of arquivos) {
          const formulario = new FormData();
          formulario.append("arquivo", arquivo);
          const anexo = await requisitar<{ id: string }>(url + "/anexos", { method: "POST", body: formulario });
          ids.push(anexo.id);
        }
        let assinaturaVersaoId: string | undefined;
        if (campos.manual && campos.assinatura === "ARQUIVO") {
          if (!arquivoAssinatura) throw new Error("Selecione um arquivo para a assinatura deste envio.");
          const formulario = new FormData();
          formulario.append("arquivo", arquivoAssinatura);
          assinaturaVersaoId = (await requisitar<{ id: string }>(url + "/assinatura", { method: "POST", body: formulario })).id;
        }
        const dados = entrada(campos, ids);
        await requisitar(url, { method: "POST", body: JSON.stringify({
          ...dados, manual: dados.manual ? { ...dados.manual, assinaturaVersaoId } : undefined,
        }) });
        concluir(campos.agendar ? "Lembrete de e-mail agendado." : "E-mail colocado na fila de envio.");
      }
    } catch (erro) {
      setErro(falha(erro));
    } finally {
      lock.current = false;
      setOcupado(false);
    }
  }

  useEffect(() => {
    if (!templateId) return;
    const controle = new AbortController();
    void requisitar<Previa>(url + "/previa", {
      method: "POST", body: JSON.stringify({ templateId }), signal: controle.signal,
    }).then((resultado) => {
      if (controle.signal.aborted || lock.current) return;
      setAnexosModelo(resultado.anexos);
      if (!manual) setPrevia(resultado);
    }, (erro: unknown) => {
      if (!controle.signal.aborted && !lock.current) setErro(falha(erro));
    });
    return () => controle.abort();
  }, [templateId, manual, url]);

  return (
    <form className="space-y-4" onSubmit={handleSubmit((campos) => executar("envio", campos))}>
      <label className="block space-y-1 text-sm">
        <span>Template</span>
        <select className={seletor} {...template} onChange={(evento) => {
          const modelo = dados.modelos.find(({ id }) => id === evento.target.value);
          void template.onChange(evento);
          setValue("assunto", modelo?.titulo ?? "");
          setValue("corpo", modelo?.template ?? "");
          setValue("assinatura", modelo?.assinaturaModo === "OUTRA" ? "TEMPLATE" :
            modelo?.assinaturaModo === "NENHUMA" ? "NENHUMA" : "PADRAO");
          setIgnorados(new Set());
          setPrevia(undefined);
          setAnexosModelo(undefined);
          setErro("");
          if (!modelo) setValue("manual", true);
        }}>
          <option value="">Nenhum</option>
          {dados.modelos.map((modelo) => <option key={modelo.id} value={modelo.id}>{modelo.nome}</option>)}
        </select>
      </label>
      {dados.teste ? (
        <label className="block space-y-1 text-sm">
          <span>Enviar para (e-mail de teste)</span>
          <Input type="email" required maxLength={255} {...register("destino")} />
          <span className="block text-muted-foreground">Ambiente de teste. O envio usa o endereço autorizado digitado aqui.</span>
        </label>
      ) : (
        <label className="block space-y-1 text-sm">
          <span>Contato</span>
          <select className={seletor} required {...register("destino")}>
            <option value="">Escolha um contato</option>
            {dados.contatos.map(({ email, nome }) => <option key={email} value={email}>{nome} · {email}</option>)}
          </select>
        </label>
      )}
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" disabled={!templateId} {...register("manual")} /> Editar manualmente
      </label>
      {manual && (
        <div className="space-y-3">
          <label className="block space-y-1 text-sm"><span>Assunto</span><Input required maxLength={250} {...register("assunto")} /></label>
          <label className="block space-y-1 text-sm">
            <span>Mensagem (HTML)</span>
            <Textarea rows={8} required {...corpo} ref={(elemento) => { corpo.ref(elemento); editor.current = elemento; }} />
          </label>
          <div className="flex flex-wrap gap-2">
            {variaveis.map((nome) => <Button key={nome} type="button" variant="outline" size="sm" onClick={() => {
              const atual = getValues("corpo");
              const inicio = editor.current?.selectionStart ?? atual.length;
              const fim = editor.current?.selectionEnd ?? inicio;
              const valor = "{{" + nome + "}}";
              setValue("corpo", atual.slice(0, inicio) + valor + atual.slice(fim));
              requestAnimationFrame(() => {
                editor.current?.focus();
                editor.current?.setSelectionRange(inicio + valor.length, inicio + valor.length);
              });
            }}>{nome}</Button>)}
          </div>
          <label className="block space-y-1 text-sm">
            <span>Assinatura</span>
            <select className={seletor} {...register("assinatura")}>
              <option value="PADRAO">Padrão do escritório</option>
              {dados.modelos.find(({ id }) => id === templateId)?.assinaturaModo === "OUTRA" &&
                <option value="TEMPLATE">Do template</option>}
              <option value="ARQUIVO">Outro arquivo (só neste envio)</option>
              <option value="NENHUMA">Sem assinatura</option>
            </select>
          </label>
          {assinatura === "ARQUIVO" && <label className="block space-y-1 text-sm">
            <span>Arquivo da assinatura</span>
            <Input type="file" accept=".png,.jpg,.jpeg,.gif,.html,.htm,.zip"
              onChange={(evento) => setArquivoAssinatura(evento.target.files?.[0])} />
            {arquivoAssinatura && <span className="block text-muted-foreground">A assinatura do arquivo escolhido entra no fim do e-mail ao enviar.</span>}
          </label>}
          <label className="block space-y-1 text-sm">
            <span>Acrescentar anexos</span>
            <Input type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.txt,.zip"
              onChange={(evento) => setArquivos(Array.from(evento.target.files ?? []))} />
          </label>
          {arquivos.map((arquivo, indice) => <p key={indice} className="rounded-md border border-dashed p-2 text-sm">{arquivo.name} · {tamanhoEmail(arquivo.size)} (novo)</p>)}
        </div>
      )}
      <section className="space-y-2">
        <Button type="button" variant="outline" disabled={ocupado} onClick={() => void executar("previa", getValues())}>Atualizar prévia</Button>
        {previa && <>
          <p className="text-sm font-semibold">{previa.assunto}</p>
          <CorpoEmail titulo="Prévia do e-mail" html={previa.html} />
        </>}
        {anexosModelo?.map((anexo) => <label key={anexo.id} className="flex items-center gap-2 text-sm">
            {manual && <input type="checkbox" checked={!ignorados.has(anexo.id)} onChange={(evento) => {
              const proximos = new Set(ignorados);
              if (evento.target.checked) proximos.delete(anexo.id);
              else proximos.add(anexo.id);
              setIgnorados(proximos);
            }} />}
            {anexo.nomeOriginal} · {tamanhoEmail(anexo.tamanho)}
        </label>)}
      </section>
      {dados.categoria === "LEMBRETE" && (
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" {...register("agendar")} /> Agendar envio</label>
      )}
      {agendar && <label className="block space-y-1 text-sm"><span>Enviar em (horário de Brasília)</span><Input type="datetime-local" required {...register("horario")} /></label>}
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <Button type="submit" disabled={ocupado}>{agendar ? "Agendar e-mail" : "Enviar e-mail"}</Button>
    </form>
  );
}

export function EmailsAgendamento({ escritorioId, agendamentoId }: { escritorioId: string; agendamentoId: string }) {
  const url = "/api/email/" + escritorioId + "/agendamentos/" + agendamentoId;
  const [dados, setDados] = useState<Dados>();
  const [erro, setErro] = useState<unknown>();
  const [versao, setVersao] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState("");
  const [historicoId, setHistoricoId] = useState<string>();
  const pendente = dados?.historico.some(({ status }) => status === "pendente" || status === "enviando");
  useEffect(() => {
    const controlador = new AbortController();
    async function carregar() {
      try {
        const dados = await requisitar<Dados>(url, { signal: controlador.signal });
        if (!controlador.signal.aborted) { setDados(dados); setErro(undefined); }
      } catch (erro) {
        if (!controlador.signal.aborted) setErro(erro);
      }
    }
    void carregar();
    const timer = pendente ? setInterval(() => { if (!document.hidden) void carregar(); }, 5000) : undefined;
    return () => { controlador.abort(); clearInterval(timer); };
  }, [url, versao, pendente]);
  if (erro instanceof ErroApi && [401, 403].includes(erro.status)) return <NoPermissionState />;
  if (erro) return <ErrorState title={falha(erro)} onRetry={() => setVersao((v) => v + 1)} />;
  if (!dados) return <LoadingState label="Carregando e-mails do agendamento" />;
  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">E-mails</h3>
        {dados.podeEditar && dados.aceitou && dados.categoria && (
          <Sheet open={aberto} onOpenChange={setAberto}>
            <SheetTrigger asChild><Button type="button" variant="outline"><Mail className="h-4 w-4" /> Enviar e-mail</Button></SheetTrigger>
            <SheetContent className="w-full overflow-y-auto sm:w-[75vw] sm:max-w-4xl">
              <SheetHeader><SheetTitle>Enviar e-mail</SheetTitle><SheetDescription>Escolha o template e revise a mensagem.</SheetDescription></SheetHeader>
              {aberto && <EnvioEmail url={url} dados={dados} concluir={(texto) => {
                setAviso(texto); setAberto(false); setVersao((v) => v + 1);
              }} />}
            </SheetContent>
          </Sheet>
        )}
      </header>
      {aviso && <p role="status" className="text-sm">{aviso}</p>}
      {dados.podeEditar && (!dados.aceitou || !dados.categoria) && <p className="text-sm text-muted-foreground">
        {dados.aceitou ? "O estado atual do agendamento não permite o envio de e-mail." : "O cliente não autorizou o recebimento de mensagens."}
      </p>}
      {!dados.historico.length && <EmptyState title="Nenhum e-mail registrado" />}
      <ul className="space-y-2">
        {dados.historico.map((item) => <li key={item.id} className="space-y-1 rounded-md border bg-card p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="font-semibold">{item.assunto}</p><p className="text-muted-foreground">{item.destino}</p></div>
            <StatusBadge label={estados[item.status ?? ""] ?? "Registrado"} status={item.status === "enviado" ? "success" : item.status === "falhou" || item.status === "rejeitado" ? "destructive" : "default"} />
          </div>
          {item.erro && <p className="text-destructive">{item.erro}</p>}
          <Button type="button" variant="ghost" size="sm" aria-expanded={historicoId === item.id}
            onClick={() => setHistoricoId(historicoId === item.id ? undefined : item.id)}>
            {historicoId === item.id ? "Ocultar conteúdo" : "Ver conteúdo"}
          </Button>
          {historicoId === item.id && <DadosHistoricoEmail url={url + "/historico/" + item.id} />}
          {item.anexos.map((anexo) => <a key={anexo.id} className="block underline" href={url + "/anexos/" + item.id + "/" + anexo.id}>
            {anexo.nome} · {tamanhoEmail(anexo.tamanho)}
          </a>)}
        </li>)}
      </ul>
    </section>
  );
}
