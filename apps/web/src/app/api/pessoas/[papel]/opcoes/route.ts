import { apiPessoas } from "../../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiPessoas.opcoes(request, recursos);
}
