"use client";

import {
  combinarDataHoraSP,
  dataISOEmSP,
  horaEmSP,
} from "@curciol/shared/datas";
import {
  alterarStatusTarefaSchema,
  comentarioTarefaSchema,
  horasTarefaSchema,
} from "@curciol/shared/tarefas";
import {
  Button,
  EmptyState,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@curciol/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Controller, useFormContext } from "react-hook-form";
import {
  Campo,
  dataVisivel,
  Dados,
  EstadoConsulta,
  Formulario,
  Painel,
  usarAcao,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  apiTarefas,
  DialogoTarefa,
  enviarTarefa,
  StatusDaTarefa,
  usarMudancaStatus,
  type FichaTarefa,
  type OpcoesTarefa,
} from "./comum";
import { FormularioTarefa } from "./formulario";

function dataHoraVisivel(valor?: string | null) {
  return valor ? dataVisivel(valor) + " " + horaEmSP(new Date(valor)) : "—";
}

function DataHora({ nome, rotulo }: { nome: string; rotulo: string }) {
  const { control } = useFormContext();
  const id = useId();
  return (
    <Controller
      name={nome}
      control={control}
      render={({ field, fieldState }) => {
        const instante =
          typeof field.value === "string" && field.value
            ? new Date(field.value)
            : null;
        return (
          <div className="grid gap-2">
            <Label htmlFor={id}>{rotulo}</Label>
            <Input
              id={id}
              type="datetime-local"
              ref={field.ref}
              onBlur={field.onBlur}
              aria-invalid={Boolean(fieldState.error)}
              aria-describedby={fieldState.error ? id + "-erro" : undefined}
              value={
                instante ? dataISOEmSP(instante) + "T" + horaEmSP(instante) : ""
              }
              onChange={(e) => {
                const [dia, hora] = e.target.value.split("T");
                field.onChange(
                  dia && hora
                    ? combinarDataHoraSP(dia, hora).toISOString()
                    : undefined,
                );
              }}
            />
            {fieldState.error && (
              <p id={id + "-erro"} className="text-xs text-destructive">
                {fieldState.error.message}
              </p>
            )}
          </div>
        );
      }}
    />
  );
}

export function DetalheTarefa({ id, criar }: { id: string; criar: boolean }) {
  const [versao, atualizar] = usarVersao();
  const consulta = usarDados<FichaTarefa>(apiTarefas + id, versao);
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {(ficha) => <Ficha ficha={ficha} criar={criar} atualizar={atualizar} />}
    </EstadoConsulta>
  );
}

