import { apiFinanceiro } from "../../../../../lib/api/financeiro";
export const runtime = "nodejs";
type Chamada = { params: Promise<{ recurso: string; caminho?: string[] }> };

export function GET(request: Request, chamada: Chamada) {
  return apiFinanceiro.GET(request, chamada);
}

export function POST(request: Request, chamada: Chamada) {
  return apiFinanceiro.POST(request, chamada);
}
