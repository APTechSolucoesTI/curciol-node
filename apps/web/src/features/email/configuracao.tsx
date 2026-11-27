"use client";

import { editarSmtp } from "@curciol/shared/email";
import { Button, FormSection, Input, StatusBadge } from "@curciol/ui";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { requisitar } from "../../lib/api-cliente";
import { apiApmail, EstadoDadosEmail, useDadosEmail } from "./apmail";
import { CorpoEmail } from "./corpo-email";

type DadosSmtp = {
  smtp: Omit<z.input<typeof editarSmtp>, "senha"> | null;
  senhaSalva?: boolean;
  assinatura?: { nome: string; html: string } | null;
};
const smtpInicial = { host: "", porta: 587, usuario: "", nomeRemetente: "", emailRemetente: "" };
type Acao = "configurar" | "testar" | "assinatura" | "remover";

function useAcaoEmail() {
  const lock = useRef(false);
  const [acao, setAcao] = useState<string>();
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  async function executar(nome: string, operacao: () => Promise<string>) {
    if (lock.current) return;
    lock.current = true;
    setAcao(nome);
    setErro("");
    setAviso("");
    try {
      setAviso(await operacao());
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível concluir a ação.");
    } finally {
      lock.current = false;
      setAcao(undefined);
    }
  }
  return { acao, aviso, erro, executar };
}

function Retorno({ aviso, erro }: { aviso: string; erro: string }) {
  return <>
    {aviso && <p role="status" className="text-sm sm:col-span-2">{aviso}</p>}
    {erro && <p role="alert" className="text-sm text-destructive sm:col-span-2">{erro}</p>}
  </>;
}

function FormularioSmtp({ url, dados, atualizar, admin }: { url: string; dados: DadosSmtp; atualizar: () => void; admin: boolean }) {
  const { register, resetField, handleSubmit, formState } = useForm<z.input<typeof editarSmtp>>({
    defaultValues: { ...(dados.smtp ?? smtpInicial), senha: "" },
  });
  const operacao = useAcaoEmail();
  const [destino, setDestino] = useState(dados.smtp?.emailRemetente ?? "");
  const [assinatura, setAssinatura] = useState<File>();
  async function mutar(acao: Acao, entrada?: z.input<typeof editarSmtp>) {
    await operacao.executar(acao, async () => {
      if (acao === "configurar") {
        const dados = editarSmtp.safeParse(entrada);
        if (!dados.success) throw new Error("Confira o host, a porta e os dados da conta SMTP.");
        let body: BodyInit = JSON.stringify(dados.data);
        if (assinatura) {
          const form = new FormData();
          form.append("config", JSON.stringify(dados.data));
          form.append("assinatura", assinatura);
          body = form;
        }
        await requisitar(url, { method: "PUT", body });
        resetField("senha");
        setAssinatura(undefined);
      }
      if (acao === "testar") {
        await requisitar(url + "/teste", { method: "POST", body: JSON.stringify({ destino }) });
        return "E-mail de teste colocado na fila.";
      }
      if (acao === "assinatura" && assinatura) {
        const form = new FormData();
        form.append("arquivo", assinatura);
        await requisitar(url + "/assinatura", { method: "POST", body: form });
        setAssinatura(undefined);
      }
      if (acao === "remover") await requisitar(url + "/assinatura", { method: "DELETE" });
      atualizar();
      return acao === "configurar" ? "Configuração SMTP salva." : "Assinatura atualizada.";
    });
  }
  const ocupado = Boolean(operacao.acao);
  const campos = [
    ["host", "Host", "text"], ["porta", "Porta", "number"], ["usuario", "Usuário do SMTP", "text"],
    ["senha", "Senha do SMTP", "password"], ["emailRemetente", "E-mail de origem", "email"],
    ["nomeRemetente", "Nome de origem", "text"],
  ] as const;
  return <>
    <form onSubmit={handleSubmit((entrada) => mutar("configurar", entrada))} className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
      {campos.map(([campo, texto, tipo]) => <label key={campo} className="space-y-1 text-sm">
        <span>{texto}</span>
        <Input type={tipo} autoComplete={campo === "senha" ? "new-password" : undefined}
          placeholder={campo === "senha" && dados.senhaSalva ? "Deixe em branco para manter" : undefined}
          {...register(campo, { valueAsNumber: campo === "porta" })} />
        {formState.errors[campo] && <span className="text-destructive">{formState.errors[campo]?.message}</span>}
      </label>)}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <StatusBadge label="Autenticação obrigatória" status="default" />
        <Button disabled={ocupado} type="submit">Salvar SMTP</Button>
      </div>
    </form>
    {admin && <>
      {dados.smtp && (
      <form className="flex flex-wrap items-end gap-2 sm:col-span-2" onSubmit={(evento) => {
        evento.preventDefault(); void mutar("testar");
      }}>
        <label className="space-y-1 text-sm"><span>Destino do teste SMTP</span>
          <Input type="email" required value={destino} onChange={(evento) => setDestino(evento.target.value)} />
        </label>
        <Button type="submit" variant="outline" disabled={ocupado}>Testar SMTP</Button>
      </form>
      )}
      <div className="space-y-2 sm:col-span-2">
        <h3 className="text-sm font-semibold">Assinatura padrão dos e-mails</h3>
        {dados.assinatura ? <CorpoEmail titulo={"Assinatura " + dados.assinatura.nome} html={dados.assinatura.html} /> :
          <p className="text-sm text-muted-foreground">O escritório ainda não tem assinatura.</p>}
        <label className="block space-y-1 text-sm"><span>Arquivo da assinatura</span>
          <Input type="file" accept=".png,.jpg,.jpeg,.gif,.html,.htm,.zip" onChange={(evento) => setAssinatura(evento.target.files?.[0])} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={ocupado || !assinatura || !dados.smtp} onClick={() => void mutar("assinatura")}>Salvar assinatura</Button>
          {dados.assinatura && <Button type="button" variant="outline" disabled={ocupado} onClick={() => void mutar("remover")}>Remover assinatura</Button>}
        </div>
      </div>
    </>}
    <Retorno {...operacao} />
  </>;
}

