"use client";

import {
  schemaConfirmarTotp,
  schemaLogin,
  schemaRedefinirSenha,
  schemaSolicitarRedefinicao,
} from "@curciol/shared/acesso";
import { Button, Input, Label } from "@curciol/ui";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { enviarAcesso, type Unidade } from "./dados";

function Campo({
  id,
  rotulo,
  ...props
}: React.ComponentProps<typeof Input> & { id: string; rotulo: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input id={id} {...props} />
    </div>
  );
}

export function ErroFormulario({ mensagem }: { mensagem: string }) {
  return mensagem ? (
    <p className="text-sm text-destructive-foreground" role="alert">
      {mensagem}
    </p>
  ) : null;
}

function mensagem(erro: unknown) {
  return erro instanceof Error
    ? erro.message
    : "Não foi possível concluir a ação. Tente novamente.";
}

export function ConfigurarTotp({
  onConcluido,
  uriInicial = "",
}: {
  onConcluido: () => void;
  uriInicial?: string;
}) {
  const [uri, setUri] = useState(uriInicial);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{ codigo: string }>();
  async function iniciar() {
    setCarregando(true);
    setErro("");
    try {
      setUri((await enviarAcesso<{ uri: string }>("/totp/iniciar")).uri);
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setCarregando(false);
    }
  }
  async function confirmar(entrada: { codigo: string }) {
    setErro("");
    if (!schemaConfirmarTotp.safeParse(entrada).success) {
      setErro("Informe os seis dígitos do aplicativo.");
      return;
    }
    try {
      await enviarAcesso("/totp/confirmar", entrada);
      onConcluido();
    } catch (e) {
      setErro(mensagem(e));
    }
  }
  if (!uri)
    return (
      <div className="grid gap-3">
        <ErroFormulario mensagem={erro} />
        <Button type="button" onClick={iniciar} disabled={carregando}>
          {carregando
            ? "Preparando…"
            : "Configurar autenticação em dois fatores"}
        </Button>
      </div>
    );
  const chave = new URL(uri).searchParams.get("secret");
  return (
    <form className="grid gap-4" onSubmit={handleSubmit(confirmar)}>
      <div className="grid gap-2">
        <Label htmlFor="chave-totp">Chave do aplicativo autenticador</Label>
        <Input
          id="chave-totp"
          readOnly
          value={chave ?? ""}
          className="font-mono"
        />
        <p className="text-sm text-muted-foreground">
          Adicione a chave ao seu aplicativo autenticador e informe o código
          gerado.
        </p>
        <a
          href={uri}
          className="w-fit text-sm font-medium underline underline-offset-4"
        >
          Abrir no aplicativo autenticador
        </a>
      </div>
      <Campo
        id="confirmar-codigo"
        rotulo="Código de autenticação"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        maxLength={6}
        {...register("codigo")}
      />
      <ErroFormulario mensagem={erro} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Confirmando…" : "Confirmar ativação"}
      </Button>
    </form>
  );
}

