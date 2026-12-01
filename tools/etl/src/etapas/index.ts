import { ErroEtl } from "../erro.ts";
import { lookups } from "./01-lookups.ts";
import { escritorioUsuarios } from "./02-escritorio-usuarios.ts";
import { pessoas } from "./03-pessoas.ts";
import { processosPublicacoes } from "./04-processos-publicacoes.ts";
import { contratos } from "./05-contratos.ts";
import { agendaAtendimento } from "./06-agenda-atendimento.ts";
import { financeiro } from "./07-financeiro.ts";
import { levantamentos } from "./08-levantamentos.ts";
import { comunicacao } from "./09-comunicacao.ts";
import { tarefas } from "./10-tarefas.ts";
import { arquivos } from "./11-arquivos.ts";
import type { Etapa } from "./tipos.ts";

export const etapas: readonly Etapa[] = [
  lookups,
  escritorioUsuarios,
  pessoas,
  processosPublicacoes,
  contratos,
  agendaAtendimento,
  financeiro,
  levantamentos,
  comunicacao,
  tarefas,
  arquivos,
];

export function selecionarEtapas(etapa?: string): readonly Etapa[] {
  if (!etapa) return etapas;
  const encontrada = etapas.find(
    ({ numero, nome }) => etapa === numero || etapa === nome,
  );
  if (!encontrada)
    throw new ErroEtl(
      "Etapa desconhecida. Selecione pelo número ou nome do domínio.",
    );
  return [encontrada];
}
