import { apiCadastrosGerais } from "../../../../../lib/api/cadastros-gerais";

type Recursos = { params: Promise<{ secao: string; id: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiCadastrosGerais.ler(request, recursos);
}

export function PUT(request: Request, recursos: Recursos) {
  return apiCadastrosGerais.editar(request, recursos);
}

export function DELETE(request: Request, recursos: Recursos) {
  return apiCadastrosGerais.inativar(request, recursos);
}