type RespostaLogin = {
  exige2fa?: boolean;
  configurar2fa?: boolean;
  escritorios: Unidade[];
};
export function LoginForm({ proximo }: { proximo: string }) {
  const [passo, setPasso] = useState<
    "senha" | "codigo" | "configurar" | "escritorio"
  >("senha");
  const [telaAnterior, setTelaAnterior] = useState("");
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [escolhendo, setEscolhendo] = useState(false);
  const [erro, setErro] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<z.input<typeof schemaLogin>>();
  async function entrar(dados: z.input<typeof schemaLogin>) {
    setErro("");
    const validado = schemaLogin.safeParse({
      ...dados,
      totp: dados.totp || undefined,
    });
    if (!validado.success) {
      setErro("Confira os dados informados.");
      return;
    }
    try {
      const resultado = await enviarAcesso<RespostaLogin>(
        "/login",
        validado.data,
      );
      if (resultado.configurar2fa) {
        reset();
        setPasso("configurar");
      } else if (resultado.exige2fa) setPasso("codigo");
      else if (resultado.escritorios.length === 1)
        window.location.replace(proximo);
      else {
        reset();
        setUnidades(resultado.escritorios);
        setPasso("escritorio");
      }
    } catch (e) {
      setErro(mensagem(e));
    }
  }
  async function escolher(id: number) {
    setErro("");
    setEscolhendo(true);
    try {
      await enviarAcesso("/escritorio", { id });
      window.location.replace(proximo);
    } catch (e) {
      setErro(mensagem(e));
      setEscolhendo(false);
    }
  }
  if (passo === "configurar")
    return (
      <ConfigurarTotp
        onConcluido={() => {
          setTelaAnterior(
            "Autenticação em dois fatores ativada. Aguarde um novo código do aplicativo para entrar.",
          );
          setPasso("senha");
        }}
      />
    );
  if (passo === "escritorio")
    return (
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Escolha o escritório</h2>
        {unidades.map((unidade) => (
          <Button
            key={unidade.id}
            disabled={escolhendo}
            variant="outline"
            onClick={() => escolher(unidade.id)}
          >
            {unidade.nome}
          </Button>
        ))}
        <ErroFormulario mensagem={erro} />
      </section>
    );
  return (
    <form onSubmit={handleSubmit(entrar)} className="grid gap-4">
      {telaAnterior && (
        <p role="status" className="text-sm">
          {telaAnterior}
        </p>
      )}
      <div hidden={passo === "codigo"} className="grid gap-4">
        <Campo
          id="usuario"
          rotulo="Usuário"
          autoComplete="username"
          autoFocus
          required
          {...register("login")}
        />
        <Campo
          id="senha"
          rotulo="Senha"
          type="password"
          autoComplete="current-password"
          required
          {...register("senha")}
        />
      </div>
      {passo === "codigo" && (
        <Campo
          id="codigo-login"
          rotulo="Código de autenticação"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          maxLength={6}
          {...register("totp")}
        />
      )}
      <ErroFormulario mensagem={erro} />
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Entrando…" : "Entrar"}
      </Button>
      {passo === "codigo" ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            reset();
            setErro("");
            setPasso("senha");
          }}
        >
          Voltar
        </Button>
      ) : (
        <Link
          className="text-sm font-medium underline underline-offset-4"
          href="/esqueci-a-senha"
        >
          Esqueci a senha
        </Link>
      )}
    </form>
  );
}

export function RecuperarSenha({ token }: { token?: string }) {
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{ identificador: string; senha: string; confirmacao: string }>();
  async function enviar(entrada: {
    identificador: string;
    senha: string;
    confirmacao: string;
  }) {
    setErro("");
    setAviso("");
    const validado = token
      ? schemaRedefinirSenha.safeParse({ token, senha: entrada.senha })
      : schemaSolicitarRedefinicao.safeParse({
          identificador: entrada.identificador,
        });
    if (!validado.success || (token && entrada.senha !== entrada.confirmacao)) {
      setErro("Confira os dados e a confirmação de senha.");
      return;
    }
    try {
      const resposta = await enviarAcesso<{ mensagem: string } | undefined>(
        token ? "/redefinir-senha" : "/solicitar-redefinicao",
        validado.data,
      );
      setAviso(
        resposta?.mensagem ??
          "Senha alterada. Entre novamente com a nova senha.",
      );
    } catch (e) {
      setErro(mensagem(e));
    }
  }
  return (
    <div className="grid gap-4">
      {aviso ? (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      ) : (
        <form onSubmit={handleSubmit(enviar)} className="grid gap-4">
          {token ? (
            <>
              <Campo
                id="nova-senha"
                rotulo="Nova senha"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                {...register("senha")}
              />
              <Campo
                id="confirmacao"
                rotulo="Confirmar nova senha"
                type="password"
                autoComplete="new-password"
                required
                {...register("confirmacao")}
              />
            </>
          ) : (
            <Campo
              id="identificador"
              rotulo="Usuário ou e-mail"
              autoComplete="username"
              required
              {...register("identificador")}
            />
          )}
          <ErroFormulario mensagem={erro} />
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "Enviando…"
              : token
                ? "Salvar senha"
                : "Enviar link"}
          </Button>
        </form>
      )}
      <Link
        className="text-sm font-medium underline underline-offset-4"
        href="/login"
      >
        Voltar ao login
      </Link>
    </div>
  );
}
