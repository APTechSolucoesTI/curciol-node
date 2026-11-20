import { apiPessoas } from "../../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string; id: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiPessoas.ler(request, recursos);
}

export function PUT(request: Request, recursos: Recursos) {
  return apiPessoas.editar(request, recursos);
}

export function DELETE(request: Request, recursos: Recursos) {
  return apiPessoas.inativar(request, recursos);
}
