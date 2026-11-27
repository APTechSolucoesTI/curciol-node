import { apiTarefas } from "../../../../lib/api/tarefas";

type Chamada = { params: Promise<{ caminho?: string[] }> };

export function GET(request: Request, chamada: Chamada) {
  return apiTarefas.GET(request, chamada);
}

export function POST(request: Request, chamada: Chamada) {
  return apiTarefas.POST(request, chamada);
}
