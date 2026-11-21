import { apiAgenda } from "../../../../../lib/api/agenda";
type Chamada = { params: Promise<{ recurso: string; caminho?: string[] }> };
export function GET(request: Request, chamada: Chamada) {
  return apiAgenda.GET(request, chamada);
}
export function POST(request: Request, chamada: Chamada) {
  return apiAgenda.POST(request, chamada);
}
