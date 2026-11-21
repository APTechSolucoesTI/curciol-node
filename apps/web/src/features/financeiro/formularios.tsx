"use client";

import { normalizarMoedaTexto } from "@curciol/shared/money";

import {
  Button,
  Input,
  Label,
  LoadingState,
  NoPermissionState,
  Textarea,
  ErrorState,
} from "@curciol/ui";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { ErroApi, requisitar } from "../../lib/api-cliente";

export type Valor = string | number | boolean | null | undefined;
export type Registro = Record<string, Valor> & { id: string };
export type ValoresForm = Record<string, string | boolean | undefined>;
export type Opcao = {
  id: string;
  nome: string;
  codigo?: string;
  tipoContaId?: string;
  geraCodigo?: boolean;
};
export type OpcoesFinanceiras = {
  pessoas: Opcao[];
  profissionais: Opcao[];
  caixas: Opcao[];
  pagamentos: Opcao[];
  categorias: Opcao[];
  documentos: Opcao[];
  tiposConta: Opcao[];
  tiposCaixa: Opcao[];
  tiposExtrato: Opcao[];
  padroes: Opcao[];
  bancos: Opcao[];
};
export type Campo = {
  chave: string;
  rotulo: string;
  tipo?:
    | "data"
    | "moeda"
    | "inteiro"
    | "simnao"
    | "texto-longo"
    | "opcoes"
    | "percentual";
  opcoes?: Opcao[];
  largura?: number;
};

export function texto(valor: Valor): string {
  return valor === null || valor === undefined ? "" : String(valor);
}

export function decimal(valor: Valor) {
  const entrada = texto(valor).trim();
  return normalizarMoedaTexto(entrada) ?? entrada;
}

export function decimalPercentual(valor: Valor) {
  return texto(valor).trim().replace(",", ".");
}

export const campo = (
  chave: string,
  rotulo: string,
  tipo?: Campo["tipo"],
): Campo => ({ chave, rotulo, tipo });
export const selecao = (
  chave: string,
  rotulo: string,
  opcoes: Opcao[],
): Campo => ({ chave, rotulo, tipo: "opcoes", opcoes });

export function formRegistro(registro: Record<string, Valor>): ValoresForm {
  return Object.fromEntries(
    Object.entries(registro).map(([chave, valor]) => [
      chave,
      typeof valor === "boolean" ? valor : texto(valor),
    ]),
  );
}

const classesSelect =
  "min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring lg:min-h-8";
export { classesSelect };

export function useFinanceiro<T>(rota?: string, versao = 0) {
  const [dados, setDados] = useState<T>();
  const [erro, setErro] = useState<unknown>();
  const [carregando, setCarregando] = useState(Boolean(rota));
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!rota) return;
    const ctrl = new AbortController();
    setCarregando(true);
    setErro(undefined);
    requisitar<T>(rota, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setDados(res);
      })
      .catch((falha: unknown) => {
        if (!ctrl.signal.aborted) setErro(falha);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setCarregando(false);
      });
    return () => ctrl.abort();
  }, [rota, versao, tentativa]);
  return {
    dados,
    erro,
    carregando,
    tentarNovamente: () => setTentativa((n) => n + 1),
  };
}

export function eraNegado(erro: unknown) {
  return (
    erro instanceof ErroApi && (erro.status === 401 || erro.status === 403)
  );
}

export function EstadoFinanceiro({
  erro,
  carregar,
  tentar,
  children,
}: {
  erro?: unknown;
  carregar?: boolean;
  tentar: () => void;
  children: ReactNode;
}) {
  if (carregar) return <LoadingState />;
  if (eraNegado(erro)) return <NoPermissionState />;
  if (erro) return <ErrorState onRetry={tentar} />;
  return children;
}

export async function salvarFinanceiro(url: string, entrada: object) {
  return requisitar<unknown>(url, {
    method: "POST",
    body: JSON.stringify(entrada),
  });
}

