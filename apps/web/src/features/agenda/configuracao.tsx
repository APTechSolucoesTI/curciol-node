"use client";

import { useEstadoListagem } from "@curciol/ui";
import {
  cadastroAgenda,
  cadastroEstadoAgenda,
  cadastroTipoCompromisso,
} from "@curciol/shared/agenda";
import {
  Button,
  Checkbox,
  ConfigurableTable,
  consultarTabelaLocal,
  Input,
  Label,
  PageContainer,
  PageHeader,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  StatusBadge,
  type ColunaDef,
  type TableQuery,
} from "@curciol/ui";
import { resolverAgenda } from "./resolver";
import { Eye, Plus } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import {
  classeSelect,
  EstadoAgenda,
  postAgenda,
  useAgenda,
  type Agenda,
  type Opcao,
} from "./dados";

export type RecursoConfiguracao = "agendas" | "estados" | "tipos";
type CamposAgenda = z.input<typeof cadastroAgenda>;
type Linha = Opcao &
  Partial<Agenda> & { inicial?: boolean; final?: boolean; codigo?: string };
type OpcoesConfig = {
  itens: Linha[];
  profissionais?: Opcao[];
  procedimentos?: Opcao[];
  relacionados?: {
    agendaId: string;
    pessoaId: string;
    manipulaAtendimento: boolean;
  }[];
};
type Acoes = { criar: boolean; editar: boolean; excluir: boolean };

