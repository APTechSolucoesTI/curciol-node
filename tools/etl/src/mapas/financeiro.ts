import type { EntradaMapa } from "./tipos.ts";

export const financeiro = {
  tipo_conta: [
    [1n, "Receber", "receber"],
    [2n, "Pagar", "pagar"],
    [3n, ["Ambos", "Receber e pagar"], "ambos"],
  ],
  tipo_conta_caixa: [
    [1n, "Banco", "banco"],
    [2n, "Dinheiro", "dinheiro"],
  ],
  tipo_extrato: [
    [1n, ["Receber", "Recebimento"], "receber"],
    [2n, ["Pagar", "Pagamento"], "pagar"],
    [3n, "Transferência", "transferencia"],
    [4n, "Entrada", "entrada"],
    [5n, "Saída", "saida"],
  ],
  tipo_pagamento: [
    [1n, "PIX", "pix"],
    [2n, "Boleto", "boleto"],
    [3n, "Dinheiro", "dinheiro"],
    [4n, "Crédito", "credito"],
    [5n, "Débito", "debito"],
    [6n, "Cheque", "cheque"],
    [7n, "Transferência", "transferencia"],
  ],
  tipo_documento_financeiro: [
    [1n, "Atendimento", "ATD"],
    [2n, "Contrato", "CTR"],
    [3n, "Nota", "NOT"],
    [4n, "Manual", "MAN"],
    [5n, "Recibo", "REC"],
    [6n, "Processo", "PRC"],
    [7n, "Custas", "CUS"],
    [8n, "Repasse", "RPS"],
    [null, ["Repasse Colaborador", "Repasse a colaborador"], "REP"],
  ],
  tipo_doc_financeiro_padrao: [
    [1n, "Nenhum", "nenhum"],
    [2n, "Manual", "manual"],
    [3n, "Atendimento", "atendimento"],
    [4n, "Contrato", "contrato"],
    [5n, "Processo", "processo"],
  ],
  categoria_conta: [
    [1n, "Receita de serviços", "receita-servicos"],
    [null, "Recebimentos de agendamentos", "recebimentos-agendamentos"],
    [
      null,
      "Despesas com pessoal - advogados associados",
      "repasses-colaboradores",
    ],
  ],
  status_contrato_pagamento: [
    [1n, ["Em aberto", "Aberto"], "aberto"],
    [2n, "Gerado com saldo", "gerado_com_saldo"],
    [3n, "Gerado", "gerado"],
  ],
  tipos_requisicao_pagamento: [
    [2n, "RPV", "RPV"],
    [3n, "Precatório", "PRECATORIO"],
    [null, "MLE", "MLE"],
  ],
  status_requisicao_pagamento: [
    [5n, "Depositado", "DEPOSITADO"],
    [null, ["Quitado", "Quitada"], "QUITADO"],
    [null, "Cadastrado", "CADASTRADO"],
    [null, "Rascunho", "RASCUNHO"],
  ],
} satisfies Record<string, readonly EntradaMapa[]>;
