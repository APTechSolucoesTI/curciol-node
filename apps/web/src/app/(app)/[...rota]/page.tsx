import {
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
} from "@curciol/ui";
import { temPermissao } from "@curciol/core/autorizacao";
import { recursoFinanceiro } from "@curciol/shared/financeiro";
import { notFound } from "next/navigation";
import { menuPorHref } from "../../../components/layout/menu";
import { exigirSessaoPagina } from "../../../lib/sessao-pagina";
import { ListaFinanceira } from "../../../features/financeiro/lista";
import {
  PaginaConfiguracaoFinanceira,
  VisaoFinanceira,
} from "../../../features/financeiro/visoes";
import { PaginaAgenda } from "../../../features/agenda/pagina";
import { ConfiguracaoAgenda } from "../../../features/agenda/configuracao";
import { CadastroProcessual } from "../../../features/processos/catalogo";
import { eCatalogoProcessual } from "@curciol/shared/processos";

export default async function Placeholder({
  params,
  searchParams,
}: {
  params: Promise<{ rota: string[] }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { rota } = await params;
  const item = menuPorHref.get("/" + rota.join("/"));
  if (!item) notFound();
  const ctx = await exigirSessaoPagina();
  const pode = (acao: string) => temPermissao(ctx, item.programa + ":" + acao);
  const catalogo = rota.at(-1);
  if (rota[0] === "configuracoes" && rota[1] === "processos" && eCatalogoProcessual(catalogo) && pode("ver")) {
    return <CadastroProcessual catalogo={catalogo} acoes={{ ver: true, criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir") }}
      classificar={catalogo === "etapas-de-andamentos" && pode("editar") && temPermissao(ctx, "publicacoes:editar")}
      excluirClassificacao={catalogo === "etapas-de-andamentos" && pode("excluir") && temPermissao(ctx, "publicacoes:excluir")} />;
  }
  if (rota[0] === "agendamentos" && pode("ver")) {
    return <PaginaAgenda listagem={rota[1] === "listagem"} acoes={{
      criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir"),
      verFinanceiro: temPermissao(ctx, "agendamentos-financeiro:ver"),
      gerarFinanceiro: temPermissao(ctx, "agendamentos-financeiro:criar"),
      desfazerFinanceiro: temPermissao(ctx, "agendamentos-financeiro:excluir"),
      verContas: temPermissao(ctx, "financeiro.contas_receber:ver"),
      exportar: temPermissao(ctx, "agendamentos:exportar"),
      verClientes: temPermissao(ctx, "pessoas.clientes:ver"),
      criarCliente: temPermissao(ctx, "pessoas.clientes:criar"),
      editarCliente: temPermissao(ctx, "pessoas.clientes:editar"),
    }} />;
  }
  if (rota[0] === "configuracoes" && rota[1] === "geral" && pode("ver")) {
    const recurso = rota[2] === "agendas" ? "agendas" : rota[2] === "estados-de-agendamento" ? "estados"
      : rota[2] === "tipos-de-compromisso" ? "tipos" : undefined;
    if (recurso) return <ConfiguracaoAgenda recurso={recurso} titulo={item.rotulo}
      acoes={{ criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir") }} />;
  }
  const secao =
    rota[0] === "dashboard"
      ? "dashboard-" + rota[1]
      : rota[0] === "financeiro" ||
          (rota[0] === "configuracoes" && rota[1] === "financeiro")
        ? rota.at(-1)
        : undefined;

  if (recursoFinanceiro(secao) && temPermissao(ctx, item.programa + ":ver")) {
    if (secao === "configuracao")
      return <PaginaConfiguracaoFinanceira titulo={item.rotulo} />;
    if (secao === "fluxo-de-caixa" || secao.startsWith("dashboard-")) {
      return <VisaoFinanceira recurso={secao} titulo={item.rotulo} />;
    }
    const { caixaId, contaId } = (await searchParams) ?? {};
    return (
      <ListaFinanceira
        recurso={secao}
        titulo={item.rotulo}
        contaInicial={secao === "contas-a-receber" && typeof contaId === "string" && /^\d{1,19}$/.test(contaId) ? contaId : undefined}
        caixaInicial={
          secao === "extrato" && typeof caixaId === "string"
            ? caixaId
            : undefined
        }
      />
    );
  }

  return (
    <PageContainer>
      <PageHeader title={item.rotulo} />
      {temPermissao(ctx, item.programa + ":ver") ? (
        <EmptyState title="Em construção" />
      ) : (
        <NoPermissionState />
      )}
    </PageContainer>
  );
}
