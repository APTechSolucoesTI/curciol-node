"use client";
import { Button, Input, Label, Textarea } from "@curciol/ui";
import type { FormularioPessoaDados } from "@curciol/shared/pessoas";
import { useEffect, useId, useState, type HTMLInputTypeAttribute } from "react";
import { type FieldPath, type UseFormReturn } from "react-hook-form";
import { requisitar } from "../../lib/api-cliente";
import type { Opcao } from "./dados";

export type Form = UseFormReturn<FormularioPessoaDados>;
type Nome = FieldPath<FormularioPessoaDados>;
export type CampoProps = {
  form: Form;
  name: Nome;
  label: string;
  type?: HTMLInputTypeAttribute;
  requerido?: boolean;
  opcoes?: Opcao[];
  multiline?: boolean;
  readOnly?: boolean;
  aoSair?: (valor: string) => void;
};

export function Campo({
  form,
  name,
  label,
  type,
  requerido,
  opcoes,
  multiline,
  readOnly,
  aoSair,
}: CampoProps) {
  const id = useId();
  const { error } = form.getFieldState(name, form.formState);
  const props = {
    id,
    "aria-invalid": Boolean(error),
    "aria-required": requerido,
    "aria-describedby": error ? id + "-erro" : undefined,
    ...form.register(name, {
      onBlur: aoSair
        ? (e: { target: { value: string } }) => aoSair(e.target.value)
        : undefined,
    }),
  };
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>
        {label}
        {requerido && <span aria-hidden="true"> *</span>}
      </Label>
      {opcoes ? (
        <select
          {...props}
          className="min-h-11 w-full rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring lg:min-h-9"
        >
          <option value="">Selecione</option>
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </select>
      ) : multiline ? (
        <Textarea {...props} readOnly={readOnly} />
      ) : (
        <Input {...props} type={type} readOnly={readOnly} />
      )}
      {error?.message && (
        <p id={id + "-erro"} className="text-xs text-destructive">
          {error.message}
        </p>
      )}
    </div>
  );
}

export function SelecaoMultipla({
  label,
  form,
  name,
  opcoes,
}: {
  label: string;
  form: Form;
  name: "classificacoesIds" | "especialidadesIds";
  opcoes: Opcao[];
}) {
  const ids = form.watch(name) ?? [];
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{label}</legend>
      {opcoes.length ? (
        <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
          {opcoes.map((opcao) => (
            <label
              key={opcao.id}
              className="flex min-h-11 items-center gap-2 text-sm lg:min-h-8"
            >
              <input
                className="accent-primary"
                type="checkbox"
                checked={ids.includes(opcao.id)}
                onChange={(e) =>
                  form.setValue(
                    name,
                    e.target.checked
                      ? [...ids, opcao.id]
                      : ids.filter((id) => id !== opcao.id),
                    { shouldDirty: true },
                  )
                }
              />
              {opcao.nome}
            </label>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhuma opção cadastrada.
        </p>
      )}
    </fieldset>
  );
}

export function BuscaReferencia({
  url,
  modo,
  label,
  selecao,
  selecionar,
  limpar,
}: {
  url: string;
  modo?: "cidades" | "representantes";
  label: string;
  selecao?: string;
  selecionar: (opcao: Opcao) => void;
  limpar: () => void;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const [opcoes, setOpcoes] = useState<Opcao[]>();
  const [falha, setFalha] = useState(false);
  useEffect(() => {
    if (selecao || busca.trim().length < 3) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: busca.trim() });
      if (modo) params.set("modo", modo);
      requisitar<Opcao[]>(url + "/opcoes?" + params, { signal: ctrl.signal })
        .then((opcoes) => {
          if (!ctrl.signal.aborted) setOpcoes(opcoes);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setFalha(true);
        });
    }, 300);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [busca, modo, selecao, url]);
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          placeholder="Digite pelo menos 3 letras"
          value={selecao ?? busca}
          onChange={(e) => {
            limpar();
            setBusca(e.target.value);
            setOpcoes(undefined);
            setFalha(false);
          }}
        />
      </div>
      {!selecao &&
        busca.trim().length >= 3 &&
        (falha ? (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível buscar.
          </p>
        ) : opcoes ? (
          opcoes.length ? (
            <ul className="max-h-48 overflow-auto rounded-md border border-border">
              {opcoes.map((opcao) => (
                <li key={opcao.id}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start"
                    onClick={() => {
                      selecionar(opcao);
                      setBusca("");
                      setOpcoes(undefined);
                    }}
                  >
                    {opcao.nome}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              Nenhum resultado.
            </p>
          )
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Buscando…
          </p>
        ))}
    </div>
  );
}
