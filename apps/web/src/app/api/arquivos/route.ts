import { criarUploadArquivo } from "../../../lib/api/arquivos";

const enviar = criarUploadArquivo();

export function POST(request: Request) {
  return enviar(request);
}
