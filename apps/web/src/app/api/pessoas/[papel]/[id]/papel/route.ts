import { apiPessoas } from "../../../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string; id: string }> };

export function POST(request: Request, recursos: Recursos) {
  return apiPessoas.adicionar(request, recursos);
}
