"use client";

import { combinarDataHoraSP } from "@curciol/shared/datas";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FormSection,
  Input,
  Label,
  StatusBadge,
  Textarea,
} from "@curciol/ui";
import { Send } from "lucide-react";
import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  apiApchat,
  enviarApchat,
  erroApchat,
  EstadoApchat,
  usarApchat,
} from "./dados";

type Modelo = {
  id: string;
  descricao: string;
  titulo: string | null;
  template: string | null;
  categoria: "CONFIRMACAO" | "LEMBRETE";
  origem: "CURCIOL" | "META";
};
type Saida = {
  id: string;
  template?: string;
  destino: string;
  enviadoEm: string;
  entrega?: "A" | "E" | "N";
  fila?: string;
  resposta?: string;
  respostaObs?: string;
};
type Lembrete = {
  id: string;
  destino: string;
  enviarEm: string;
  situacao: string;
  motivo?: string;
};
type Dados = {
  modelos: Modelo[];
  enviados: Saida[];
  lembretes: Lembrete[];
  podeEditar: boolean;
  aceitou: boolean;
  ambienteTeste: boolean;
  destinoTeste?: string | null;
  destinos: { telefone: string; nome: string }[];
};
const instante = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const select =
  "h-10 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const estadosLembrete: Record<string, string> = {
  PENDENTE: "Pendente",
  ENVIADA: "Enviada",
  CANCELADA: "Cancelada",
  FALHOU: "Falhou",
};
const estadoSaida = (item: Saida) =>
  item.entrega === "E"
    ? "Entregue"
    : item.entrega === "A"
      ? "Aceita pelo APChat"
      : item.entrega === "N"
        ? "Entrega sem confirmação"
        : item.fila === "falhou"
          ? "Falhou"
          : item.fila === "bloqueado_ambiente"
            ? "Bloqueada no ambiente"
            : "Na fila";

type Campos = {
  templateId: string;
  destino: string;
  manual: boolean;
  texto: string;
  agendar: boolean;
  horario: string;
};

