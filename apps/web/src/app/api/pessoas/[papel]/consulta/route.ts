import { apiPessoas } from "../../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string }> };

export function POST(request: Request, recursos: Recursos) {
  return apiPessoas.consultar(request, recursos);
}