function FormAgenda({
  linha,
  dados,
  salvar,
  desabilitado,
}: {
  linha?: Linha;
  dados: OpcoesConfig;
  salvar: (valor: CamposAgenda) => Promise<void>;
  desabilitado: boolean;
}) {
  const relacionadosDaAgenda =
    dados.relacionados?.filter((r) => r.agendaId === linha?.id) ?? [];
  const form = useForm<CamposAgenda>({
    resolver: resolverAgenda(cadastroAgenda),
    defaultValues: {
      nome: linha?.nome ?? "",
      cor: linha?.cor ?? "#1686a7",
      profissionalId: linha?.profissionalId ?? "",
      relacionados: relacionadosDaAgenda.map((r) => r.pessoaId),
      relacionadosComAtendimento: relacionadosDaAgenda
        .filter((r) => r.manipulaAtendimento)
        .map((r) => r.pessoaId),
      horarioInicial: linha?.horarioInicial?.slice(0, 5) ?? "08:00",
      horarioFinal: linha?.horarioFinal?.slice(0, 5) ?? "18:00",
      horarioInicioIntervalo:
        linha?.horarioInicioIntervalo?.slice(0, 5) ?? null,
      horarioFimIntervalo: linha?.horarioFimIntervalo?.slice(0, 5) ?? null,
      duracao: linha?.duracao ?? 30,
      dias: linha?.dias ?? [1, 2, 3, 4, 5],
      procedimentoId: linha?.procedimentoId ?? null,
      aceitaAgendamentoOnline: linha?.aceitaAgendamentoOnline ?? false,
      permiteChoqueHorario: linha?.permiteChoqueHorario ?? false,
    },
  });
  const selecionados = useWatch({ control: form.control });
  function alternarRelacionado(pessoaId: string, marcado: boolean) {
    const atuais = form.getValues("relacionados");
    form.setValue(
      "relacionados",
      marcado ? [...atuais, pessoaId] : atuais.filter((id) => id !== pessoaId),
    );
    if (!marcado)
      form.setValue(
        "relacionadosComAtendimento",
        (form.getValues("relacionadosComAtendimento") ?? []).filter(
          (id) => id !== pessoaId,
        ),
      );
  }
  return (
    <form
      onSubmit={form.handleSubmit(salvar)}
      className="space-y-3 pt-4"
      noValidate
    >
      <fieldset disabled={desabilitado} className="space-y-3">
        <Label className="grid gap-1">
          Nome
          <Input {...form.register("nome")} />
        </Label>
        <Label className="grid gap-1">
          Profissional
          <select className={classeSelect} {...form.register("profissionalId")}>
            <option value="">Selecione</option>
            {dados.profissionais?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </Label>
        <Label className="grid gap-1">
          Procedimento padrão
          <select
            className={classeSelect}
            value={selecionados.procedimentoId ?? ""}
            onChange={(e) =>
              form.setValue("procedimentoId", e.target.value || null)
            }
          >
            <option value="">Selecione</option>
            {dados.procedimentos?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </select>
        </Label>
        <fieldset className="flex flex-wrap gap-3 rounded border border-border p-3">
          <legend className="px-1 text-sm font-semibold">Atendimento em</legend>
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((dia, i) => (
            <Label className="flex gap-1" key={dia}>
              <Checkbox
                checked={selecionados.dias?.includes(i)}
                onCheckedChange={(marcado) =>
                  form.setValue(
                    "dias",
                    marcado
                      ? [...(selecionados.dias ?? []), i]
                      : (selecionados.dias ?? []).filter((n) => n !== i),
                  )
                }
              />
              {dia}
            </Label>
          ))}
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label className="grid gap-1">
            Horário inicial
            <Input type="time" {...form.register("horarioInicial")} />
          </Label>
          <Label className="grid gap-1">
            Horário final
            <Input placeholder="HH:mm" {...form.register("horarioFinal")} />
          </Label>
          <Label className="grid gap-1">
            Início do intervalo
            <Input
              type="time"
              value={selecionados.horarioInicioIntervalo ?? ""}
              onChange={(e) =>
                form.setValue("horarioInicioIntervalo", e.target.value || null)
              }
            />
          </Label>
          <Label className="grid gap-1">
            Fim do intervalo
            <Input
              type="time"
              value={selecionados.horarioFimIntervalo ?? ""}
              onChange={(e) =>
                form.setValue("horarioFimIntervalo", e.target.value || null)
              }
            />
          </Label>
          <Label className="grid gap-1">
            Duração (minutos)
            <Input
              type="number"
              min={5}
              {...form.register("duracao", { valueAsNumber: true })}
            />
          </Label>
          <Label className="grid gap-1">
            Cor
            <Input type="color" {...form.register("cor")} />
          </Label>
        </div>
        <Label className="flex gap-2">
          <Checkbox
            checked={selecionados.aceitaAgendamentoOnline}
            onCheckedChange={(valor) =>
              form.setValue("aceitaAgendamentoOnline", valor === true)
            }
          />
          Aceita atendimento online
        </Label>
        <Label className="flex gap-2">
          <Checkbox
            checked={selecionados.permiteChoqueHorario}
            onCheckedChange={(valor) =>
              form.setValue("permiteChoqueHorario", valor === true)
            }
          />
          Permite choque de horário
        </Label>
        <fieldset className="grid gap-2 rounded border border-border p-3">
          <legend className="px-1 text-sm font-semibold">
            Profissionais relacionados
          </legend>
          {dados.profissionais
            ?.filter((p) => p.id !== selecionados.profissionalId)
            .map((p) => (
              <div key={p.id} className="grid gap-2">
                <Label className="flex gap-2">
                  <Checkbox
                    checked={selecionados.relacionados?.includes(p.id)}
                    onCheckedChange={(marcado) =>
                      alternarRelacionado(p.id, marcado === true)
                    }
                  />
                  {p.nome}
                </Label>
                {selecionados.relacionados?.includes(p.id) && (
                  <Label className="ml-6 flex gap-2">
                    <Checkbox
                      aria-label={`Pode manipular atendimentos · ${p.nome}`}
                      checked={selecionados.relacionadosComAtendimento?.includes(
                        p.id,
                      )}
                      onCheckedChange={(marcado) => {
                        const atuais =
                          form.getValues("relacionadosComAtendimento") ?? [];
                        form.setValue(
                          "relacionadosComAtendimento",
                          marcado === true
                            ? [...atuais, p.id]
                            : atuais.filter((id) => id !== p.id),
                        );
                      }}
                    />
                    Pode manipular atendimentos
                  </Label>
                )}
              </div>
            ))}
        </fieldset>
      </fieldset>
      {Object.keys(form.formState.errors).length > 0 && (
        <p role="alert" className="text-destructive">
          Revise o nome, profissional e horários da agenda.
        </p>
      )}
      {!desabilitado && (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}

function FormEstado({
  linha,
  salvar,
  desabilitado,
}: {
  linha: Linha;
  salvar: (valor: z.input<typeof cadastroEstadoAgenda>) => Promise<void>;
  desabilitado: boolean;
}) {
  const form = useForm<z.input<typeof cadastroEstadoAgenda>>({
    resolver: resolverAgenda(cadastroEstadoAgenda),
    defaultValues: {
      nome: linha.nome,
      cor: linha.cor ?? "#1686a7",
      inicial: Boolean(linha.inicial),
      final: Boolean(linha.final),
    },
  });
  const campos = useWatch({ control: form.control });
  return (
    <form
      onSubmit={form.handleSubmit(salvar)}
      className="space-y-3 pt-4"
      noValidate
    >
      <fieldset disabled={desabilitado} className="space-y-3">
        <Label className="grid gap-1">
          Nome
          <Input {...form.register("nome")} />
        </Label>
        <Label className="grid gap-1">
          Cor
          <Input type="color" {...form.register("cor")} />
        </Label>
        <Label className="flex gap-2">
          <Checkbox
            checked={campos.inicial}
            onCheckedChange={(v) => form.setValue("inicial", v === true)}
          />
          Estado inicial
        </Label>
        <Label className="flex gap-2">
          <Checkbox
            checked={campos.final}
            onCheckedChange={(v) => form.setValue("final", v === true)}
          />
          Estado final
        </Label>
      </fieldset>
      {form.formState.errors.nome && (
        <p role="alert" className="text-destructive">
          Informe o nome do estado.
        </p>
      )}
      {!desabilitado && (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}

function FormTipo({
  linha,
  salvar,
  desabilitado,
}: {
  linha?: Linha;
  salvar: (valor: z.input<typeof cadastroTipoCompromisso>) => Promise<void>;
  desabilitado: boolean;
}) {
  const form = useForm<z.input<typeof cadastroTipoCompromisso>>({
    resolver: resolverAgenda(cadastroTipoCompromisso),
    defaultValues: { nome: linha?.nome ?? "" },
  });
  return (
    <form
      onSubmit={form.handleSubmit(salvar)}
      className="space-y-3 pt-4"
      noValidate
    >
      <Label className="grid gap-1">
        Nome
        <Input readOnly={desabilitado} {...form.register("nome")} />
      </Label>
      {form.formState.errors.nome && (
        <p role="alert" className="text-destructive">
          Informe o nome do tipo.
        </p>
      )}
      {!desabilitado && (
        <div className="flex justify-end">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Salvar
          </Button>
        </div>
      )}
    </form>
  );
}

export function ConfiguracaoAgenda({
  recurso,
  titulo,
  acoes,
}: {
  recurso: RecursoConfiguracao;
  titulo: string;
  acoes: Acoes;
}) {
  const [versao, setVersao] = useState(0);
  const [selecionada, setSelecionada] = useState<Linha | "nova">();
  const [consulta, setConsulta] = useEstadoListagem<TableQuery>("consulta", {
    page: 1,
    pageSize: 20,
  });
  const [busca, setBusca] = useEstadoListagem("busca", "", true);
  const [erro, setErro] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [pendente, setPendente] = useState(false);
  const dados = useAgenda<OpcoesConfig>(recurso, versao);
  const linha = selecionada === "nova" ? undefined : selecionada;
  function abrir(item: Linha | "nova") {
    setSelecionada(item);
    setErro("");
    setConfirmar(false);
  }
  function atualizado() {
    setSelecionada(undefined);
    setVersao((n) => n + 1);
    setConsulta((q) => ({ ...q, page: 1 }));
  }
  async function salvar(valor: object) {
    setErro("");
    try {
      await postAgenda(recurso + (linha ? "/" + linha.id : ""), valor);
      atualizado();
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
    }
  }
  const colunas: ColunaDef<Linha>[] = [
    {
      id: "nome",
      header: "Nome",
      accessorKey: "nome",
      identificadora: true,
      filtro: { tipo: "texto" },
      cell: ({ row }) =>
        row.original.cor ? (
          <StatusBadge label={row.original.nome} cor={row.original.cor} />
        ) : (
          row.original.nome
        ),
    },
    ...(recurso === "agendas"
      ? [
          {
            id: "horarioInicial",
            header: "Início",
            accessorKey: "horarioInicial",
            filtro: { tipo: "hora" as const },
          },
          {
            id: "horarioFinal",
            header: "Fim",
            accessorKey: "horarioFinal",
            filtro: { tipo: "hora" as const },
          },
          {
            id: "duracao",
            header: "Duração (min)",
            accessorKey: "duracao",
            numerica: true,
            filtro: { tipo: "identificador" as const },
          },
        ]
      : []),
    ...(recurso === "estados"
      ? [
          {
            id: "codigo",
            header: "Código",
            accessorKey: "codigo",
            filtro: { tipo: "texto" as const },
          },
          ...(["inicial", "final"] as const).map((campo): ColunaDef<Linha> => ({
            id: campo,
            header: campo === "inicial" ? "Inicial" : "Final",
            accessorKey: campo,
            cell: ({ row }) => (row.original[campo] ? "Sim" : "Não"),
            filtro: {
              tipo: "opcoes",
              opcoes: [
                { valor: "true", rotulo: "Sim" },
                { valor: "false", rotulo: "Não" },
              ],
            },
          })),
        ]
      : []),
    {
      id: "acoes",
      header: "Ações",
      enableSorting: false,
      cell: ({ row }) => (
        <Button
          size="icon"
          variant="ghost"
          aria-label={"Visualizar " + row.original.nome}
          onClick={() => abrir(row.original)}
        >
          <Eye aria-hidden />
        </Button>
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title={titulo}
        actions={
          acoes.criar &&
          recurso !== "estados" && (
            <Button onClick={() => abrir("nova")}>
              <Plus aria-hidden /> Cadastrar
            </Button>
          )
        }
      />
      <EstadoAgenda consulta={dados}>
        {(d) => {
          const texto = (v: string) =>
            v
              .normalize("NFD")
              .replace(/\p{Diacritic}/gu, "")
              .toLocaleLowerCase("pt-BR");
          const lista = d.itens.filter((item) =>
            texto(item.nome).includes(texto(busca)),
          );
          return (
            <>
              <ConfigurableTable
                consultaInicial={consulta}
                listKey={"agenda.config." + recurso}
                columns={colunas}
                ariaLabel={titulo}
                getRowId={(r) => r.id}
                loading={dados.carregando}
                data={consultarTabelaLocal(lista, colunas, consulta)}
                onChange={setConsulta}
                toolbar={
                  <Label className="grid max-w-80 gap-1">
                    Buscar por nome
                    <Input
                      type="search"
                      value={busca}
                      onChange={(e) => {
                        setBusca(e.target.value);
                        setConsulta((q) => ({ ...q, page: 1 }));
                      }}
                    />
                  </Label>
                }
              />
              <Sheet
                open={Boolean(selecionada)}
                onOpenChange={(aberto) => {
                  if (!aberto) setSelecionada(undefined);
                }}
              >
                {selecionada && (
                  <SheetContent className="w-full sm:w-[min(96vw,38rem)]">
                    <SheetHeader>
                      <SheetTitle>
                        {linha ? linha.nome : "Cadastrar"}
                      </SheetTitle>
                      <SheetDescription>{titulo}</SheetDescription>
                    </SheetHeader>
                    {recurso === "agendas" && (
                      <FormAgenda
                        linha={linha}
                        dados={d}
                        salvar={salvar}
                        desabilitado={Boolean(linha) && !acoes.editar}
                      />
                    )}
                    {recurso === "estados" && linha && (
                      <FormEstado
                        linha={linha}
                        salvar={salvar}
                        desabilitado={!acoes.editar}
                      />
                    )}
                    {recurso === "tipos" && (
                      <FormTipo
                        linha={linha}
                        salvar={salvar}
                        desabilitado={Boolean(linha) && !acoes.editar}
                      />
                    )}
                    {erro && (
                      <p role="alert" className="mt-2 text-destructive">
                        {erro}
                      </p>
                    )}
                    {linha && acoes.excluir && recurso !== "estados" && (
                      <Button
                        className="mt-3"
                        variant="outline"
                        disabled={pendente}
                        onClick={async () => {
                          if (!confirmar) {
                            setConfirmar(true);
                            return;
                          }
                          setPendente(true);
                          setErro("");
                          try {
                            await postAgenda(
                              recurso + "/" + linha.id + "/excluir",
                              {},
                            );
                            atualizado();
                          } catch (falha) {
                            setErro(
                              falha instanceof Error
                                ? falha.message
                                : "Não foi possível inativar.",
                            );
                          } finally {
                            setPendente(false);
                          }
                        }}
                      >
                        {confirmar ? "Confirmar inativação" : "Inativar"}
                      </Button>
                    )}
                  </SheetContent>
                )}
              </Sheet>
            </>
          );
        }}
      </EstadoAgenda>
    </PageContainer>
  );
}
