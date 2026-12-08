import {
  adicionarMeses,
  dataISOEmSP,
  diaDaSemanaEmSP,
  somarDiasEmSP,
} from "@curciol/shared/datas";
import { z } from "zod";

export type Visao = "dia" | "semana" | "mes" | "agenda";

const dataISO = z.iso.date();

export function converterDataDoFiltro(texto: string) {
  const formato = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!formato) return undefined;
  const [, dia, mes, ano] = formato;
  const data = dataISO.safeParse(`${ano}-${mes}-${dia}`);
  return data.success ? data.data : undefined;
}

export function diasDaGrade(data: string, visao: Visao) {
  if (visao === "dia") return [data];
  if (visao === "agenda")
    return Array.from({ length: 7 }, (_, i) =>
      dataISOEmSP(somarDiasEmSP(data, i)),
    );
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
    : dataISOEmSP(somarDiasEmSP(data, (visao === "dia" ? 1 : 7) * sentido));
}

export function periodoDaGrade(
  data: string,
  visao: Visao,
  { inicio, fim }: { inicio?: string; fim?: string },
): { dias: string[]; visao: Visao; erro?: string } {
  const padrao = { dias: diasDaGrade(data, visao), visao };
  if (!inicio || !fim) return padrao;
  if (fim < inicio || fim > dataISOEmSP(somarDiasEmSP(inicio, 41)))
    return { ...padrao, erro: "Informe um período válido de até 42 dias." };
  const dias = [];
  for (let dia = inicio; dia <= fim; dia = dataISOEmSP(somarDiasEmSP(dia, 1)))
    dias.push(dia);
  const modo =
    visao === "agenda"
      ? visao
      : dias.length === 1
        ? "dia"
        : dias.length <= 7
          ? "semana"
          : "mes";
  return { dias, visao: modo };
}
