import { requisitar } from "../../lib/api-cliente";
export const apiAcesso = "/api/acesso";
export const enviarAcesso = <T>(rota: string, dados?: unknown) =>
  requisitar<T>(apiAcesso + rota, {
    method: "POST",
    body: dados === undefined ? undefined : JSON.stringify(dados),
  });
export type Unidade = { id: number; nome: string };

export async function encerrarSessao() {
  await enviarAcesso("/logout");
  window.location.replace("/login");
}
