import { apiPessoas } from "../../../../../../lib/api/pessoas";

type Recursos = { params: Promise<{ papel: string; id: string }> };

export function GET(request: Request, recursos: Recursos) {
  return apiPessoas.baixarArquivo(request, recursos);
}

export function POST(request: Request, recursos: Recursos) {
  return apiPessoas.enviarArquivo(request, recursos);
}
