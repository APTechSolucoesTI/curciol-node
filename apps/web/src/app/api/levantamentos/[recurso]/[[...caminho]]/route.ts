import { criarApiLevantamentos } from "../../../../../lib/api/levantamentos";

const api = criarApiLevantamentos();
type Chamada = { params: Promise<{ recurso: string; caminho?: string[] }> };

export function GET(request: Request, chamada: Chamada) {
  return api.GET(request, chamada);
}

export function POST(request: Request, chamada: Chamada) {
  return api.POST(request, chamada);
}
