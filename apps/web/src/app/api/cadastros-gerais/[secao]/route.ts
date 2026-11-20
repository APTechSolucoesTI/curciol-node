import { apiCadastrosGerais } from "../../../../lib/api/cadastros-gerais";

type Recursos = { params: Promise<{ secao: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiCadastrosGerais.listar(request, recursos);
}

export function POST(request: Request, recursos: Recursos) {
  return apiCadastrosGerais.criar(request, recursos);
}
