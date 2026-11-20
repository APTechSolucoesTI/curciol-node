import { apiPessoas } from "../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiPessoas.listar(request, recursos);
}

export function POST(request: Request, recursos: Recursos) {
  return apiPessoas.criar(request, recursos);
}
