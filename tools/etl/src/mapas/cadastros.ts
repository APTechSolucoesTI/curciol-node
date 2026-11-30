import type { EntradaMapa } from "./tipos.ts";

export const cadastros = {
  estado_agenda: [
    [1n, "Agendado", "agendado"],
    [2n, "Cancelado", "cancelado"],
    [3n, "Não compareceu", "nao_compareceu"],
    [4n, "Atendido", "atendido"],
    [5n, "Em atendimento", "em_atendimento"],
    [6n, "Confirmado", "confirmado"],
    [7n, ["Aguardando validação do escritório", "Aguardando validação"], null],
  ],
  grupo: [
    [1n, "Profissional", "profissional"],
    [2n, "Cliente", "cliente"],
    [3n, "Fornecedor", "fornecedor"],
    [4n, "Representante legal", "representante_legal"],
    [5n, ["Contraparte", "Entidade devedora"], "contraparte"],
    [6n, "Parceiro", "parceiro"],
  ],
  tipo_pessoa: [
    [1n, "Física", "PF"],
    [2n, "Jurídica", "PJ"],
  ],
  sexo: [
    [1n, "Não informado", "nao_informado"],
    [2n, "Masculino", "masculino"],
    [3n, "Feminino", "feminino"],
  ],
  tipo_processo: [
    [1n, "Judicial", "JUDICIAL"],
    [2n, "Extrajudicial", "EXTRAJUDICIAL"],
  ],
  tipo_profissional: [[1n, "Advogado", "advogado"]],
  publicacao_etapa: [
    [1n, null, "oculta"],
    [10n, null, "oculta"],
    [2n, null, "abertura"],
    [8n, null, "abertura"],
    [15n, null, "abertura"],
    [16n, null, "abertura"],
    [3n, "TESTE", "teste"],
  ],
  tipo_atendimento: [
    [1n, "Agendado", "AGENDADO"],
    [2n, "Avulso", "AVULSO"],
  ],
  tipo_compromisso: [
    [1n, "Reunião", "reuniao"],
    [2n, "Perícia", "pericia"],
    [3n, "Audiência", "audiencia"],
    [4n, "Outros", "outros"],
  ],
  classificacoes: [[1n, "Servidor público", "servidor-publico"]],
  modelo_doc_tipo_aplicacao: [
    [1n, "Financeiro", "financeiro"],
    [2n, "Atendimento", "atendimento"],
    [3n, "Contrato", "contrato"],
    [4n, "Processo", "processo"],
    [5n, "Gerar", "gerar"],
  ],
  tipo_prazo: [
    [1n, "Útil", "UTIL"],
    [2n, "Corrido", "CORRIDO"],
  ],
  contrato_pagamento_opcao: [[3n, null, "percentual"]],
  unidade_indexador: [
    [1n, "%", "percentual"],
    [2n, "x", "multiplicador"],
  ],
  contrato_status: [[1n, ["Aberto", "Em aberto"], "aberto"]],
  system_group: [
    [1n, "Admin", "admin"],
    [null, "Financeiro", "financeiro"],
    [null, "Configurações", "configuracoes"],
    [null, "Financeiro do agendamento", "financeiro_agendamento"],
  ],
} satisfies Record<string, readonly EntradaMapa[]>;
