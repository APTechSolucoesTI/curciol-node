import { notFound } from "next/navigation";
import { temPermissao } from "@curciol/core/autorizacao";
import { idPessoa, papeisPessoa, secaoPessoa } from "@curciol/shared/pessoas";
import { NoPermissionState, PageContainer, PageHeader } from "@curciol/ui";
import { ListaPessoas } from "../../../../features/pessoas/lista";
import { exigirSessaoPagina } from "../../../../lib/sessao-pagina";

export default async function PessoasPagina({
  params,
  searchParams,
}: {
  params: Promise<{ papel: string }>;
  searchParams: Promise<{ id?: string }>;
}) {
  const { papel } = await params;
  if (!secaoPessoa(papel)) notFound();
  const sessao = await exigirSessaoPagina();
  const programa = papeisPessoa[papel];
  if (!temPermissao(sessao, programa.programa + ":ver"))
    return (
      <PageContainer>
        <PageHeader title={programa.plural} />
        <NoPermissionState />
      </PageContainer>
    );
  return (
    <ListaPessoas
      key={papel}
      secao={papel}
      idInicial={idPessoa.safeParse((await searchParams).id).data}
      podeVerAtendimentos={temPermissao(sessao, "atendimento:ver")}
      podeVerTarefas={temPermissao(sessao, "tarefas:ver")}
      podeEnviarAcessoPortal={
        papel === "clientes" &&
        temPermissao(sessao, "pessoas.clientes:enviar-acesso-portal")
      }
      podeCriarRepresentante={
        temPermissao(sessao, "pessoas.representantes:ver") &&
        temPermissao(sessao, "pessoas.representantes:criar")
      }
    />
  );
}
