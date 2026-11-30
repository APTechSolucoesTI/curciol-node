"use client";

import type { EnvelopeApmail } from "@curciol/core/apmail/consultas";
import {
  Button, EmptyState, ErrorState, LoadingState, NoPermissionState,
  Popover, PopoverContent, PopoverTrigger, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@curciol/ui";
import { Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { CorpoEmail } from "./corpo-email";

export function apiApmail(escritorio: string | number, caminho: string) {
  return "/api/apmail/" + encodeURIComponent(escritorio) + "/" + caminho;
}

const motivos: Record<EnvelopeApmail["situacao"], string> = {
  ok: "",
  sem_integracao: "A integração com o APMail não está configurada neste escritório.",
  desligado: "As notificações do APMail estão desligadas para você.",
  sem_email: "Seu usuário não está vinculado a um e-mail no APMail.",
  nao_liberado: "O APMail não liberou este e-mail ou esta caixa para a integração.",
  indisponivel: "O APMail está indisponível no momento.",
};
const linkValido = /^web\+apmail:\/\/(?:abrir\?caminho=%2F(?:[\w.!~*'()-]|%[a-f0-9]{2})*|mensagem\/[a-f0-9-]{36})$/iu;
const raiz = "web+apmail://abrir?caminho=%2F";

export function useDadosEmail<T>(url: string | null) {
  const [dado, setDado] = useState<{ url: string; valor: T }>();
  const [falha, setFalha] = useState<{ url: string; erro: unknown }>();
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controle = new AbortController();
    void requisitar<T>(url, { signal: controle.signal }).then((valor) => {
      if (!controle.signal.aborted) { setDado({ url, valor }); setFalha(undefined); }
    }, (erro: unknown) => {
      if (!controle.signal.aborted) setFalha({ url, erro });
    });
    return () => controle.abort();
  }, [url, versao]);
  return {
    dados: dado?.url === url ? dado.valor : undefined,
    erro: falha?.url === url ? falha.erro : undefined,
    atualizar: () => setVersao((v) => v + 1),
  };
}

export function EstadoDadosEmail({ erro, atualizar }: { erro: unknown; atualizar: () => void }) {
  if (erro instanceof ErroApi && [401, 403].includes(erro.status)) return <NoPermissionState />;
  if (erro) return <ErrorState title={erro instanceof Error ? erro.message : "Falha ao carregar dados de e-mail"} onRetry={atualizar} />;
  return <LoadingState label="Carregando dados de e-mail" />;
}

function useAbrirApmail() {
  const [erro, setErro] = useState("");
  const [link, setLink] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const lock = useRef(false);
  async function abrir(url: string) {
    if (lock.current) return;
    lock.current = true;
    setOcupado(true);
    setLink("");
    setErro("");
    try {
      const resultado = await requisitar<{ situacao: EnvelopeApmail["situacao"]; url?: string }>(url, { method: "POST" });
      if (!resultado.url || !linkValido.test(resultado.url)) {
        setErro(motivos[resultado.situacao] || "O APMail não informou um endereço para abrir.");
      } else if (navigator.userActivation?.isActive === false) {
        setLink(resultado.url);
      } else {
        window.location.href = resultado.url;
      }
    } catch (erro) {
      setErro(erro instanceof Error ? erro.message : motivos.indisponivel);
    } finally {
      lock.current = false;
      setOcupado(false);
    }
  }
  return { abrir, ocupado, erro, link };
}

export function EnvelopeApmailTopo({ topo, atualizar }: { topo: EnvelopeApmail & { escritorioId: number }; atualizar: () => void }) {
  const acesso = useAbrirApmail();
  const callbacks = useRef(atualizar);
  useEffect(() => { callbacks.current = atualizar; }, [atualizar]);
  const { escritorioId, situacao } = topo;
  const semIntegracao = situacao === "sem_integracao";
  useEffect(() => {
    if (semIntegracao) return;
    const url = apiApmail(escritorioId, "envelope");
    let timer: ReturnType<typeof setTimeout>;
    let atual: AbortController | undefined;
    async function consultar(fresco = false) {
      clearTimeout(timer);
      atual?.abort();
      if (document.hidden) return;
      const controle = new AbortController();
      atual = controle;
      try {
        await requisitar(url, { method: "POST", body: JSON.stringify({ fresco }), signal: controle.signal });
        callbacks.current();
      } catch {
        // A leitura agregada seguinte reflete o estado persistido pelo worker.
      } finally {
        if (!controle.signal.aborted) timer = setTimeout(() => void consultar(), 10000);
      }
    }
    const visibilidade = () => void consultar(true);
    void consultar();
    document.addEventListener("visibilitychange", visibilidade);
    return () => {
      clearTimeout(timer);
      atual?.abort();
      document.removeEventListener("visibilitychange", visibilidade);
    };
  }, [escritorioId, semIntegracao]);
  if (topo.situacao === "desligado") return null;
  const ativo = topo.situacao === "ok";
  const rotulo = topo.situacao === "indisponivel" ? "Fora de serviço" : "Indisponível";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={ativo ? "APMail, " + (topo.pendentes ?? 0) + " pendentes" : "APMail, " + rotulo.toLowerCase()} className="relative">
          <Mail aria-hidden="true" className="h-5 w-5" />
          {ativo && Boolean(topo.pendentes) && <span className="absolute right-0 top-0 rounded bg-primary px-1 text-[10px] text-primary-foreground">{topo.pendentes}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[90vw] space-y-2">
        <h3 className="font-semibold">APMail · {ativo ? (topo.pendentes ?? 0) + " pendentes" : rotulo}</h3>
        {!ativo ? <p className="text-sm text-muted-foreground">{motivos[topo.situacao]}</p> : <>
          <a className="text-sm underline" href={raiz}>Abrir APMail</a>
          <p className="text-xs text-muted-foreground">Pendentes são conversas em atendimento ou a responder. Não lidos contam os e-mails individualmente.</p>
          {!topo.caixas?.length && <EmptyState title="Nenhuma caixa liberada" />}
          <ul className="max-h-72 divide-y overflow-y-auto">
            {topo.caixas?.map((caixa) => <li key={caixa.id}>
              <button type="button" disabled={acesso.ocupado} className="block min-h-11 w-full rounded-sm p-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => { void acesso.abrir(apiApmail(escritorioId, "caixas/" + caixa.id)).finally(atualizar); }}>
                <strong>{caixa.nome}</strong><span className="block break-words">{caixa.email}</span>
                <span className="block text-xs">{caixa.pendentes} pendentes · {caixa.naoLidos} e-mails não lidos</span>
              </button>
            </li>)}
          </ul>
        </>}
        {acesso.erro && <p role="alert" className="text-sm text-destructive">{acesso.erro}</p>}
        {acesso.link && <a className="text-sm underline" href={acesso.link}>Tentar abrir no APMail</a>}
      </PopoverContent>
    </Popover>
  );
}

type Conversa = { id: string; assunto: string | null; caixaNome: string | null; responsavelNome: string | null; qtdMensagens: number; inicioEm: string | null; fimEm: string | null };
type Endereco = { nome?: string; email: string };
type Email = {
  id: string; assunto: string | null; deNome: string | null; deEmail: string | null;
  para: Endereco[]; cc: Endereco[]; mensagemEm: string | null; enviadoPorNome: string | null;
  corpoHtml: string; corpoTexto: string | null; qtdAnexos: number; qtdImagensCorpo: number; temConvite: boolean;
};
type Detalhe = { conversa: Conversa; profissionais: string[]; mensagens: Email[] };
const formato = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const data = (valor: string | null) => valor ? formato.format(new Date(valor)) : "—";
const enderecos = (dados: Endereco[]) => dados.map(({ nome, email }) => nome ? nome + " <" + email + ">" : email).join(", ");

export function ConversaApmail({ url }: { url: string }) {
  const consulta = useDadosEmail<Detalhe>(url);
  const acesso = useAbrirApmail();
  if (!consulta.dados || consulta.erro) return <EstadoDadosEmail {...consulta} />;
  const { conversa, profissionais, mensagens } = consulta.dados;
  return <div className="space-y-3">
    <h3 className="text-lg font-semibold">{conversa.assunto || "(sem assunto)"}</h3>
    <p className="text-sm">{conversa.caixaNome ?? "Caixa"} · {conversa.qtdMensagens} e-mail(s)</p>
    <p className="text-sm text-muted-foreground">Início {data(conversa.inicioEm)} · Fim {data(conversa.fimEm)}</p>
    {profissionais.length > 0 && <p className="text-sm">Profissionais · {profissionais.join(", ")}</p>}
    <Button type="button" variant="outline" disabled={acesso.ocupado} onClick={() => void acesso.abrir(url + "/abrir")}>Abrir no APMail</Button>
    {acesso.erro && <p role="alert" className="text-sm text-destructive">{acesso.erro}</p>}
    {acesso.link && <a className="block text-sm underline" href={acesso.link}>Tentar abrir no APMail</a>}
    <ol className="space-y-3">
      {mensagens.map((email) => <li key={email.id} className="space-y-1 rounded-md border bg-card p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{email.deNome || email.deEmail || "Remetente"}</strong><span>{data(email.mensagemEm)}</span></div>
        {email.deNome && email.deEmail && <p>{email.deEmail}</p>}
        {email.para.length > 0 && <p>Para · {enderecos(email.para)}</p>}
        {email.cc.length > 0 && <p>Cc · {enderecos(email.cc)}</p>}
        {email.enviadoPorNome && <p>Enviado por {email.enviadoPorNome}</p>}
        {email.assunto && email.assunto !== conversa.assunto && <p>Assunto · {email.assunto}</p>}
        {email.corpoHtml ? <CorpoEmail titulo={"Corpo do e-mail de " + data(email.mensagemEm)} html={email.corpoHtml} /> :
          <p className="whitespace-pre-wrap break-words">{email.corpoTexto || "E-mail sem conteúdo"}</p>}
        {email.qtdAnexos > 0 && <p>{email.qtdAnexos} anexo(s). Abra no APMail para ver.</p>}
        {email.temConvite && <p>Convite de agenda. Abra no APMail para ver.</p>}
        {email.qtdImagensCorpo > 0 && <p>Imagem(ns) da assinatura ou do corpo do e-mail.</p>}
      </li>)}
    </ol>
  </div>;
}

export function HistoricoApmail({ escritorioId, clienteId }: { escritorioId: string; clienteId: string }) {
  const url = apiApmail(escritorioId, "historico/" + clienteId);
  const consulta = useDadosEmail<Conversa[]>(url);
  const [id, setId] = useState<string | null>(null);
  if (!consulta.dados || consulta.erro) return <EstadoDadosEmail {...consulta} />;
  if (!consulta.dados.length) return <EmptyState title="Nenhuma conversa de e-mail nas suas caixas" />;
  return <section className="space-y-3">
    <h3 className="text-base font-semibold">Histórico APMail</h3>
    <ul className="space-y-2">
      {consulta.dados.map((item) => <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-card p-3 text-sm">
        <div><p className="font-semibold">{item.assunto || "(sem assunto)"}</p>
          <p className="text-muted-foreground">{data(item.inicioEm)} · {item.caixaNome} · {item.qtdMensagens} e-mail(s)</p>
          {item.responsavelNome && <p>{item.responsavelNome}</p>}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setId(item.id)}>Ver conversa</Button>
      </li>)}
    </ul>
    <Sheet open={id !== null} onOpenChange={(aberto) => { if (!aberto) setId(null); }}>
      <SheetContent className="overflow-y-auto sm:max-w-3xl">
        <SheetHeader><SheetTitle>Conversa de e-mail</SheetTitle><SheetDescription>Mensagens do APMail em ordem cronológica.</SheetDescription></SheetHeader>
        {id && <ConversaApmail url={url + "/" + id} />}
      </SheetContent>
    </Sheet>
  </section>;
}