export function FormularioFinanceiro({
  campos,
  iniciais,
  montar,
  schema,
  textoAcao,
  url,
  aoSalvar,
  extras,
  bloquear = false,
}: {
  campos: Campo[] | ((valores: ValoresForm) => Campo[]);
  iniciais?: ValoresForm;
  montar?: (valores: ValoresForm) => Record<string, unknown>;
  schema: z.ZodType;
  textoAcao: string;
  url: string;
  aoSalvar: (resposta: unknown) => void;
  extras?: ReactNode;
  bloquear?: boolean;
}) {
  const chaves = useId();
  const {
    register,
    handleSubmit,
    watch,
    formState: { isSubmitting },
  } = useForm<ValoresForm>({ defaultValues: iniciais });
  const [erros, setErros] = useState<Record<string, string[]>>({});
  const [falha, setFalha] = useState("");
  const [confirmacao, setConfirmacao] = useState<string>();
  const valores = watch();
  const visiveis = typeof campos === "function" ? campos(valores) : campos;
  const enviar = handleSubmit(async (valoresForm) => {
    setFalha("");
    setErros({});
    const entrada = montar
      ? montar(valoresForm)
      : Object.fromEntries(
          visiveis.flatMap((c) => {
            const valor = valoresForm[c.chave];
            if (valor === "" || valor === undefined) return [];
            return [
              [
                c.chave,
                c.tipo === "percentual"
                  ? decimalPercentual(valor)
                  : c.tipo === "moeda"
                    ? decimal(valor)
                    : c.tipo === "inteiro"
                      ? Number(valor)
                      : valor,
              ],
            ];
          }),
        );
    if (confirmacao) entrada.tokenConfirmacao = confirmacao;
    const validacao = schema.safeParse(entrada);
    if (!validacao.success) {
      const camposInvalidos = Object.fromEntries(
        validacao.error.issues.map((e) => [e.path.join("."), [e.message]]),
      );
      setErros(camposInvalidos);
      setFalha("Confira os campos do formulário.");
      return;
    }
    try {
      aoSalvar(await salvarFinanceiro(url, entrada));
    } catch (erro) {
      if (erro instanceof ErroApi) {
        setErros(erro.campos ?? {});
        const dados = erro.detalhes;
        if (
          erro.codigo === "confirmar_ajuste_financeiro" &&
          dados &&
          typeof dados === "object" &&
          "tokenConfirmacao" in dados &&
          typeof dados.tokenConfirmacao === "string"
        ) {
          setConfirmacao(dados.tokenConfirmacao);
        } else {
          setConfirmacao(undefined);
        }
        setFalha(erro.message);
      } else {
        setFalha("Não foi possível salvar. Tente novamente.");
      }
    }
  });
  return (
    <form noValidate onSubmit={enviar} className="space-y-4">
      <fieldset
        disabled={isSubmitting || bloquear}
        className="grid gap-3 sm:grid-cols-2"
      >
        {visiveis.map((c) => {
          const id = chaves + c.chave;
          const detalhe = erros[c.chave]?.[0];
          const props = {
            id,
            "aria-invalid": Boolean(detalhe),
            "aria-describedby": detalhe ? id + "-erro" : undefined,
            ...register(c.chave),
          };
          return (
            <div
              key={c.chave}
              className={
                c.tipo === "texto-longo" || c.largura === 2
                  ? "space-y-1 sm:col-span-2"
                  : "space-y-1"
              }
            >
              <Label htmlFor={id}>{c.rotulo}</Label>
              {c.tipo === "opcoes" ? (
                <select className={classesSelect} {...props}>
                  <option value="">Selecione</option>
                  {c.opcoes?.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              ) : c.tipo === "texto-longo" ? (
                <Textarea {...props} rows={3} />
              ) : c.tipo === "simnao" ? (
                <div className="flex min-h-8 items-center">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary-action focus-visible:outline-2 focus-visible:outline-ring"
                    {...props}
                  />
                </div>
              ) : (
                <Input
                  type={c.tipo === "data" ? "date" : "text"}
                  inputMode={
                    c.tipo === "inteiro"
                      ? "numeric"
                      : c.tipo === "moeda" || c.tipo === "percentual"
                        ? "decimal"
                        : undefined
                  }
                  className="min-h-11 lg:min-h-8"
                  {...props}
                />
              )}
              {detalhe && (
                <p id={id + "-erro"} className="text-xs text-destructive">
                  {detalhe}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {extras}
      {falha && (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          <p>{falha}</p>
          {Object.entries(erros)
            .filter(([chave]) => !visiveis.some((c) => c.chave === chave))
            .map(([chave, mensagens]) => (
              <p key={chave} className="text-xs">
                {mensagens[0]}
              </p>
            ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={isSubmitting || bloquear}
          className="min-h-11 lg:min-h-8"
        >
          {isSubmitting
            ? "Salvando…"
            : confirmacao
              ? "Confirmar ajuste e salvar"
              : textoAcao}
        </Button>
      </div>
    </form>
  );
}
