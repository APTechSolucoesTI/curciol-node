import { preferenciaListaSchema } from "@curciol/shared/preferencias";
import type { PreferenciasTabela } from "@curciol/ui";
import { cabecalhoCsrf } from "../../lib/csrf-cliente";

function endpoint(listKey: string) {
  return "/api/preferencias/" + encodeURIComponent(listKey);
}

export const preferenciasTabela: PreferenciasTabela = {
  async ler(listKey, signal) {
    const resposta = await fetch(endpoint(listKey), {
      signal,
      cache: "no-store",
    });
    if (resposta.status === 401) return null;
    if (!resposta.ok) throw new Error("Falha ao carregar preferências");
    return preferenciaListaSchema.nullable().parse(await resposta.json());
  },
  async salvar(listKey, preferencias) {
    const resposta = await fetch(endpoint(listKey), {
      method: "PUT",
      headers: { ...cabecalhoCsrf(), "content-type": "application/json" },
      body: JSON.stringify(preferencias),
    });
    if (!resposta.ok) throw new Error("Falha ao salvar preferências");
  },
};
