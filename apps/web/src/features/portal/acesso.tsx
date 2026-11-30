"use client";

import { formatarDocumentoPessoa } from "@curciol/shared/pessoas";
import {
  portalLoginSchema,
  portalRecuperarSchema,
  portalSenhaSchema,
} from "@curciol/shared/portal";
import { Button, Input, Label } from "@curciol/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type ComponentProps } from "react";
import { useForm } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";

type Campos = {
  escritorio: string;
  documento: string;
  senha: string;
  confirmacao: string;
};
type Modo =
  "login" | "recuperar" | "primeiro-acesso" | "redefinir-senha" | "representar";
const rotulos: Record<Modo, string> = {
  login: "Entrar",
  recuperar: "Enviar link de recuperação",
  "primeiro-acesso": "Definir senha",
  "redefinir-senha": "Redefinir senha",
  representar: "Acessar portal",
};

function Campo({
  rotulo,
  erro,
  ...props
}: ComponentProps<typeof Input> & {
  rotulo: string;
  erro?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input
        {...props}
        id={id}
        aria-invalid={Boolean(erro)}
        aria-describedby={erro ? id + "-erro" : undefined}
        className="min-h-11"
      />
      {erro && (
        <p id={id + "-erro"} className="text-sm text-destructive-foreground">
          {erro}
        </p>
      )}
    </div>
  );
}

function hrefEscritorio(pagina: string, codigo?: string) {
  return (
    "/portal/" +
    pagina +
    (codigo ? "?escritorio=" + encodeURIComponent(codigo) : "")
  );
}

export function AcessoPortal({
  modo,
  escritorio = "",
  token,
}: {
  modo: Modo;
  escritorio?: string;
  token?: string;
}) {
  const router = useRouter();
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
    watch,
  } = useForm<Campos>({
    defaultValues: { escritorio, documento: "", senha: "", confirmacao: "" },
  });
  const identifica = modo === "login" || modo === "recuperar";
  const novaSenha = modo === "primeiro-acesso" || modo === "redefinir-senha";
  const codigo = watch("escritorio");

  async function enviar(dados: Campos) {
    setErro("");
    setMensagem("");
    let acao: string = modo;
    let entrada: unknown = { token };
    if (modo === "login" || modo === "recuperar") {
      const identificacao = {
        escritorio: dados.escritorio,
        documento: dados.documento,
      };
      const validacao =
        modo === "login"
          ? portalLoginSchema.safeParse({
              ...identificacao,
              senha: dados.senha,
            })
          : portalRecuperarSchema.safeParse(identificacao);
      if (!validacao.success) {
        for (const item of validacao.error.issues)
          setError(item.path[0] as keyof Campos, { message: item.message });
        return;
      }
      entrada = validacao.data;
    }
    if (novaSenha) {
      if (dados.senha !== dados.confirmacao) {
        setError(
          "confirmacao",
          { message: "As senhas devem ser iguais." },
          { shouldFocus: true },
        );
        return;
      }
      const validacao = portalSenhaSchema.safeParse({
        token,
        senha: dados.senha,
      });
      if (!validacao.success) {
        if (validacao.error.issues.some((item) => item.path[0] === "token"))
          setErro("Este link está inválido. Solicite um novo link no portal.");
        else
          setError(
            "senha",
            { message: validacao.error.issues[0].message },
            { shouldFocus: true },
          );
        return;
      }
      entrada = validacao.data;
      acao = "definir-senha";
    }
    try {
      const resposta = await requisitar<{ mensagem: string } | undefined>(
        "/api/portal/acesso/" + acao,
        {
          method: "POST",
          body: JSON.stringify(entrada),
        },
      );
      if (modo === "recuperar") {
        setMensagem(resposta?.mensagem ?? "Solicitação recebida.");
      } else if (novaSenha) {
        router.replace(hrefEscritorio("login", escritorio));
      } else {
        router.replace("/portal/inicio");
        router.refresh();
      }
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível concluir a ação.",
      );
    }
  }

  return (
    <>
      <form
        className="grid gap-4"
        onSubmit={handleSubmit(enviar)}
        aria-busy={isSubmitting}
      >
        {identifica && (
          <>
            <Campo
              rotulo="Código do escritório"
              autoComplete="organization"
              autoCapitalize="none"
              required
              maxLength={80}
              erro={errors.escritorio?.message}
              {...register("escritorio")}
            />
            <Campo
              rotulo="CPF ou CNPJ"
              autoComplete="username"
              inputMode="numeric"
              required
              maxLength={18}
              erro={errors.documento?.message}
              {...register("documento", {
                onBlur: (evento) => {
                  evento.target.value = formatarDocumentoPessoa(
                    evento.target.value,
                  );
                },
              })}
            />
          </>
        )}
        {(modo === "login" || novaSenha) && (
          <Campo
            rotulo={novaSenha ? "Nova senha" : "Senha"}
            type="password"
            autoComplete={novaSenha ? "new-password" : "current-password"}
            required
            maxLength={1024}
            erro={errors.senha?.message}
            {...register("senha")}
          />
        )}
        {novaSenha && (
          <Campo
            rotulo="Confirmar senha"
            type="password"
            autoComplete="new-password"
            required
            maxLength={1024}
            erro={errors.confirmacao?.message}
            {...register("confirmacao")}
          />
        )}
        {erro && (
          <p role="alert" className="text-sm text-destructive-foreground">
            {erro}
          </p>
        )}
        {mensagem && (
          <p role="status" className="text-sm">
            {mensagem}
          </p>
        )}
        <Button type="submit" disabled={isSubmitting} className="min-h-11">
          {isSubmitting ? "Aguarde…" : rotulos[modo]}
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {modo !== "login" && (
          <Link
            className="flex min-h-11 items-center underline underline-offset-4"
            href={hrefEscritorio("login", codigo)}
          >
            Voltar ao login
          </Link>
        )}
        {modo === "login" && (
          <Link
            className="flex min-h-11 items-center underline underline-offset-4"
            href={hrefEscritorio("esqueci-a-senha", codigo)}
          >
            Esqueci a senha
          </Link>
        )}
      </div>
    </>
  );
}