function FormularioMensagem({
  dados,
  url,
  atualizar,
  avisar,
}: {
  dados: Dados;
  url: string;
  atualizar: () => void;
  avisar: (texto: string) => void;
}) {
  const primeiro = dados.modelos[0];
  const { register, control, setValue, handleSubmit, formState } =
    useForm<Campos>({
      defaultValues: {
        templateId: primeiro.id,
        destino: dados.destinoTeste ?? dados.destinos[0]?.telefone ?? "",
        texto: primeiro.template ?? "",
        manual: false,
        agendar: false,
        horario: "",
      },
    });
  const [modeloId, manual, agendar] = useWatch({
    control,
    name: ["templateId", "manual", "agendar"],
  });
  const atual = dados.modelos.find(({ id }) => id === modeloId) ?? primeiro;
  const prefixo = useId();
  const [erro, setErro] = useState("");
  async function enviar(campos: Campos) {
    setErro("");
    try {
      const [dia, hora] = campos.horario.split("T");
      const enviarEm = campos.agendar
        ? combinarDataHoraSP(dia, hora).toISOString()
        : undefined;
      await enviarApchat(url, "POST", {
        templateId: campos.templateId,
        destino: dados.destinoTeste ?? (campos.destino || undefined),
        textoManual: campos.manual ? campos.texto : undefined,
        enviarEm,
      });
      avisar(
        enviarEm ? "Lembrete agendado." : "Mensagem colocada na fila de envio.",
      );
      atualizar();
    } catch (falha) {
      setErro(erroApchat(falha));
    }
  }
  const modelo = register("templateId");
  return (
    <FormSection title="Enviar WhatsApp">
      <form
        className="grid gap-3 sm:col-span-2 sm:grid-cols-2"
        onSubmit={handleSubmit(enviar)}
      >
        <div className="space-y-1">
          <Label htmlFor={prefixo + "template"}>Template</Label>
          <select
            id={prefixo + "template"}
            className={select}
            {...modelo}
            onChange={(e) => {
              void modelo.onChange(e);
              setValue("manual", false);
              setValue("agendar", false);
              setValue(
                "texto",
                dados.modelos.find(({ id }) => id === e.target.value)
                  ?.template ?? "",
              );
            }}
          >
            {dados.modelos.map(({ id, descricao, origem }) => (
              <option key={id} value={id}>
                {descricao}
                {origem === "META" ? " (Meta)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={prefixo + "destino"}>
            {dados.ambienteTeste ? "Destino de teste" : "Contato de destino"}
          </Label>
          {dados.ambienteTeste ? (
            <Input
              id={prefixo + "destino"}
              type="tel"
              readOnly={Boolean(dados.destinoTeste)}
              required
              {...register("destino")}
            />
          ) : (
            <select
              id={prefixo + "destino"}
              className={select}
              required
              {...register("destino")}
            >
              <option value="">Selecione o contato</option>
              {dados.destinos.map(({ telefone, nome }) => (
                <option key={telefone} value={telefone}>
                  {nome}
                </option>
              ))}
            </select>
          )}
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            disabled={atual.origem === "META"}
            {...register("manual")}
          />{" "}
          Editar mensagem manualmente
        </label>
        {atual.categoria === "LEMBRETE" && (
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" {...register("agendar")} /> Agendar lembrete
          </label>
        )}
        {manual && (
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor={prefixo + "texto"}>Mensagem</Label>
            <Textarea
              id={prefixo + "texto"}
              required
              rows={4}
              {...register("texto")}
            />
          </div>
        )}
        {agendar && (
          <div className="space-y-1">
            <Label htmlFor={prefixo + "hora"}>
              Data e hora do envio, horário de Brasília
            </Label>
            <Input
              id={prefixo + "hora"}
              type="datetime-local"
              required
              {...register("horario")}
            />
          </div>
        )}
        {erro && (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {erro}
          </p>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" disabled={formState.isSubmitting}>
            <Send aria-hidden="true" />
            {formState.isSubmitting
              ? "Salvando…"
              : agendar
                ? "Agendar lembrete"
                : "Enviar WhatsApp"}
          </Button>
        </div>
      </form>
    </FormSection>
  );
}

export function MensagensAgendamento({
  escritorioId,
  agendamentoId,
}: {
  escritorioId: string;
  agendamentoId: string;
}) {
  const url = apiApchat(escritorioId, "mensagens/" + agendamentoId);
  const estado = usarApchat<Dados>(url);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const dados = estado.dados;
  if (!dados || estado.erro) return <EstadoApchat {...estado} />;
  return (
    <div className="space-y-4">
      {mensagem && (
        <p role="status" className="text-sm">
          {mensagem}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      {dados.podeEditar &&
        (dados.aceitou && dados.modelos.length > 0 ? (
          <FormularioMensagem
            dados={dados}
            url={url}
            atualizar={estado.atualizar}
            avisar={setMensagem}
          />
        ) : (
          <p className="rounded-md border bg-muted/50 p-3 text-sm">
            {dados.aceitou
              ? "Nenhum template disponível para este estado do agendamento."
              : "O cliente não autorizou receber mensagens."}
          </p>
        ))}
      <section className="space-y-2">
        <h3 className="text-base font-semibold">Lembretes</h3>
        {dados.lembretes.length === 0 ? (
          <EmptyState title="Nenhum lembrete agendado" />
        ) : (
          <ul className="space-y-2">
            {dados.lembretes.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-card p-3"
              >
                <div className="space-y-1 text-sm">
                  <p>
                    {instante.format(new Date(item.enviarEm))} · {item.destino}
                  </p>
                  {item.motivo && (
                    <p className="text-muted-foreground">{item.motivo}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    label={estadosLembrete[item.situacao] ?? item.situacao}
                    status={
                      item.situacao === "PENDENTE"
                        ? "warning"
                        : item.situacao === "ENVIADA"
                          ? "success"
                          : item.situacao === "FALHOU"
                            ? "destructive"
                            : "default"
                    }
                  />
                  {dados.podeEditar && item.situacao === "PENDENTE" && (
                    <ConfirmDialog
                      trigger={
                        <Button type="button" variant="outline" size="sm">
                          Cancelar lembrete
                        </Button>
                      }
                      title="Cancelar lembrete?"
                      description="A mensagem será retirada da lista de lembretes pendentes."
                      confirmLabel="Cancelar lembrete"
                      destructive
                      onConfirm={async () => {
                        try {
                          await enviarApchat(
                            url + "/lembretes/" + item.id,
                            "DELETE",
                          );
                          setMensagem("Lembrete cancelado.");
                          estado.atualizar();
                        } catch (falha) {
                          setErro(erroApchat(falha));
                        }
                      }}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2">
        <h3 className="text-base font-semibold">Mensagens de WhatsApp</h3>
        {dados.enviados.length === 0 ? (
          <EmptyState title="Nenhuma mensagem registrada" />
        ) : (
          <ul className="space-y-2">
            {dados.enviados.map((item) => (
              <li
                key={item.id}
                className="space-y-2 rounded-md border bg-card p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p>
                    {instante.format(new Date(item.enviadoEm))} · {item.destino}
                  </p>
                  <StatusBadge
                    label={estadoSaida(item)}
                    status={
                      item.entrega === "E"
                        ? "success"
                        : item.fila === "falhou"
                          ? "destructive"
                          : "default"
                    }
                  />
                </div>
                {item.template && (
                  <p className="whitespace-pre-wrap break-words">
                    {item.template}
                  </p>
                )}
                {item.respostaObs && (
                  <p className="text-muted-foreground">{item.respostaObs}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
