import { tz } from "@date-fns/tz";
import {
  addBusinessDays,
  addDays,
  addMonths,
  differenceInBusinessDays,
  endOfDay,
  format,
  isValid,
  parseISO,
  startOfDay,
} from "date-fns";
import { ptBR } from "date-fns/locale";

export const TZ = "America/Sao_Paulo";

const emSP = { in: tz(TZ) };
type Data = string | Date;

function dataEmSP(data: Data): Date {
  const date = typeof data === "string" ? parseISO(data, emSP) : emSP.in(data);
  if (!isValid(date)) throw new RangeError("Data inválida.");
  return date;
}

function dataCivilEmSP(dataISO: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO)) {
    throw new RangeError("Use uma data no formato YYYY-MM-DD.");
  }
  return dataEmSP(dataISO);
}

function exigirInteiro(n: number): void {
  if (!Number.isSafeInteger(n))
    throw new RangeError("O deslocamento deve ser um inteiro.");
}

export function hojeSP(): string {
  return format(new Date(), "yyyy-MM-dd", emSP);
}

export function adicionarMeses(dataISO: string, n: number): string {
  exigirInteiro(n);
  return format(addMonths(dataCivilEmSP(dataISO), n, emSP), "yyyy-MM-dd", emSP);
}

export function adicionarDiasUteis(dataISO: string, n: number): string {
  exigirInteiro(n);
  return format(
    addBusinessDays(dataCivilEmSP(dataISO), n, emSP),
    "yyyy-MM-dd",
    emSP,
  );
}

export function diasUteisEntre(inicioISO: string, fimISO: string): number {
  const inicio = dataCivilEmSP(inicioISO);
  const fim = dataCivilEmSP(fimISO);

  // PENDENCIA PEND-004: a contagem exclui a data de referência e inclui a data final.
  const inicioAjustado = addDays(inicio, 1, emSP);
  const fimAjustado = addDays(fim, 1, emSP);
  if (inicio <= fim)
    return differenceInBusinessDays(fimAjustado, inicioAjustado, emSP);

  const dias = differenceInBusinessDays(inicioAjustado, fimAjustado, emSP);
  return dias ? -dias : 0;
}

export function formatarBR(data: Data): string {
  return format(dataEmSP(data), "dd/MM/yyyy", { ...emSP, locale: ptBR });
}

export function dataPorExtenso(data: Data): string {
  return format(dataEmSP(data), "dd 'de' MMMM 'de' yyyy", {
    ...emSP,
    locale: ptBR,
  });
}

export function inicioDoDiaSP(data: Data): Date {
  return new Date(startOfDay(dataEmSP(data), emSP).getTime());
}

export function fimDoDiaSP(data: Data): Date {
  return new Date(endOfDay(dataEmSP(data), emSP).getTime());
}

export function dataISOEmSP(data: Data): string {
  return format(dataEmSP(data), "yyyy-MM-dd", emSP);
}

export function horaEmSP(data: Data): string {
  return format(dataEmSP(data), "HH:mm", emSP);
}

export function diaDaSemanaEmSP(data: Data) {
  const instante = dataEmSP(data);
  return {
    numero: instante.getDay(),
    nome: format(instante, "EEEE", { ...emSP, locale: ptBR }),
  };
}

export function somarDiasEmSP(data: Data, dias: number): Date {
  exigirInteiro(dias);
  return new Date(addDays(dataEmSP(data), dias, emSP).getTime());
}

export function combinarDataHoraSP(dia: string, hora: string): Date {
  const data = dataCivilEmSP(dia);
  if (hora === "24:00") return somarDiasEmSP(data, 1);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hora))
    throw new RangeError("Use um horário no formato HH:mm.");
  return new Date(dataEmSP(dia + "T" + hora).getTime());
}
