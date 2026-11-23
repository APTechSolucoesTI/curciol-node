"use client";

import { Button, Input, Label } from "@curciol/ui";
import { periodoPublicacoes } from "@curciol/shared/publicacoes";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ErroApi, requisitar } from "../../lib/api-cliente";

type Periodo = z.infer<typeof periodoPublicacoes>;
type Execucao = { emAndamento: boolean };
type Resultado = { novas: number; existentes: number; classificadas: number };

function inverterData(data: string, origem: "-" | "/") {
  return data
    .split(origem)
    .reverse()
    .join(origem === "-" ? "/" : "-");
}

function mascararData(data: string) {
  const digitos = data.replace(/\D/gu, "").slice(0, 8);
  return [digitos.slice(0, 2), digitos.slice(2, 4), digitos.slice(4)]
    .filter(Boolean)
    .join("/");
}

export function SincronizacaoPublicacoes({
  valores,
  aoSincronizar,
}: {
  valores: Periodo;
  aoSincronizar?: () => void;
}) {
  const {
    register,
    setValue,
    handleSubmit,
    setError,
    formState: { isSubmitting, errors },
  } = useForm<Periodo>({
    defaultValues: {
      de: inverterData(valores.de, "-"),
      ate: inverterData(valores.ate, "-"),
    },
  });
  const [execucao, setExecucao] = useState<Execucao>();
  const [erroConsulta, setErroConsulta] = useState("");
  const [retorno, setRetorno] = useState("");
  const [erroAcao, setErroAcao] = useState("");

  useEffect(() => {
    const consulta = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function consultar() {
      try {
        const estado = await requisitar<Execucao>(
          "/api/publicacoes/sincronizacao",
          { signal: consulta.signal },
        );
        if (!consulta.signal.aborted) {
          setExecucao(estado);
          setErroConsulta("");
        }
      } catch {
        if (!consulta.signal.aborted) {
          setExecucao(undefined);
          setErroConsulta(
            "Não foi possível verificar a sincronização. Tentando novamente…",
          );
        }
      } finally {
        if (!consulta.signal.aborted) timer = setTimeout(consultar, 3_000);
      }
    }
    void consultar();
    return () => {
      consulta.abort();
      clearTimeout(timer);
    };
  }, []);

  const enviar = handleSubmit(async (campos) => {
    setRetorno("");
    setErroAcao("");
    const periodo = periodoPublicacoes.safeParse({
      de: inverterData(campos.de, "/"),
      ate: inverterData(campos.ate, "/"),
    });
    if (!periodo.success) {
      for (const problema of periodo.error.issues) {
        const campo = problema.path[0] === "de" ? "de" : "ate";
        setError(
          campo,
          {
            message:
              problema.code === "invalid_format"
                ? "Informe uma data no formato DD/MM/AAAA."
                : problema.message,
          },
          { shouldFocus: true },
        );
      }
      return;
    }
    try {
      const resultado = await requisitar<Resultado>(
        "/api/publicacoes/sincronizar",
        {
          method: "POST",
          body: JSON.stringify(periodo.data),
        },
      );
      setRetorno(
        `Novas: ${resultado.novas}. Existentes: ${resultado.existentes}. Classificadas: ${resultado.classificadas}.`,
      );
      aoSincronizar?.();
    } catch (erro) {
      if (erro instanceof ErroApi && erro.status === 409)
        setExecucao({ emAndamento: true });
      setErroAcao(
        erro instanceof ErroApi
          ? erro.message
          : "Não foi possível sincronizar as publicações.",
      );
    }
  });

  const emCurso = isSubmitting || execucao?.emAndamento;
  const aviso = emCurso
    ? "Sincronização em andamento"
    : !execucao && !erroConsulta
      ? "Verificando sincronização…"
      : retorno;

  return (
    <form
      onSubmit={enviar}
      className="grid gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground sm:max-w-lg"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="publicacoes-de">Data inicial</Label>
          <Input
            id="publicacoes-de"
            inputMode="numeric"
            placeholder="DD/MM/AAAA"
            required
            {...register("de", {
              onChange: (evento) =>
                setValue("de", mascararData(evento.target.value), {
                  shouldDirty: true,
                }),
            })}
            aria-invalid={Boolean(errors.de)}
            aria-describedby={errors.de ? "publicacoes-erro-de" : undefined}
          />
          {errors.de && (
            <p id="publicacoes-erro-de" className="text-sm text-destructive">
              {errors.de.message}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="publicacoes-ate">Data final</Label>
          <Input
            id="publicacoes-ate"
            inputMode="numeric"
            placeholder="DD/MM/AAAA"
            required
            {...register("ate", {
              onChange: (evento) =>
                setValue("ate", mascararData(evento.target.value), {
                  shouldDirty: true,
                }),
            })}
            aria-invalid={Boolean(errors.ate)}
            aria-describedby={errors.ate ? "publicacoes-erro-ate" : undefined}
          />
          {errors.ate && (
            <p id="publicacoes-erro-ate" className="text-sm text-destructive">
              {errors.ate.message}
            </p>
          )}
        </div>
      </div>
      <Button
        type="submit"
        disabled={!execucao || emCurso}
        className="min-h-11 sm:w-fit"
      >
        Sincronizar publicações
      </Button>
      {aviso && (
        <p role="status" className="text-sm text-muted-foreground">
          {aviso}
        </p>
      )}
      {(erroAcao || erroConsulta) && (
        <p role="alert" className="text-sm text-destructive">
          {erroAcao || erroConsulta}
        </p>
      )}
    </form>
  );
}
