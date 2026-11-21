import {
  adicionarMeses,
  combinarDataHoraSP,
  dataISOEmSP,
  diaDaSemanaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { ErroNegocio } from "@curciol/shared/erros";

export type RepeticaoAgenda = {
  tipo: "TD" | "TDU" | "S" | "M" | "A";
  ate?: string;
  quantidade?: number;
};

function primeiroDoMes(dia: string) {
  return dia.slice(0, 7) + "-01";
}

function somar(dia: string, dias: number) {
  return dataISOEmSP(somarDiasEmSP(dia, dias));
}

function dataMensal(dia: string, passo: number) {
  const primeiro = adicionarMeses(primeiroDoMes(dia), passo);
  const ultimaOcorrencia = somar(dia, 7).slice(0, 7) !== dia.slice(0, 7);
  const semana = diaDaSemanaEmSP(dia).numero;
  if (ultimaOcorrencia) {
    const ultimo = somar(adicionarMeses(primeiro, 1), -1);
    return somar(ultimo, -((diaDaSemanaEmSP(ultimo).numero - semana + 7) % 7));
  }
  const deslocamento = (semana - diaDaSemanaEmSP(primeiro).numero + 7) % 7;
  const ordinal = Math.floor((Number(dia.slice(8)) - 1) / 7);
  return somar(primeiro, deslocamento + 7 * ordinal);
}

export function datasDaRepeticao(dia: string, repeticao?: RepeticaoAgenda) {
  if (!repeticao) return [];
  const { ate, quantidade, tipo } = repeticao;
  if ((ate === undefined) === (quantidade === undefined)) {
    throw new ErroNegocio("repeticao_limite", "Informe uma data de limite ou uma quantidade de repetições.", 422);
  }
  if (quantidade !== undefined && (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 2000)) {
    throw new ErroNegocio("repeticao_quantidade", "Informe de 1 a 2000 repetições.", 422);
  }
  if (ate !== undefined) {
    try {
      combinarDataHoraSP(ate, "00:00");
    } catch (erro) {
      if (!(erro instanceof RangeError)) throw erro;
      throw new ErroNegocio("repeticao_data", "Informe uma data de limite válida.", 422);
    }
    if (ate <= dia)
      throw new ErroNegocio("repeticao_data", "O limite de repetições deve ser maior que a data do agendamento.", 422);
  }

  const datas: string[] = [];
  for (let passo = 1; quantidade === undefined || datas.length < quantidade; passo++) {
    let data: string;
    switch (tipo) {
      case "A": data = adicionarMeses(dia, passo * 12); break;
      case "M": data = dataMensal(dia, passo); break;
      case "S": data = somar(dia, passo * 7); break;
      default: data = somar(dia, passo);
    }
    if (ate && data > ate) return datas;
    if (tipo === "TDU") {
      const semana = diaDaSemanaEmSP(data).numero;
      if (semana === 0 || semana === 6) continue;
    }
    datas.push(data);
  }
  return datas;
}
