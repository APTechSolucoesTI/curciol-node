"use client";
import { schemaPerfil, schemaTrocarSenha } from "@curciol/shared/administracao";
import {
  Button,
  FormSection,
  Input,
  Label,
  PageContainer,
  PageHeader,
  StatusBadge,
} from "@curciol/ui";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
import { enviarAcesso } from "./dados";
import { ConfigurarTotp, ErroFormulario } from "./formularios";

export function Perfil({
  perfil,
}: {
  perfil: {
    nome: string;
    email: string | null;
    login: string;
    totpAtivo: boolean;
  };
}) {
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [erroSenha, setErroSenha] = useState("");
  const dados = useForm({
    defaultValues: { nome: perfil.nome, email: perfil.email ?? "" },
  });
  const senhas = useForm<{
    atual: string;
    nova: string;
    confirmacao: string;
  }>();
  const mensagem = (e: unknown) =>
    e instanceof Error ? e.message : "Não foi possível concluir a alteração.";
  async function salvar(input: { nome: string; email: string }) {
    setAviso("");
    setErro("");
    const resultado = schemaPerfil.safeParse(input);
    if (!resultado.success) {
      setErro("Confira seu nome e e-mail.");
      return;
    }
    try {
      await requisitar("/api/acesso/perfil", {
        method: "PATCH",
        body: JSON.stringify(resultado.data),
      });
      setAviso("Perfil atualizado.");
    } catch (e) {
      setErro(mensagem(e));
    }
  }
  async function trocar({
    atual,
    nova,
    confirmacao,
  }: {
    atual: string;
    nova: string;
    confirmacao: string;
  }) {
    setErroSenha("");
    const validado = schemaTrocarSenha.safeParse({ atual, nova });
    if (!validado.success || nova !== confirmacao) {
      setErroSenha("Confira a nova senha e a confirmação.");
      return;
    }
    try {
      await enviarAcesso("/perfil/senha", validado.data);
      window.location.replace("/login");
    } catch (e) {
      setErroSenha(mensagem(e));
    }
  }
  return (
    <PageContainer>
      <PageHeader title="Meu perfil" />
      <form className="grid gap-3" onSubmit={dados.handleSubmit(salvar)}>
        <FormSection title="Dados pessoais">
          <div className="grid gap-2">
            <Label htmlFor="perfil-nome">Nome</Label>
            <Input id="perfil-nome" required {...dados.register("nome")} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="perfil-email">E-mail</Label>
            <Input
              id="perfil-email"
              type="email"
              {...dados.register("email")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="perfil-usuario">Usuário</Label>
            <Input id="perfil-usuario" value={perfil.login} readOnly />
          </div>
        </FormSection>
        <ErroFormulario mensagem={erro} />
        {aviso && (
          <p role="status" className="text-sm">
            {aviso}
          </p>
        )}
        <Button
          type="submit"
          className="justify-self-end"
          disabled={dados.formState.isSubmitting}
        >
          Salvar dados
        </Button>
      </form>
      <form className="grid gap-3" onSubmit={senhas.handleSubmit(trocar)}>
        <FormSection title="Alterar senha">
          <div className="grid gap-2">
            <Label htmlFor="perfil-atual">Senha atual</Label>
            <Input
              id="perfil-atual"
              type="password"
              autoComplete="current-password"
              required
              {...senhas.register("atual")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="perfil-nova">Nova senha</Label>
            <Input
              id="perfil-nova"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              {...senhas.register("nova")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="perfil-confirmar">Confirmar nova senha</Label>
            <Input
              id="perfil-confirmar"
              type="password"
              autoComplete="new-password"
              required
              {...senhas.register("confirmacao")}
            />
          </div>
        </FormSection>
        <ErroFormulario mensagem={erroSenha} />
        <Button
          type="submit"
          className="justify-self-end"
          disabled={senhas.formState.isSubmitting}
        >
          Alterar senha
        </Button>
      </form>
      <FormSection title="Autenticação em dois fatores">
        <div className="sm:col-span-2">
          {perfil.totpAtivo ? (
            <StatusBadge label="Ativada" status="success" />
          ) : (
            <ConfigurarTotp
              onConcluido={() => window.location.replace("/login")}
            />
          )}
        </div>
      </FormSection>
    </PageContainer>
  );
}
