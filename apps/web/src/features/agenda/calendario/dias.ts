import {
  adicionarMeses,
  dataISOEmSP,
  diaDaSemanaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";

export type Visao = "dia" | "semana" | "mes";

export function diasDaGrade(data: string, visao: Visao) {
  if (visao === "dia") return [data];
  const ancora = visao === "mes" ? data.slice(0, 7) + "-01" : data;
  const inicio = dataISOEmSP(
    somarDiasEmSP(ancora, -diaDaSemanaEmSP(ancora).numero),
  );
  const fim = visao === "mes" ? adicionarMeses(ancora, 1) : ancora;
  const dias = [];
  for (let domingo = inicio; domingo < fim || !dias.length;) {
    for (let i = 0; i < 7; i++)
      dias.push(dataISOEmSP(somarDiasEmSP(domingo, i)));
    domingo = dataISOEmSP(somarDiasEmSP(domingo, 7));
  }
  return dias;
}

export function moverGrade(data: string, visao: Visao, sentido: -1 | 1) {
  return visao === "mes"
    ? adicionarMeses(data.slice(0, 7) + "-01", sentido)
    : dataISOEmSP(somarDiasEmSP(data, (visao === "semana" ? 7 : 1) * sentido));
}
