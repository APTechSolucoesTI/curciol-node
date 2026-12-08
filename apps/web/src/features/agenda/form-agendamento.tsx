"use client";

import {
  dataISOEmSP,
  diaDaSemanaEmSP,
  formatarBR,
  horaEmSP,
} from "@curciol/shared/datas";
import {
  editarAgendamentoSchema,
  novoAgendamento,
} from "@curciol/shared/agenda";
import { Money } from "@curciol/shared/money";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  LoadingState,
  Textarea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@curciol/ui";
import { resolverAgenda } from "./resolver";
import { Calendar, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { ErroApi } from "../../lib/api-cliente";
import { DivisaoParceria } from "./divisao";
import {
  classeSelect,
  dataHoraBR,
  EstadoAgenda,
  instanteDeCampo,
  postAgenda,
  useAgenda,
  type Detalhe,
  type Opcao,
  type Opcoes,
} from "./dados";

type Campos = z.input<typeof novoAgendamento> & { confirmarPassado?: boolean };
const hoje = () => dataISOEmSP(new Date());
const campoLocal = (valor: string) =>
  dataISOEmSP(valor) + "T" + horaEmSP(valor);
const resultadoVazio = { pulados: [] as { data: string; motivo: string }[] };

function SeletorHorario({
  agendaId,
  convidados,
  fechar,
  escolher,
}: {
  agendaId: string;
  convidados: string[];
  fechar: () => void;
  escolher: (horario: { inicio: string; fim: string }) => void;
}) {
  const [dias, setDias] = useState<string[]>();
  const [horarios, setHorarios] = useState<string[]>();
  const [dia, setDia] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const ids = JSON.stringify(convidados);
  useEffect(() => {
    const ctrl = new AbortController();
    setPendente(true);
    setErro("");
    postAgenda<string[]>("horarios", {
      agendaId,
      convidados: JSON.parse(ids) as string[],
      ...(dia ? { dia } : {}),
    })
      .then((resposta) => {
        if (!ctrl.signal.aborted) {
          if (dia) setHorarios(resposta);
          else setDias(resposta);
        }
      })
      .catch((falha: unknown) => {
        if (!ctrl.signal.aborted)
          setErro(
            falha instanceof Error ? falha.message : "Horários indisponíveis.",
          );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setPendente(false);
      });
    return () => ctrl.abort();
  }, [agendaId, ids, dia, tentativa]);
  async function selecionar() {
    setPendente(true);
    setErro("");
    try {
      escolher(
        await postAgenda("horarios", {
          agendaId,
          convidados,
          dia,
          horas: selecionados,
        }),
      );
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "Não foi possível selecionar o horário.",
      );
    } finally {
      setPendente(false);
    }
  }
  const itens = dia ? horarios : dias;
  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar();
      }}
    >
      <DialogContent className="max-w-xl" aria-busy={pendente || undefined}>
        <DialogHeader>
          <DialogTitle>Horários disponíveis</DialogTitle>
          <DialogDescription>
            {dia
              ? "Selecione horários consecutivos."
              : "Escolha um dia com horário livre."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto">
          {pendente && <LoadingState />}
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          {!pendente && !erro && !itens?.length && (
            <EmptyState title="Nenhum horário disponível" />
          )}
          {!dia && !pendente && (
            <div className="grid gap-1">
              {dias?.map((data) => (
                <Button
                  key={data}
                  variant="outline"
                  className="justify-start capitalize"
                  onClick={() => {
                    setHorarios(undefined);
                    setSelecionados([]);
                    setDia(data);
                  }}
                >
                  {diaDaSemanaEmSP(data).nome} - {formatarBR(data)}
                </Button>
              ))}
            </div>
          )}
          {dia && !pendente && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {horarios?.map((hora) => (
                <Label
                  key={hora}
                  className="flex min-h-11 items-center gap-2 rounded border border-border p-2"
                >
                  <Checkbox
                    aria-label={hora}
                    checked={selecionados.includes(hora)}
                    onCheckedChange={(ativo) =>
                      setSelecionados((atual) =>
                        ativo
                          ? [...atual, hora]
                          : atual.filter((item) => item !== hora),
                      )
                    }
                  />
                  {hora}
                </Label>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          {erro && !pendente && (
            <Button
              variant="outline"
              onClick={() => setTentativa((n) => n + 1)}
            >
              Tentar novamente
            </Button>
          )}
          {dia && (
            <>
              <Button variant="outline" onClick={() => setDia("")}>
                Voltar
              </Button>
              <Button
                disabled={pendente || selecionados.length === 0}
                onClick={selecionar}
              >
                Avançar
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function FormAgendamento({
  opcoes,
  detalhe,
  financeiroGerado = false,
  agendaInicial,
  salvar,
}: {
  opcoes: Opcoes;
  detalhe?: Detalhe;
  financeiroGerado?: boolean;
  agendaInicial?: string;
  salvar: (resultado: typeof resultadoVazio) => void;
}) {
  const r = detalhe?.registro;
  const camposId = useId();
  const [buscar, setBuscar] = useState("");
  const [busca, setBusca] = useState("");
  const [horarios, setHorarios] = useState(false);
  const [aba, setAba] = useState("geral");
  const [repetir, setRepetir] = useState(false);
  const [falha, setFalha] = useState("");
  const [aviso, setAviso] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const agendaSalva = r?.agendaId ?? agendaInicial ?? "";
  const padrao = opcoes.agendas.find(({ agenda }) => agenda.id === agendaSalva)
    ?.agenda.procedimentoId;
  const proc = opcoes.procedimentos.find(({ id }) => id === padrao);
  const form = useForm<Campos>({
    resolver: resolverAgenda(
      novoAgendamento.extend({
        confirmarPassado: editarAgendamentoSchema.shape.confirmarPassado,
      }),
    ),
    defaultValues: {
      agendaId: agendaSalva,
      clienteId: r?.clienteId ?? "",
      inicio: r?.dtInicial ?? "",
      fim: r?.dtFinal ?? "",
      especialidadeId: r?.especialidadeId ?? null,
      parceriaLevantamentoId: r?.parceriaLevantamentoId ?? null,
      online: r?.online ?? false,
      linkReuniao: r?.linkReuniao ?? "",
      observacao: r?.observacao ?? "",
      convidados: detalhe?.convidados ?? [],
      procedimentos:
        detalhe?.procedimentos.map(({ procedimentoId, quantidade, valor }) => ({
          procedimentoId,
          quantidade,
          valor,
        })) ??
        (proc
          ? [{ procedimentoId: proc.id, quantidade: "1", valor: proc.valor }]
          : []),
    },
  });
  const dados = useWatch({ control: form.control });
  const array = useFieldArray({ control: form.control, name: "procedimentos" });
  const principal = opcoes.agendas.find(
    ({ agenda }) => agenda.id === dados.agendaId,
  );
  const buscaCliente = useAgenda<Opcoes>(
    busca.length >= 3 ? "opcoes?q=" + encodeURIComponent(busca) : undefined,
  );
  const parcerias = useAgenda<Opcao[]>(
    dados.agendaId ? "opcoes/parcerias/" + dados.agendaId : undefined,
  );
  const clientes = (buscaCliente.dados?.clientes ?? []).filter(
    (p) => p.id !== r?.clienteId,
  );
  const erros = form.formState.errors;
  const totalProcedimentos = (dados.procedimentos ?? [])
    .reduce(
      (total, item) =>
        item?.valor &&
        item.quantidade &&
        /^\d+(?:\.\d+)?$/.test(item.valor) &&
        /^\d+(?:\.\d+)?$/.test(item.quantidade)
          ? total.plus(Money.of(item.valor).times(item.quantidade).round())
          : total,
      Money.of("0"),
    )
    .toString();
  useEffect(() => {
    const id = setTimeout(() => setBusca(buscar.trim()), 350);
    return () => clearTimeout(id);
  }, [buscar]);
  function limparHorario() {
    form.setValue("inicio", "");
    form.setValue("fim", "");
  }
  const onSubmit = form.handleSubmit(
    async (valores) => {
      setFalha("");
      try {
        if (r) {
          const { repeticao: _, convidados: _convidados, ...edicao } = valores;
          await postAgenda("agendamentos/" + r.id, edicao);
          salvar(resultadoVazio);
        } else salvar(await postAgenda("agendamentos", valores));
      } catch (erro) {
        if (erro instanceof ErroApi && erro.codigo === "horario_passado" && r)
          setConfirmar(true);
        setFalha(
          erro instanceof Error
            ? erro.message
            : "Não foi possível salvar o agendamento.",
        );
      }
    },
    (erros) => {
      setAba(erros.repeticao ? "repeticoes" : "geral");
      setFalha("Revise os campos obrigatórios e o horário.");
    },
  );

  function alterarAgenda(id: string) {
    form.setValue("agendaId", id);
    form.setValue("especialidadeId", null);
    form.setValue("parceriaLevantamentoId", null);
    if (!r) {
      limparHorario();
      form.setValue(
        "convidados",
        (dados.convidados ?? []).filter((convidada) => convidada !== id),
      );
      const novo = opcoes.agendas.find(({ agenda }) => agenda.id === id)?.agenda
        .procedimentoId;
      const p = opcoes.procedimentos.find(({ id }) => id === novo);
      array.replace(
        p ? [{ procedimentoId: p.id, quantidade: "1", valor: p.valor }] : [],
      );
    }
  }

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4 pt-4" noValidate>
        <Tabs value={aba} onValueChange={setAba}>
          {!r && (
            <TabsList
              aria-label="Dados do agendamento"
              className="h-auto flex-wrap"
            >
              <TabsTrigger value="geral">Informações gerais</TabsTrigger>
              <TabsTrigger value="repeticoes">Repetições</TabsTrigger>
              <TabsTrigger value="convidados">Convidados</TabsTrigger>
            </TabsList>
          )}
          <TabsContent
            value="geral"
            forceMount
            className="space-y-4 data-[state=inactive]:hidden"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1">
                <Label htmlFor={camposId + "-agenda"}>Agenda</Label>
                <select
                  id={camposId + "-agenda"}
                  className={classeSelect}
                  disabled={financeiroGerado}
                  value={dados.agendaId ?? ""}
                  aria-invalid={!!erros.agendaId}
                  onChange={(e) => alterarAgenda(e.target.value)}
                >
                  <option value="">Selecione</option>
                  {opcoes.agendas.map(({ agenda }) => (
                    <option key={agenda.id} value={agenda.id}>
                      {agenda.nome}
                    </option>
                  ))}
                </select>
              </div>
              <Label className="grid gap-1">
                Profissional
                <Input readOnly value={principal?.profissional ?? ""} />
              </Label>
              <Label className="grid gap-1">
                Buscar cliente
                <Input
                  type="search"
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                  placeholder="Digite ao menos 3 letras"
                />
              </Label>
              <div className="grid gap-1">
                <Label htmlFor={camposId + "-cliente"}>Cliente</Label>
                <select
                  id={camposId + "-cliente"}
                  className={classeSelect}
                  aria-invalid={!!erros.clienteId}
                  {...form.register("clienteId")}
                >
                  <option value="">Selecione</option>
                  {r && <option value={r.clienteId}>{detalhe?.cliente}</option>}
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <Label className="grid gap-1">
                Especialidade
                <select
                  className={classeSelect}
                  value={dados.especialidadeId ?? ""}
                  onChange={(e) =>
                    form.setValue("especialidadeId", e.target.value || null)
                  }
                >
                  <option value="">Selecione</option>
                  {opcoes.especialidades
                    .filter(
                      (e) =>
                        e.profissionalId === principal?.agenda.profissionalId,
                    )
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                </select>
              </Label>
              <Label className="grid gap-1">
                Parceria de repasse
                <select
                  className={classeSelect}
                  disabled={financeiroGerado}
                  value={dados.parceriaLevantamentoId ?? ""}
                  onChange={(e) =>
                    form.setValue(
                      "parceriaLevantamentoId",
                      e.target.value || null,
                    )
                  }
                >
                  <option value="">Selecione</option>
                  {parcerias.dados?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </Label>
              {principal?.agenda.aceitaAgendamentoOnline && (
                <>
                  <Label className="grid gap-1">
                    Tipo de atendimento
                    <select
                      className={classeSelect}
                      value={dados.online ? "online" : "presencial"}
                      onChange={(e) =>
                        form.setValue("online", e.target.value === "online")
                      }
                    >
                      <option value="presencial">Presencial</option>
                      <option value="online">Online</option>
                    </select>
                  </Label>
                  {dados.online && (
                    <Label className="grid gap-1">
                      Link de reunião
                      <Input type="url" {...form.register("linkReuniao")} />
                    </Label>
                  )}
                </>
              )}
            </div>
            {financeiroGerado && (
              <p className="text-sm text-muted-foreground">
                Desfaça o financeiro para trocar a agenda ou a parceria.
              </p>
            )}
            {r ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="grid gap-1">
                  Início
                  <Input
                    type="datetime-local"
                    defaultValue={campoLocal(r.dtInicial)}
                    onChange={(e) =>
                      form.setValue(
                        "inicio",
                        e.target.value ? instanteDeCampo(e.target.value) : "",
                      )
                    }
                  />
                </Label>
                <Label className="grid gap-1">
                  Fim
                  <Input
                    type="datetime-local"
                    defaultValue={campoLocal(r.dtFinal)}
                    onChange={(e) =>
                      form.setValue(
                        "fim",
                        e.target.value ? instanteDeCampo(e.target.value) : "",
                      )
                    }
                  />
                </Label>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <Label className="min-w-52 flex-1">
                  Horário
                  <Input
                    className="mt-1"
                    readOnly
                    value={
                      dados.inicio && dados.fim
                        ? dataHoraBR(dados.inicio) +
                          " até " +
                          horaEmSP(dados.fim)
                        : ""
                    }
                  />
                </Label>
                <Button
                  variant="outline"
                  type="button"
                  disabled={!dados.agendaId}
                  onClick={() => setHorarios(true)}
                >
                  <Calendar aria-hidden /> Horários disponíveis
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  disabled={!dados.inicio}
                  aria-label="Limpar horário"
                  onClick={limparHorario}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            )}
            <fieldset className="space-y-2 rounded border border-border p-3">
              <legend className="px-1 text-sm font-semibold">
                Procedimentos
              </legend>
              {array.fields.map((campo, i) => {
                const item = dados.procedimentos?.[i];
                const total =
                  item?.valor &&
                  item.quantidade &&
                  /^\d+(?:\.\d+)?$/.test(item.valor) &&
                  /^\d+(?:\.\d+)?$/.test(item.quantidade)
                    ? Money.of(item.valor).times(item.quantidade).toFormatoBR()
                    : "—";
                return (
                  <div
                    key={campo.id}
                    className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end"
                  >
                    <Label className="grid gap-1">
                      Procedimento
                      <select
                        className={classeSelect}
                        value={item?.procedimentoId ?? ""}
                        onChange={(e) => {
                          form.setValue(
                            `procedimentos.${i}.procedimentoId`,
                            e.target.value,
                          );
                          form.setValue(
                            `procedimentos.${i}.valor`,
                            opcoes.procedimentos.find(
                              ({ id }) => id === e.target.value,
                            )?.valor ?? "0.00",
                          );
                        }}
                      >
                        <option value="">Selecione</option>
                        {opcoes.procedimentos.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                          </option>
                        ))}
                      </select>
                    </Label>
                    <Label className="grid gap-1">
                      Quantidade
                      <Input
                        inputMode="decimal"
                        {...form.register(`procedimentos.${i}.quantidade`)}
                      />
                    </Label>
                    <Label className="grid gap-1">
                      Valor
                      <Input
                        inputMode="decimal"
                        {...form.register(`procedimentos.${i}.valor`)}
                      />
                    </Label>
                    <Label className="grid gap-1">
                      Total
                      <Input readOnly value={total} />
                    </Label>
                    <Button
                      variant="ghost"
                      type="button"
                      size="icon"
                      aria-label={`Remover procedimento ${i + 1}`}
                      onClick={() => array.remove(i)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                );
              })}
              <Button
                variant="outline"
                type="button"
                onClick={() =>
                  array.append({
                    procedimentoId: "",
                    quantidade: "1",
                    valor: "0.00",
                  })
                }
              >
                <Plus aria-hidden /> Adicionar procedimento
              </Button>
            </fieldset>
            <DivisaoParceria
              agendaId={dados.agendaId}
              parceriaId={dados.parceriaLevantamentoId}
              valor={totalProcedimentos}
            />
            <Label className="grid gap-1">
              Observação
              <Textarea {...form.register("observacao")} />
            </Label>
          </TabsContent>
          {!r && (
            <>
              <TabsContent
                value="repeticoes"
                forceMount
                className="data-[state=inactive]:hidden"
              >
                <fieldset className="space-y-2 rounded border border-border p-3">
                  <legend className="px-1 text-sm font-semibold">
                    Repetições
                  </legend>
                  <Label className="flex gap-2">
                    <Checkbox
                      checked={repetir}
                      onCheckedChange={(valor) => {
                        setRepetir(Boolean(valor));
                        form.setValue(
                          "repeticao",
                          valor ? { tipo: "TD", quantidade: 1 } : undefined,
                        );
                      }}
                    />
                    Repetir agendamento
                  </Label>
                  {repetir && (
                    <div className="grid gap-2 sm:grid-cols-3">
                      <Label className="grid gap-1">
                        Tipo de repetição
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
                          min={hoje()}
                          value={dados.repeticao?.ate ?? ""}
                          onChange={(e) => {
                            form.setValue(
                              "repeticao.ate",
                              e.target.value || undefined,
                            );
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
                              e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            );
                            form.setValue("repeticao.ate", undefined);
                          }}
                        />
                      </Label>
                    </div>
                  )}
                </fieldset>
              </TabsContent>
              <TabsContent
                value="convidados"
                forceMount
                className="data-[state=inactive]:hidden"
              >
                <fieldset className="rounded border border-border p-3">
                  <legend className="px-1 text-sm font-semibold">
                    Convidados
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {opcoes.agendas
                      .filter(({ agenda }) => agenda.id !== dados.agendaId)
                      .map(({ agenda }) => (
                        <Label key={agenda.id} className="flex gap-2">
                          <Checkbox
                            checked={dados.convidados?.includes(agenda.id)}
                            onCheckedChange={(marcado) => {
                              const atuais = dados.convidados ?? [];
                              form.setValue(
                                "convidados",
                                marcado
                                  ? [...atuais, agenda.id]
                                  : atuais.filter((id) => id !== agenda.id),
                              );
                              if (dados.inicio) {
                                setAviso(
                                  "Verifique o horário do agendamento novamente.",
                                );
                                limparHorario();
                              }
                            }}
                          />
                          {agenda.nome}
                        </Label>
                      ))}
                  </div>
                </fieldset>
              </TabsContent>
            </>
          )}
        </Tabs>
        {aviso && (
          <p role="status" className="text-sm text-muted-foreground">
            {aviso}
          </p>
        )}
        {falha && (
          <p role="alert" className="text-sm text-destructive">
            {falha}
          </p>
        )}
        {confirmar && (
          <Label className="flex gap-2">
            <Checkbox
              onCheckedChange={(valor) =>
                form.setValue("confirmarPassado", valor === true)
              }
            />
            Confirmar horário no passado
          </Label>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Salvar agendamento
          </Button>
        </div>
      </form>
      {horarios && dados.agendaId && (
        <SeletorHorario
          agendaId={dados.agendaId}
          convidados={dados.convidados ?? []}
          fechar={() => setHorarios(false)}
          escolher={({ inicio, fim }) => {
            form.setValue("inicio", inicio);
            form.setValue("fim", fim);
            setHorarios(false);
            setAviso("");
          }}
        />
      )}
    </>
  );
}
