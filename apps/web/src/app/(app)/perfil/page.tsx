import { lerPerfil } from "@curciol/core/acesso";
import { Perfil } from "../../../features/acesso/perfil";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";
export default async function PerfilPage() {
  const sessao = await exigirSessaoPagina();
  const { nome, email, login, totpAtivo } = await lerPerfil({
    ...sessao,
    agora: new Date(),
    requestId: crypto.randomUUID(),
  });
  return <Perfil perfil={{ nome, email, login, totpAtivo }} />;
}
