import {
  criarGravacaoDePreferencia,
  criarLeituraDePreferencia,
} from "../../../../lib/api/preferencias";

const ler = criarLeituraDePreferencia();
const gravar = criarGravacaoDePreferencia();
type Recursos = { params: Promise<{ listKey: string }> };

export function GET(request: Request, recursos: Recursos) {
  return ler(request, recursos);
}

export function PUT(request: Request, recursos: Recursos) {
  return gravar(request, recursos);
}
