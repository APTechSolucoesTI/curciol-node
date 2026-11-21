"use client";

import { entradaAnotacao, entradaHistorico } from "@curciol/shared/atendimento";
import { hojeSP } from "@curciol/shared/datas";
import { Money, normalizarMoedaTexto } from "@curciol/shared/money";
import { Button, Input, Label, SearchInput, Textarea } from "@curciol/ui";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import type { z } from "zod";
import { resolverAgenda } from "../agenda/resolver";
import {
  classeSelect,
  dataEntrada,
  enviarAtendimento,
  mensagem,
  usarAtendimento,
  type EventoHistorico,
  type Ficha,
  type Opcoes,
} from "./dados";

type EntradaAnotacao = z.input<typeof entradaAnotacao>;
type EntradaHistorico = z.input<typeof entradaHistorico>;
const resolverHistorico = resolverAgenda(entradaHistorico);
const resolverAnotacao = resolverAgenda(entradaAnotacao);

export function FormularioHistorico({
  fichaId,
  atual,
  sucesso,
  cancelar,
}: {
  fichaId: string;
  atual?: EventoHistorico;
  sucesso: () => void;
  cancelar: () => void;
}) {
  const id = useId();
  const [erro, setErro] = useState("");
  const {
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm<EntradaHistorico>({
    resolver: (valores, contexto, opcoes) =>
      resolverHistorico(
        { ...valores, dia: valores.dia || undefined },
        contexto,
        opcoes,
      ),
    defaultValues: {
      historico: atual?.historico ?? "",
      dia: dataEntrada(atual?.data) || hojeSP(),
      id: atual?.id,
    },
  });
  return (
    <form
      className="space-y-3 rounded-md border border-border bg-card p-4"
      onSubmit={handleSubmit(async (dados) => {
        setErro("");
        try {
          await enviarAtendimento("fichas/" + fichaId + "/historico", dados);
          sucesso();
        } catch (falha) {
          setErro(mensagem(falha));
        }
      })}
    >
      <div className="grid gap-1">
        <Label htmlFor={id + "-dia"}>Data da entrada</Label>
        <Input
          className="sm:w-48"
          id={id + "-dia"}
          type="date"
          aria-invalid={Boolean(errors.dia)}
          {...register("dia", { setValueAs: (v) => v || undefined })}
        />
        {errors.dia && (
          <p role="alert" className="text-sm text-destructive">
            Informe uma data válida.
          </p>
        )}
      </div>
      <div className="grid gap-1">
        <Label htmlFor={id + "-historico"}>Histórico</Label>
        <Textarea
          id={id + "-historico"}
          rows={5}
          aria-invalid={Boolean(errors.historico)}
          {...register("historico")}
        />
        {errors.historico && (
          <p role="alert" className="text-sm text-destructive">
            {errors.historico.message}
          </p>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Salvando…" : "Salvar histórico"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={cancelar}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function dinheiroTexto(valor: string) {
  return normalizarMoedaTexto(valor) ?? valor;
}

export function FormularioAnotacao({
  opcoes,
  ficha,
  clienteInicial,
  sucesso,
}: {
  opcoes: Opcoes;
  ficha?: Ficha;
  clienteInicial?: string;
  sucesso: (id: string) => void;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const consulta = usarAtendimento<Opcoes>(
    busca.length >= 3 ? "opcoes?q=" + encodeURIComponent(busca) : undefined,
  );
  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<EntradaAnotacao>({
    resolver: (valores, contexto, opcoes) =>
      resolverAnotacao(
        {
          ...valores,
          historico: valores.historico?.trim() || undefined,
          profissionalId: valores.profissionalId || undefined,
        },
        contexto,
        opcoes,
      ),
    defaultValues: {
      clienteId: ficha?.registro.clienteId ?? clienteInicial ?? "",
      profissionalId:
        ficha?.registro.profissionalId ?? opcoes.profissionalPadraoId ?? "",
      procedimentos:
        ficha?.procedimentos.map(({ item }) => ({
          procedimentoId: item.procedimentoId,
          quantidade: item.quantidade,
          valor: item.valor,
        })) ?? [],
    },
  });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "procedimentos",
  });
  const itens = watch("procedimentos") ?? [];
  function subtotal(index: number) {
    const valor = dinheiroTexto(itens[index]?.valor ?? "");
    const quantidade = (itens[index]?.quantidade ?? "").replace(",", ".");
    return /^\d+(\.\d+)?$/.test(valor) && /^\d+(\.\d+)?$/.test(quantidade)
      ? Money.of(valor).times(quantidade).round()
      : Money.of("0");
  }
  const total = itens.reduce(
    (soma, _, index) => soma.plus(subtotal(index)),
    Money.of("0"),
  );
  const clienteSelecionado = watch("clienteId");
  const clientes = [...(consulta.dados?.clientes ?? [])];
  if (
    clienteSelecionado &&
    !clientes.some((c) => c.id === clienteSelecionado)
  ) {
    const selecionado = opcoes.clientes.find(
      (c) => c.id === clienteSelecionado,
    );
    clientes.unshift(
      selecionado ?? {
        id: clienteSelecionado,
        nome: ficha?.cliente ?? "Cliente selecionado",
      },
    );
  }
  return (
    <form
      className="space-y-4"
      onSubmit={handleSubmit(async (dados) => {
        setErro("");
        try {
          const resultado = await enviarAtendimento<{ id: string }>(
            "anotacoes" + (ficha ? "/" + ficha.registro.id : ""),
            dados,
          );
          sucesso(resultado.id);
        } catch (falha) {
          setErro(mensagem(falha));
        }
      })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1">
          <SearchInput
            label="Buscar cliente"
            placeholder="Nome ou e-mail…"
            onSearch={setBusca}
            loading={Boolean(busca.length >= 3 && consulta.carregando)}
            className="max-w-full sm:w-full"
          />
          <Label htmlFor={id + "-cliente"}>Cliente</Label>
          <select
            id={id + "-cliente"}
            className={classeSelect}
            aria-invalid={Boolean(errors.clienteId)}
            {...register("clienteId")}
          >
            <option value="">Selecione um cliente</option>
            {clientes.map((opcao) => (
              <option key={opcao.id} value={opcao.id}>
                {opcao.nome}
              </option>
            ))}
          </select>
          {errors.clienteId && (
            <p role="alert" className="text-sm text-destructive">
              Selecione um cliente.
            </p>
          )}
          {consulta.erro !== undefined && (
            <p role="alert" className="text-sm text-destructive">
              {mensagem(consulta.erro)}
            </p>
          )}
        </div>
        <div className="grid content-end gap-1">
          <Label htmlFor={id + "-profissional"}>Profissional</Label>
          <select
            id={id + "-profissional"}
            className={classeSelect}
            aria-invalid={Boolean(errors.profissionalId)}
            {...register("profissionalId")}
          >
            <option value="">Selecione um profissional</option>
            {opcoes.profissionais.map((opcao) => (
              <option key={opcao.id} value={opcao.id}>
                {opcao.nome}
              </option>
            ))}
          </select>
          {errors.profissionalId && (
            <p role="alert" className="text-sm text-destructive">
              Selecione um profissional.
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-1">
        <Label htmlFor={id + "-historico"}>Histórico</Label>
        <Textarea
          id={id + "-historico"}
          rows={4}
          {...register("historico", {
            setValueAs: (v) => v?.trim() || undefined,
          })}
        />
        {errors.historico && (
          <p role="alert" className="text-sm text-destructive">
            {errors.historico.message}
          </p>
        )}
      </div>
      <fieldset className="space-y-2 rounded-md border border-border p-3">
        <legend className="px-1 text-sm font-semibold">Procedimentos</legend>
        {fields.map((campo, index) => (
          <div
            key={campo.id}
            className="grid gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-[2fr_1fr_1fr_auto]"
          >
            <Label className="grid gap-1">
              Procedimento
              <select
                className={classeSelect}
                {...register(`procedimentos.${index}.procedimentoId`)}
              >
                <option value="">Selecione</option>
                {opcoes.procedimentos.map((opcao) => (
                  <option key={opcao.id} value={opcao.id}>
                    {opcao.nome}
                  </option>
                ))}
              </select>
            </Label>
            <Label className="grid gap-1">
              Valor
              <Input
                inputMode="decimal"
                {...register(`procedimentos.${index}.valor`, {
                  setValueAs: dinheiroTexto,
                })}
              />
            </Label>
            <Label className="grid gap-1">
              Quantidade
              <Input
                inputMode="decimal"
                {...register(`procedimentos.${index}.quantidade`, {
                  setValueAs: (v: string) => v.replace(",", "."),
                })}
              />
            </Label>
            <div className="flex items-end justify-between gap-2 sm:justify-end">
              <span className="pb-1 text-xs tabular-nums">
                {subtotal(index).toFormatoBR()}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={"Remover procedimento " + (index + 1)}
                onClick={() => remove(index)}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            {errors.procedimentos?.[index] && (
              <p
                role="alert"
                className="text-sm text-destructive sm:col-span-4"
              >
                Confira o procedimento, o valor e a quantidade.
              </p>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              append({ procedimentoId: "", valor: "0,00", quantidade: "1" })
            }
          >
            <Plus aria-hidden /> Adicionar procedimento
          </Button>
          <strong className="text-sm tabular-nums">
            Total {total.toFormatoBR()}
          </strong>
        </div>
      </fieldset>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Salvando…" : "Salvar anotação"}
      </Button>
    </form>
  );
}
