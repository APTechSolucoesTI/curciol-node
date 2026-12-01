// PENDENCIA PEND-094: liberar somente a consulta associada aos controllers confirmados.
export const programasLegados: Readonly<
  Record<string, readonly [string, string, string]>
> = {
  ClienteList: ["pessoas.clientes", "Clientes", "pessoas"],
  ParceirosHeaderList: ["pessoas.parceiros", "Parceiros", "pessoas"],
  RepresentantesLegaisList: [
    "pessoas.representantes",
    "Representantes Legais",
    "pessoas",
  ],
  ContraparteList: ["pessoas.contraparte", "Parte Contrária", "pessoas"],
  ProfissionalList: ["pessoas.profissionais", "Profissionais", "pessoas"],
  FornecedorList: ["pessoas.fornecedores", "Fornecedores", "pessoas"],
  ProcessoList: ["processos", "Processos", "processos"],
  ContratoList: ["contratos", "Contratos", "contratos"],
  AgendaAgendamentoList: ["agendamentos", "Agendamentos", "agendamentos"],
  AtendimentoList: ["atendimento", "Atendimentos", "atendimento"],
  ContaReceberList: [
    "financeiro.contas_receber",
    "Contas a receber",
    "financeiro",
  ],
  ContaPagarList: ["financeiro.contas_pagar", "Contas a pagar", "financeiro"],
  ExtratoList: ["financeiro.extrato", "Extrato", "financeiro"],
  TarefaList: ["tarefas", "Tarefas", "tarefas"],
};
