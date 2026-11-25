"use client";

import { Button, FormSection, Input, Label, StatusBadge } from "@curciol/ui";
import { useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { apiApchat, enviarApchat, erroApchat } from "./dados";

const campos = [
  ["urlApi", "URL da API", "url"],
  ["token", "Token do APChat", "password"],
  ["chaveWebhook", "Chave do webhook", "password"],
  ["ipsWebhook", "IPs autorizados", "text"],
  ["urlBanco", "Conexão do banco do APChat", "password"],
] as const;
type Campos = Record<(typeof campos)[number][0], string>;

export function ConfiguracaoApchat({
  escritorioId,
  inicial,
}: {
  escritorioId: string;
  inicial: boolean;
}) {
  const prefixo = useId();
  const { register, reset, handleSubmit } = useForm<Campos>();
  const [configurado, setConfigurado] = useState(inicial);
  const [aberto, setAberto] = useState(false);
  const [acao, setAcao] = useState<"salvar" | "testar">();
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const emCurso = useRef(false);
  const url = apiApchat(escritorioId, "configuracao");
  async function executar(tipo: "salvar" | "testar", dados?: Campos) {
    if (emCurso.current) return;
    emCurso.current = true;
    setAcao(tipo);
    setErro("");
    setMensagem("");
    try {
      if (tipo === "testar") {
        const { conectado } = await enviarApchat<{ conectado: boolean }>(
          url + "/testar",
          "POST",
        );
        if (conectado) setMensagem("Conexão com APChat verificada.");
        else
          setErro("O APChat não aceitou a conexão. Confira a URL e o token.");
      } else if (dados) {
        const entrada = Object.fromEntries(
          Object.entries(dados).flatMap(([chave, valor]) => {
            const texto = valor.trim();
            return texto
              ? [
                  [
                    chave,
                    chave === "ipsWebhook"
                      ? texto.split(/[\s,;]+/u).filter(Boolean)
                      : texto,
                  ],
                ]
              : [];
          }),
        );
        const resultado = await enviarApchat<{ configurado: boolean }>(
          url,
          "PUT",
          entrada,
        );
        setConfigurado(resultado.configurado);
        reset();
        setAberto(false);
        setMensagem("Configuração do APChat salva.");
      }
    } catch (falha) {
      setErro(erroApchat(falha));
    } finally {
      setAcao(undefined);
      emCurso.current = false;
    }
  }
  return (
    <FormSection title="APChat">
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <StatusBadge
          label={configurado ? "Configurado" : "Não configurado"}
          status={configurado ? "success" : "default"}
        />
        <Button
          type="button"
          variant="outline"
          disabled={Boolean(acao)}
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
        >
          Configurar APChat
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!configurado || Boolean(acao)}
          onClick={() => void executar("testar")}
        >
          {acao === "testar" ? "Testando…" : "Testar conexão"}
        </Button>
      </div>
      {aberto && (
        <form
          aria-label="Configuração do APChat"
          className="grid gap-3 sm:col-span-2 sm:grid-cols-2"
          onSubmit={handleSubmit((dados) => executar("salvar", dados))}
        >
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Campos vazios preservam a configuração atual.
          </p>
          {campos.map(([nome, rotulo, tipo]) => (
            <div key={nome} className="space-y-1">
              <Label htmlFor={prefixo + nome}>{rotulo}</Label>
              <Input
                id={prefixo + nome}
                type={tipo}
                autoComplete={tipo === "password" ? "new-password" : "off"}
                disabled={Boolean(acao)}
                {...register(nome)}
              />
            </div>
          ))}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={Boolean(acao)}>
              {acao === "salvar" ? "Salvando…" : "Salvar configuração"}
            </Button>
          </div>
        </form>
      )}
      {mensagem && (
        <p role="status" className="text-sm sm:col-span-2">
          {mensagem}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {erro}
        </p>
      )}
    </FormSection>
  );
}