export function ConfiguracaoSmtp({ escritorioId, admin }: { escritorioId: string; admin: boolean }) {
  const url = "/api/email/" + escritorioId + "/smtp";
  const consulta = useDadosEmail<DadosSmtp>(url);
  return <FormSection title="E-mail (SMTP)">
    {consulta.dados && !consulta.erro ? <FormularioSmtp url={url} dados={consulta.dados} atualizar={consulta.atualizar} admin={admin} /> :
      <EstadoDadosEmail {...consulta} />}
  </FormSection>;
}

type DadosApmail = { baseUrl?: string; emailIntegracao?: string; tokenSalvo: boolean };

function FormularioApmail({ url, dados, atualizar }: { url: string; dados: DadosApmail; atualizar: () => void }) {
  const { register, resetField, handleSubmit } = useForm({
    defaultValues: { baseUrl: dados.baseUrl ?? "", emailIntegracao: dados.emailIntegracao ?? "", token: "" },
  });
  const operacao = useAcaoEmail();
  return <>
    <form className="grid gap-3 sm:col-span-2 sm:grid-cols-2" onSubmit={handleSubmit((entrada) =>
      operacao.executar("salvar", async () => {
        await requisitar(url, { method: "PUT", body: JSON.stringify(entrada) });
        resetField("token");
        atualizar();
        return "Configuração do APMail salva.";
      })
    )}>
      <label className="space-y-1 text-sm"><span>Endereço do APMail</span><Input type="url" required {...register("baseUrl")} /></label>
      <label className="space-y-1 text-sm"><span>Token da API APMail</span>
        <Input type="password" autoComplete="new-password" placeholder={dados.tokenSalvo ? "Token salvo. Deixe em branco para manter" : undefined} {...register("token")} />
      </label>
      <label className="space-y-1 text-sm sm:col-span-2"><span>E-mail do usuário de integração</span>
        <Input type="email" {...register("emailIntegracao")} />
        <span className="text-muted-foreground">Conta com acesso às caixas do histórico. Em branco, usa o primeiro Admin com e-mail. O token precisa de messages:read.</span>
      </label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={Boolean(operacao.acao)}>Salvar APMail</Button>
        <Button type="button" variant="outline" disabled={Boolean(operacao.acao) || !dados.tokenSalvo} onClick={() =>
          void operacao.executar("testar", async () => {
            const resposta = await requisitar<{ situacao: string; email?: string; pendentes?: number; naoLidos?: number; caixas?: unknown[] }>(url + "/teste", { method: "POST" });
            if (resposta.situacao !== "ok") throw new Error("O APMail não confirmou a conexão com o seu e-mail.");
            return "APMail funcionando para " + resposta.email + " · " + resposta.pendentes + " pendentes, " +
              resposta.naoLidos + " não lidos em " + (resposta.caixas?.length ?? 0) + " caixa(s).";
          })}>Testar APMail</Button>
      </div>
    </form>
    <Retorno {...operacao} />
  </>;
}

export function ConfiguracaoApmail({ escritorioId }: { escritorioId: string }) {
  const url = apiApmail(escritorioId, "configuracao");
  const consulta = useDadosEmail<DadosApmail>(url);
  return <FormSection title="APMail">
    {consulta.dados && !consulta.erro ? <FormularioApmail url={url} dados={consulta.dados} atualizar={consulta.atualizar} /> :
      <EstadoDadosEmail {...consulta} />}
  </FormSection>;
}
