import {
  EmptyState,
  NoPermissionState,
  PageContainer,
  PageHeader,
} from "@curciol/ui";
import { temPermissao } from "@curciol/core/autorizacao";
import { recursoFinanceiro } from "@curciol/shared/financeiro";
import { papeisPessoa, type SecaoPessoa } from "@curciol/shared/pessoas";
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
import { AssistenteContrato } from "../../../features/contratos/formulario";
import { PaginaAvulsos, PaginaContratos } from "../../../features/contratos/pagina";
import { PaginaCatalogoContrato } from "../../../features/contratos/catalogos";
import { podeGerarFinanceiroContrato } from "@curciol/core/contratos/financeiro";
import { ParceriasLevantamento } from "../../../features/levantamentos/parcerias";
import { RepassesLevantamento } from "../../../features/levantamentos/repasses";
import { PaginaTemplatesApchat } from "../../../features/apchat/templates";
import { PaginaContatosApchat, PaginaSincronizacaoApchat } from "../../../features/apchat/contatos";
import { PaginaUsuariosApchat } from "../../../features/apchat/usuarios";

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
  if (rota[0] === "configuracoes" && rota[1] === "apchat" && pode("ver")) {
    const escritorioId = ctx.escritorioId;
    if (catalogo === "templates") return <PaginaTemplatesApchat escritorioId={escritorioId} acoes={{ criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir") }} />;
    if (catalogo === "contatos-sem-vinculo") {
      const cadastrosPermitidos = (Object.keys(papeisPessoa) as SecaoPessoa[]).filter((secao) => {
        const { programa } = papeisPessoa[secao];
        return temPermissao(ctx, programa + ":ver") && temPermissao(ctx, programa + ":criar");
      });
      return (
        <PaginaContatosApchat escritorioId={escritorioId} editar={pode("editar")} exportar={pode("exportar")} cadastrosPermitidos={cadastrosPermitidos} />
      );
    }
    if (catalogo === "integracao-contatos") return <PaginaSincronizacaoApchat escritorioId={escritorioId} usuarioId={ctx.usuario.id} editar={pode("editar")} exportar={pode("exportar")} />;
    if (catalogo === "usuarios-das-integracoes" && ctx.usuario.isAdmin) return <PaginaUsuariosApchat escritorioId={escritorioId} />;
  }
  if (item.programa === "parcerias-levantamento" && pode("ver"))
    return <ParceriasLevantamento acoes={{ criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir"), exportar: pode("exportar") }} />;
  if (item.programa === "repasses" && pode("ver"))
    return <RepassesLevantamento exportar={pode("exportar")} />;
  if (rota[0] === "configuracoes" && pode("ver")) {
    const acoes = { criar: pode("criar"), editar: pode("editar"), excluir: pode("excluir") };
    switch (catalogo) {
      case "configuracao":
      case "clones":
      case "status":
      case "opcoes-de-pagamento":
      case "eventos":
      case "indexadores":
        if (rota[1] === "contratos")
          return <PaginaCatalogoContrato recurso={catalogo} titulo={item.rotulo} acoes={acoes} />;
        break;
      case "tipos-de-modelo":
      case "modelos-de-documento":
        if (rota[1] === "documentos")
          return <PaginaCatalogoContrato recurso={catalogo} titulo={item.rotulo} acoes={acoes} />;
        break;
    }
  }
  if (rota[0] === "contratos" && pode("ver")) {
    if (rota[1] === "gerar") {
      if (pode("criar")) {
        const podePre = temPermissao(ctx, "processos:criar") && temPermissao(ctx, "contratos:editar");
        return <AssistenteContrato podePre={podePre} podeRepasses={temPermissao(ctx, "contratos:ver-repasses")} />;
      }
      return (
        <PageContainer>
          <PageHeader title="Gerar contrato" />
          <NoPermissionState />
        </PageContainer>
      );
    }
    const consulta = (await searchParams) ?? {};
    const contrato = consulta.contrato ?? consulta.id;
    return (
      <PaginaContratos
        inicial={typeof contrato === "string" && /^[1-9]\d{0,18}$/u.test(contrato) ? contrato : undefined}
        acoes={{
          criar: pode("criar"),
          editar: pode("editar"),
          excluir: pode("excluir"),
          status: pode("alterar-status"),
          gerar: temPermissao(ctx, "contratos-gerar:ver"),
          financeiro: await podeGerarFinanceiroContrato(ctx),
          quitar: temPermissao(ctx, "financeiro.contas_receber:quitar"),
          invalidar: ctx.usuario.isAdmin,
          processos: temPermissao(ctx, "processos:ver"),
          repasses: pode("ver-repasses"),
          exportar: pode("exportar"),
        }}
      />
    );
  }
  if (rota[0] === "documentos" && rota[1] === "gerar" && pode("ver"))
    return <PaginaAvulsos criar={pode("criar")} />;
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
        contaInicial={(secao === "contas-a-receber" || secao === "contas-a-pagar") && typeof contaId === "string" && /^\d{1,19}$/.test(contaId) ? contaId : undefined}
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
