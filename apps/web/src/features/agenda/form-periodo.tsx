"use client";

import { periodoAgenda } from "@curciol/shared/agenda";
import {
  combinarDataHoraSP,
  dataISOEmSP,
  horaEmSP,
} from "@curciol/shared/datas";
import { Button, Checkbox, Input, Label, Textarea } from "@curciol/ui";
import { resolverAgenda } from "./resolver";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { ErroApi } from "../../lib/api-cliente";
import {
  classeSelect,
  instanteDeCampo,
  postAgenda,
  tituloPeriodo,
  type Opcoes,
  type Restricao,
  type TipoPeriodo,
} from "./dados";

type Campos = z.input<typeof periodoAgenda>;
export type ResultadoPeriodo = {
  avisos: string[];
  pulados: { data: string; motivo: string }[];
};
const local = (data: string) => dataISOEmSP(data) + "T" + horaEmSP(data);

export function FormPeriodo({
  tipo,
  dia,
  opcoes,
  existente,
  podeExcluir,
  salvar,
}: {
  tipo: TipoPeriodo;
  dia: string;
  opcoes: Opcoes;
  existente?: { registro: Restricao; convidados: string[] };
  podeExcluir: boolean;
  salvar: (resultado: ResultadoPeriodo) => void;
}) {
  const registro = existente?.registro;
  const somenteObservacao = tipo === "excecao" && Boolean(registro);
  const [erro, setErro] = useState("");
  const [excluir, setExcluir] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [repetir, setRepetir] = useState(false);
  const form = useForm<Campos>({
    resolver: resolverAgenda(periodoAgenda),
    defaultValues: {
      agendas: registro
        ? [registro.agendaId]
        : opcoes.agendas.length === 1
          ? [opcoes.agendas[0].agenda.id]
          : [],
      inicio:
        registro?.dtInicio ?? combinarDataHoraSP(dia, "09:00").toISOString(),
      fim: registro?.dtFinal ?? combinarDataHoraSP(dia, "09:30").toISOString(),
      observacao: registro?.observacao ?? "",
      tipoCompromissoId: registro?.tipoCompromissoId,
      convidados: existente?.convidados ?? [],
    },
  });
  const dados = useWatch({ control: form.control });
  const caminho = "periodos/" + tipo + (registro ? "/" + registro.id : "");
  function marcar(campo: "agendas" | "convidados", id: string, ativo: boolean) {
    const ids = form.getValues(campo) ?? [];
    form.setValue(campo, ativo ? [...ids, id] : ids.filter((v) => v !== id));
  }
  return (
    <form
      className="space-y-4 pt-4"
      noValidate
      onSubmit={form.handleSubmit(
        async (valor) => {
          setErro("");
          try {
            salvar(await postAgenda(caminho, valor));
          } catch (falha) {
            setErro(
              falha instanceof Error
                ? falha.message
                : "Não foi possível salvar o período.",
            );
          }
        },
        () => setErro("Revise as agendas, o tipo e o período."),
      )}
    >
      {registro ? (
        <Label className="grid gap-1">
          Agenda
          <select
            className={classeSelect}
            disabled={somenteObservacao}
            value={dados.agendas?.[0] ?? ""}
            onChange={(e) => form.setValue("agendas", [e.target.value])}
          >
            {opcoes.agendas.map(({ agenda }) => (
              <option key={agenda.id} value={agenda.id}>
                {agenda.nome}
              </option>
            ))}
          </select>
        </Label>
      ) : (
        <fieldset className="space-y-2 rounded border border-border p-3">
          <legend className="px-1 font-semibold">Agendas</legend>
          {opcoes.agendas.map(({ agenda }) => (
            <Label key={agenda.id} className="flex gap-2">
              <Checkbox
                checked={dados.agendas?.includes(agenda.id)}
                onCheckedChange={(ativo) =>
                  marcar("agendas", agenda.id, ativo === true)
                }
              />
              {agenda.nome}
            </Label>
          ))}
        </fieldset>
      )}
      {tipo === "compromisso" && (
        <>
          <Label className="grid gap-1">
            Tipo de compromisso
            <select
              className={classeSelect}
              value={dados.tipoCompromissoId ?? ""}
              onChange={(e) =>
                form.setValue("tipoCompromissoId", e.target.value || undefined)
              }
            >
              <option value="">Selecione</option>
              {opcoes.tipos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </Label>
          <fieldset className="space-y-2 rounded border border-border p-3">
            <legend className="px-1 font-semibold">Convidados</legend>
            {opcoes.agendas.map(({ agenda }) => (
              <Label key={agenda.id} className="flex gap-2">
                <Checkbox
                  checked={dados.convidados?.includes(agenda.id)}
                  onCheckedChange={(ativo) =>
                    marcar("convidados", agenda.id, ativo === true)
                  }
                />
                {agenda.nome}
              </Label>
            ))}
          </fieldset>
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(["inicio", "fim"] as const).map((campo) => (
          <Label key={campo} className="grid gap-1">
            {campo === "inicio" ? "Início" : "Fim"}
            <Input
              type="datetime-local"
              disabled={somenteObservacao}
              value={dados[campo] ? local(dados[campo]) : ""}
              onChange={(e) =>
                form.setValue(
                  campo,
                  e.target.value ? instanteDeCampo(e.target.value) : "",
                )
              }
            />
          </Label>
        ))}
      </div>
      {!registro && tipo !== "excecao" && (
        <fieldset className="space-y-2 rounded border border-border p-3">
          <legend className="px-1 font-semibold">Repetições</legend>
          <Label className="flex gap-2">
            <Checkbox
              checked={repetir}
              onCheckedChange={(ativo) => {
                setRepetir(ativo === true);
                form.setValue(
                  "repeticao",
                  ativo ? { tipo: "TD", quantidade: 1 } : undefined,
                );
              }}
            />
            Repetir período
          </Label>
          {repetir && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Label className="grid gap-1">
                Tipo
                <select
                  className={classeSelect}
                  {...form.register("repeticao.tipo")}
                >
                  <option value="TD">Todos os dias</option>
                  <option value="TDU">Dias úteis</option>
                  <option value="S">Semanal</option>
                  <option value="M">Mensal</option>
                  <option value="A">Anual</option>
                </select>
              </Label>
              <Label className="grid gap-1">
                Repetir até
                <Input
                  type="date"
                  value={dados.repeticao?.ate ?? ""}
                  onChange={(e) => {
                    form.setValue("repeticao.ate", e.target.value || undefined);
                    form.setValue("repeticao.quantidade", undefined);
                  }}
                />
              </Label>
              <Label className="grid gap-1">
                Quantidade
                <Input
                  type="number"
                  min={1}
                  max={2000}
                  value={dados.repeticao?.quantidade ?? ""}
                  onChange={(e) => {
                    form.setValue(
                      "repeticao.quantidade",
                      e.target.value ? Number(e.target.value) : undefined,
                    );
                    form.setValue("repeticao.ate", undefined);
                  }}
                />
              </Label>
            </div>
          )}
        </fieldset>
      )}
      <Label className="grid gap-1">
        Observação
        <Textarea
          required={tipo === "excecao"}
          {...form.register("observacao")}
        />
      </Label>
      {erro && (
        <p role="alert" className="text-destructive">
          {erro}
        </p>
      )}
      {excluir && (
        <p role="status">
          {confirmar
            ? "Confirme a remoção do período com agendamentos."
            : "Deseja realmente remover este período?"}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {registro && podeExcluir && (
          <Button
            type="button"
            disabled={pendente}
            variant="outline"
            onClick={async () => {
              if (!excluir) {
                setExcluir(true);
                return;
              }
              setErro("");
              setPendente(true);
              try {
                await postAgenda(caminho + "/excluir", { confirmar });
                salvar({ avisos: [], pulados: [] });
              } catch (falha) {
                if (
                  falha instanceof ErroApi &&
                  falha.codigo === "confirmar_exclusao_excecao"
                )
                  setConfirmar(true);
                setErro(
                  falha instanceof Error
                    ? falha.message
                    : "Não foi possível remover.",
                );
              } finally {
                setPendente(false);
              }
            }}
          >
            {excluir
              ? "Confirmar remoção"
              : "Remover " + tituloPeriodo(tipo).toLocaleLowerCase("pt-BR")}
          </Button>
        )}
        <Button
          type="submit"
          disabled={form.formState.isSubmitting || pendente}
        >
          Salvar
        </Button>
      </div>
    </form>
  );
}
