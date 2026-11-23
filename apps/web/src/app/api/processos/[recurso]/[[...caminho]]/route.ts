import { apiProcessos } from "../../../../../lib/api/processos";

type Chamada = { params: Promise<{ recurso: string; caminho?: string[] }> };

export function GET(request: Request, chamada: Chamada) {
  return apiProcessos.GET(request, chamada);
}

export function POST(request: Request, chamada: Chamada) {
  return apiProcessos.POST(request, chamada);
}
