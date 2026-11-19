import { criarDownloadArquivo } from "../../../../lib/api/arquivos";

const baixar = criarDownloadArquivo();

export function GET(
  request: Request,
  recursos: { params: Promise<{ id: string }> },
) {
  return baixar(request, recursos);
}
