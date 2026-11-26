import { EscritoriosLista } from "../../../../features/escritorios/lista";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function Escritorios() {
  const ctx = await exigirSessaoPagina();
  return <EscritoriosLista podeConfigurarApchat={ctx.usuario.isAdmin} />;
}