function Resumo({ ficha }: { ficha: FichaTarefa }) {
  const { tarefa, status } = ficha;
  return (
    <div className="grid gap-3">
      <StatusDaTarefa status={status} alerta={ficha.alertaPrazo} />
      <Dados
        campos={[
          ["Disponibilização", dataHoraVisivel(tarefa.dataDisponibilizacao)],
          ["Disponibilizado por", ficha.nomesUsuarios[tarefa.criadoPor ?? ""]],
          ["Destinatário", ficha.nomesUsuarios[tarefa.usuarioDestinatarioId]],
          ["Atualizado em", dataHoraVisivel(tarefa.atualizadoEm)],
          ["Atualizado por", ficha.nomesUsuarios[tarefa.atualizadoPor ?? ""]],
          ["Prazo de validação", dataVisivel(tarefa.prazoValidacao)],
          ["Prazo de entrega", dataVisivel(tarefa.prazoEntrega)],
          ["Data de entrega", dataHoraVisivel(tarefa.dataEntrega)],
          ["Prazo processual", tarefa.prazoProcessual ? "Sim" : "Não"],
          ["Arquivo", tarefa.arquivado ? "Arquivada" : "Ativa"],
          ["Observação", tarefa.observacao],
          [
            "Processo",
            ficha.publicacao?.numeroProcesso ?? ficha.numeroProcesso,
          ],
          ["Processo principal", ficha.publicacao?.numeroProcessoPrincipal],
          ["Jornal", ficha.publicacao?.jornal],
          [
            "Disponibilização da publicação",
            dataVisivel(ficha.publicacao?.dataDisponibilizacao),
          ],
          [
            "Tratamento da publicação",
            dataHoraVisivel(ficha.publicacao?.dataTratamento),
          ],
          ["Clientes", ficha.clientes.map(({ nome }) => nome).join(", ")],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {tarefa.publicacaoId && (
          <Button asChild variant="outline">
            <Link
              href={"/processos/publicacoes?publicacao=" + tarefa.publicacaoId}
            >
              Ver publicação
            </Link>
          </Button>
        )}
        {(tarefa.processoId || ficha.publicacao?.processoId) && (
          <Button asChild variant="outline">
            <Link
              href={
                "/processos?processo=" +
                (tarefa.processoId || ficha.publicacao?.processoId)
              }
            >
              Ver processo
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

function Pai({ id }: { id: string }) {
  const [versao, atualizar] = usarVersao();
  const consulta = usarDados<FichaTarefa>(apiTarefas + id, versao);
  return (
    <EstadoConsulta consulta={consulta} carregar={atualizar}>
      {(pai) => (
        <div className="grid gap-3">
          <Link
            className="font-semibold text-primary-action underline"
            href={"/tarefas/" + id}
          >
            #{id} {pai.tarefa.titulo}
          </Link>
          <Resumo ficha={pai} />
        </div>
      )}
    </EstadoConsulta>
  );
}

function Ficha({
  ficha,
  criar,
  atualizar,
}: {
  ficha: FichaTarefa;
  criar: boolean;
  atualizar: () => void;
}) {
  const { tarefa, status, tarefaPrincipalId, nomesUsuarios } = ficha;
  const [painel, abrir] = useState<
    "editar" | "subtarefa" | "status" | "comentario" | "horas" | "excluir"
  >();
  const fechar = () => abrir(undefined);
  const router = useRouter();
  const [versaoOpcoes, recarregarOpcoes] = usarVersao();
  const opcoes = usarDados<OpcoesTarefa>(
    painel === "status" ? apiTarefas + "opcoes" : undefined,
    versaoOpcoes,
  );
  const acao = usarAcao();
  const statusTarefa = usarMudancaStatus(atualizar);
  const permissao = ficha.podeEditar;
  function arquivo(arquivar: boolean) {
    void acao.executar(async () => {
      await enviarTarefa(tarefa.id + "/arquivo", { arquivar });
      atualizar();
    });
  }
  return (
    <div className="grid gap-4">
      <section
        className="grid gap-3 rounded-lg border border-border bg-card p-4"
        aria-label="Dados da tarefa"
      >
        <p className="font-mono text-xs text-muted-foreground">#{tarefa.id}</p>
        <h2 className="text-xl font-semibold">{tarefa.titulo}</h2>
        <Resumo ficha={ficha} />
        <div className="flex flex-wrap gap-2">
          {permissao && (
            <Button variant="outline" onClick={() => abrir("editar")}>
              Editar
            </Button>
          )}
          {criar && (
            <Button variant="outline" onClick={() => abrir("subtarefa")}>
              Adicionar subtarefa
            </Button>
          )}
          {permissao && !tarefa.arquivado && !status.cancelado && (
            <Button variant="outline" onClick={() => abrir("status")}>
              Alterar status
            </Button>
          )}
          {permissao &&
            !status.cancelado &&
            (tarefa.arquivado || status.fim) && (
              <Button
                variant="outline"
                disabled={acao.ocupado}
                onClick={() => arquivo(!tarefa.arquivado)}
              >
                {tarefa.arquivado ? "Desarquivar" : "Arquivar"}
              </Button>
            )}
          {permissao && (
            <Button variant="destructive" onClick={() => abrir("excluir")}>
              Excluir
            </Button>
          )}
        </div>
        {acao.feedback}
      </section>
      <Tabs defaultValue="movimentacoes">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="movimentacoes">Movimentações</TabsTrigger>
          <TabsTrigger value="horas">Horas trabalhadas</TabsTrigger>
          <TabsTrigger value="subtarefas">Subtarefas</TabsTrigger>
          <TabsTrigger value="comentarios">Comentários</TabsTrigger>
          <TabsTrigger value="principal">Principal</TabsTrigger>
        </TabsList>
        <TabsContent value="movimentacoes">
          {ficha.movimentacoes.length ? (
            <ul className="grid gap-1">
              {[...ficha.movimentacoes].reverse().map((item) => (
                <li
                  key={item.id}
                  className="rounded-md border border-border bg-card p-3 text-sm"
                >
                  <p>{item.descricao}</p>
                  <p className="text-xs text-muted-foreground">
                    {dataHoraVisivel(item.dataMovimentacao)} ·{" "}
                    {nomesUsuarios[item.criadoPor ?? ""] ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhuma movimentação" />
          )}
        </TabsContent>
        <TabsContent value="horas">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => abrir("horas")}>
              Adicionar horas
            </Button>
            <p className="text-sm">
              Total <span className="font-mono">{ficha.totalHoras}</span>
            </p>
          </div>
          {ficha.horas.length ? (
            <ul className="grid gap-1">
              {[...ficha.horas].reverse().map((item) => (
                <li
                  key={item.id}
                  className="rounded-md border border-border bg-card p-3 text-sm"
                >
                  <p>
                    {dataHoraVisivel(item.dataInicio)} até{" "}
                    {item.dataFim ? dataHoraVisivel(item.dataFim) : "em aberto"}
                  </p>
                  <p>{item.observacao}</p>
                  <p className="text-xs text-muted-foreground">
                    {nomesUsuarios[item.criadoPor ?? ""] ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhuma hora registrada" />
          )}
        </TabsContent>
        <TabsContent value="subtarefas">
          <div className="grid gap-3">
            {tarefaPrincipalId && (
              <Link
                className="text-primary-action underline"
                href={"/tarefas/" + tarefaPrincipalId}
              >
                Tarefa principal #{tarefaPrincipalId}
              </Link>
            )}
            {ficha.subtarefas.itens.length ? (
              <ul className="grid gap-1">
                {ficha.subtarefas.itens.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap justify-between gap-2 rounded-md border border-border bg-card p-3 text-sm"
                  >
                    <Link
                      className="text-primary-action underline"
                      href={"/tarefas/" + item.id}
                    >
                      #{item.id} {item.titulo}
                    </Link>
                    <span>{item.status}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nenhuma subtarefa" />
            )}
          </div>
        </TabsContent>
        <TabsContent value="comentarios">
          <Button
            className="mb-3"
            variant="outline"
            onClick={() => abrir("comentario")}
          >
            Adicionar comentário
          </Button>
          {ficha.comentarios.length ? (
            <ul className="grid gap-1">
              {[...ficha.comentarios].reverse().map((item) => (
                <li
                  key={item.id}
                  className="rounded-md border border-border bg-card p-3 text-sm"
                >
                  <p className="wrap-anywhere whitespace-pre-wrap">
                    {item.texto}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {dataHoraVisivel(item.criadoEm)} ·{" "}
                    {nomesUsuarios[item.criadoPor ?? ""] ?? "—"}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nenhum comentário" />
          )}
        </TabsContent>
        <TabsContent value="principal">
          {tarefaPrincipalId ? (
            <Pai id={tarefaPrincipalId} />
          ) : (
            <EmptyState title="Esta tarefa não tem tarefa principal" />
          )}
        </TabsContent>
      </Tabs>
      {(painel === "editar" || painel === "subtarefa") && (
        <Painel
          aberto
          fechar={fechar}
          titulo={painel === "editar" ? "Editar tarefa" : "Adicionar subtarefa"}
          descricao={tarefa.titulo}
        >
          <FormularioTarefa
            ficha={painel === "editar" ? ficha : undefined}
            origem={
              painel === "subtarefa"
                ? {
                    tarefaPrincipalId: tarefa.id,
                    prazoEntrega: tarefa.prazoEntrega,
                  }
                : undefined
            }
            salvo={() => {
              atualizar();
              fechar();
            }}
            fechar={fechar}
          />
        </Painel>
      )}
      {painel === "status" && (
        <DialogoTarefa
          titulo="Alterar status"
          descricao={tarefa.titulo}
          fechar={fechar}
        >
          <EstadoConsulta consulta={opcoes} carregar={recarregarOpcoes}>
            {(dados) => (
              <Formulario
                esquema={alterarStatusTarefaSchema}
                inicial={{ statusId: status.id }}
                salvar={async ({ statusId }) => {
                  await statusTarefa.mover(tarefa.id, String(statusId));
                  fechar();
                }}
              >
                <Campo
                  nome="statusId"
                  rotulo="Status"
                  opcoes={dados.colunas}
                  obrigatorio
                />
              </Formulario>
            )}
          </EstadoConsulta>
        </DialogoTarefa>
      )}
      {(painel === "horas" || painel === "comentario") && (
        <DialogoTarefa
          titulo={
            painel === "horas" ? "Adicionar horas" : "Adicionar comentário"
          }
          descricao={tarefa.titulo}
          fechar={fechar}
        >
          {painel === "horas" ? (
            <Formulario
              esquema={horasTarefaSchema}
              salvar={async (dados) => {
                await enviarTarefa(tarefa.id + "/horas", dados);
                fechar();
                atualizar();
              }}
            >
              <DataHora nome="inicio" rotulo="Início" />
              <DataHora nome="fim" rotulo="Fim" />
              <Campo nome="observacao" rotulo="Observação" tipo="multilinha" />
            </Formulario>
          ) : (
            <Formulario
              esquema={comentarioTarefaSchema}
              salvar={async (dados) => {
                await enviarTarefa(tarefa.id + "/comentario", dados);
                fechar();
                atualizar();
              }}
            >
              <Campo
                nome="texto"
                rotulo="Comentário"
                tipo="multilinha"
                obrigatorio
              />
            </Formulario>
          )}
        </DialogoTarefa>
      )}
      {painel === "excluir" && (
        <DialogoTarefa
          titulo="Excluir tarefa"
          descricao={"Confirme a exclusão de " + tarefa.titulo + "."}
          fechar={fechar}
        >
          {acao.feedback}
          <Button
            variant="destructive"
            disabled={acao.ocupado}
            onClick={() =>
              void acao.executar(async () => {
                await enviarTarefa(tarefa.id + "/excluir");
                router.push("/tarefas/lista");
              })
            }
          >
            Confirmar exclusão
          </Button>
        </DialogoTarefa>
      )}
      {statusTarefa.confirmacao}
    </div>
  );
}
