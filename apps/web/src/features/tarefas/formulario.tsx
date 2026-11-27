"use client";

import { dadosTarefaSchema, novaTarefaSchema } from "@curciol/shared/tarefas";
import { Button, EmptyState } from "@curciol/ui";
import {
  Campo,
  EstadoConsulta,
  Formulario,
  usarDados,
  usarVersao,
} from "../processos/comum";
import {
  apiTarefas,
  enviarTarefa,
  type FichaTarefa,
  type OpcoesTarefa,
} from "./comum";

type Origem = {
  publicacaoId?: string;
  andamentoId?: string;
  processoId?: string;
  tarefaPrincipalId?: string;
  titulo?: string;
  prazoEntrega?: string;
};

export function FormularioTarefa({
  ficha,
  origem,
  salvo,
  fechar,
}: {
  ficha?: FichaTarefa;
  origem?: Origem;
  salvo: (id: string) => void;
  fechar?: () => void;
}) {
  const [versao, atualizar] = usarVersao();
  const opcoes = usarDados<OpcoesTarefa>(apiTarefas + "opcoes", versao);
  const tarefa = ficha?.tarefa;
  const inicial = tarefa
    ? {
        titulo: tarefa.titulo,
        usuarioDestinatarioId: tarefa.usuarioDestinatarioId,
        prazoEntrega: tarefa.prazoEntrega,
        prazoValidacao: tarefa.prazoValidacao,
        prazoProcessual: tarefa.prazoProcessual,
        observacao: tarefa.observacao,
        clienteIds: ficha.clientes.map(({ id }) => id),
      }
    : { prazoProcessual: true, ...origem };
  return (
    <EstadoConsulta consulta={opcoes} carregar={atualizar}>
      {(dados) =>
        !tarefa && !dados.colunas.some((status) => status.inicial) ? (
          <EmptyState title="Configure o status inicial das tarefas" />
        ) : (
          <div className="grid gap-4">
            <Formulario
              esquema={tarefa ? dadosTarefaSchema : novaTarefaSchema}
              inicial={inicial}
              salvar={async (valores) => {
                const resultado = await enviarTarefa<{ id: string }>(
                  tarefa ? tarefa.id + "/editar" : "",
                  valores,
                );
                salvo(resultado.id);
              }}
            >
              <Campo nome="titulo" rotulo="Título da tarefa" obrigatorio />
              <Campo
                nome="usuarioDestinatarioId"
                rotulo="Destinatário"
                opcoes={dados.destinatarios}
                obrigatorio
              />
              {!tarefa && (
                <>
                  {origem?.publicacaoId || origem?.tarefaPrincipalId ? (
                    <Campo nome="publicacaoId" oculto />
                  ) : (
                    <Campo
                      nome="publicacaoId"
                      rotulo="Publicação"
                      url={apiTarefas + "vinculos?tipo=publicacao"}
                      buscar
                    />
                  )}
                  {origem?.andamentoId || origem?.processoId ? (
                    <Campo nome="processoId" oculto />
                  ) : (
                    <Campo
                      nome="processoId"
                      rotulo="Processo"
                      url={apiTarefas + "vinculos?tipo=processo"}
                      buscar
                    />
                  )}
                  {origem?.andamentoId && <Campo nome="andamentoId" oculto />}
                  {origem?.tarefaPrincipalId && (
                    <Campo nome="tarefaPrincipalId" oculto />
                  )}
                </>
              )}
              <Campo
                nome="clienteIds"
                rotulo="Clientes"
                url={apiTarefas + "vinculos?tipo=cliente"}
                buscar
                multiplas
              />
              <Campo
                nome="prazoEntrega"
                rotulo="Prazo de entrega"
                tipo="data"
                obrigatorio
              />
              {dados.temDtvalidacao && (
                <Campo
                  nome="prazoValidacao"
                  rotulo="Prazo de validação"
                  tipo="data"
                  obrigatorio={dados.dtvalidacaoObrigatoria}
                />
              )}
              <Campo
                nome="prazoProcessual"
                rotulo="Prazo processual"
                tipo="marcacao"
              />
              <Campo nome="observacao" rotulo="Observação" tipo="multilinha" />
            </Formulario>
            {fechar && (
              <div>
                <Button variant="outline" onClick={fechar}>
                  Cancelar
                </Button>
              </div>
            )}
          </div>
        )
      }
    </EstadoConsulta>
  );
}
