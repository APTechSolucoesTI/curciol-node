import { programasFinanceiros } from "@curciol/shared/financeiro";
import {
  Activity,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  FileText,
  Gavel,
  Landmark,
  LayoutDashboard,
  List,
  Settings2,
  Shield,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export type MenuItem = {
  rotulo: string;
  href: string;
  icone: LucideIcon;
  programa: string;
};
export type MenuGrupo = {
  rotulo: string;
  itens: MenuItem[];
  grupos?: MenuGrupo[];
};

type ItemDef = readonly [rotulo: string, slug: string, programa?: string];

function grupo(
  rotulo: string,
  prefixo: string,
  icone: LucideIcon,
  itens: ItemDef[],
): MenuGrupo {
  return {
    rotulo,
    itens: itens.map(([nome, slug, programa]) => ({
      rotulo: nome,
      href: slug.startsWith("/")
        ? slug
        : "/" + prefixo + (slug ? "/" + slug : ""),
      icone,
      programa:
        programa ?? prefixo.replaceAll("/", "-") + (slug ? "-" + slug : ""),
    })),
  };
}

const pessoas = grupo("Pessoas", "pessoas", UsersRound, [
  ["Clientes", "clientes", "pessoas.clientes"],
  ["Parceiros", "parceiros", "pessoas.parceiros"],
  ["Representantes Legais", "representantes-legais", "pessoas.representantes"],
  ["Parte Contrária", "parte-contraria", "pessoas.contraparte"],
  ["Profissionais", "profissionais", "pessoas.profissionais"],
  ["Fornecedores", "fornecedores", "pessoas.fornecedores"],
]);

const administracao = grupo("Administração", "administracao", Shield, [
  ["Grupos", "grupos", "admin-grupos"],
  ["Usuários", "usuarios", "admin-usuarios"],
  ["Escritórios", "/admin/escritorios", "escritorios"],
  ["Usuários das integrações", "usuarios-das-integracoes", "admin-integracoes"],
  ["Logs de acesso", "logs-de-acesso", "admin-logs-acesso"],
  ["Logs de alteração", "logs-de-alteracao", "admin-logs-alteracao"],
  ["Usuários on-line", "usuarios-on-line", "admin-usuarios-online"],
  [
    "Log de tarefas agendadas",
    "log-de-tarefas-agendadas",
    "admin-tarefas-agendadas",
  ],
]);

function incluirAtalhos(grupo: MenuGrupo, atalhos: Record<string, MenuItem>) {
  return {
    ...grupo,
    itens: grupo.itens.map((item) => atalhos[item.rotulo] ?? item),
  };
}

export const menu: MenuGrupo[] = [
  grupo("Agendamentos", "agendamentos", CalendarDays, [
    ["Agenda", "agenda", "agenda"],
    ["Listagem", "listagem", "agendamentos"],
  ]),
  grupo("Atendimento", "atendimento", UserRound, [
    ["Atendimento", "", "atendimento"],
  ]),
  pessoas,
  grupo("Documentos", "documentos", FileText, [
    ["Gerar", "gerar", "documentos-gerar"],
  ]),
  grupo("Processos", "processos", Gavel, [
    ["Processos", "", "processos"],
    ["Publicações", "publicacoes", "publicacoes"],
    [
      "Requisição de Pagamento",
      "requisicoes-de-pagamento",
      "requisicoes-pagamento",
    ],
  ]),
  grupo("Tarefas", "tarefas", ClipboardList, [
    ["Lista", "lista", "tarefas"],
    ["Kanban", "kanban", "tarefas-kanban"],
    ["Gantt", "gantt", "tarefas-gantt"],
  ]),
  grupo("Contratos", "contratos", BriefcaseBusiness, [
    ["Gerar Contrato", "gerar", "contratos-gerar"],
    ["Contratos", "", "contratos"],
  ]),
  grupo("Financeiro", "financeiro", Landmark, [
    [
      "Fluxo de caixa",
      "fluxo-de-caixa",
      programasFinanceiros["fluxo-de-caixa"],
    ],
    ["Extrato", "extrato", programasFinanceiros["extrato"]],
    [
      "Contas a receber",
      "contas-a-receber",
      programasFinanceiros["contas-a-receber"],
    ],
    [
      "Contas a pagar",
      "contas-a-pagar",
      programasFinanceiros["contas-a-pagar"],
    ],
    ["Repasses a colaboradores", "repasses", "repasses"],
  ]),
  grupo("Dashboard", "dashboard", LayoutDashboard, [
    ["Agendamento", "agendamento"],
    ["Atendimento", "atendimento"],
    [
      "Contas Caixa",
      "contas-caixa",
      programasFinanceiros["dashboard-contas-caixa"],
    ],
    [
      "Contas a receber",
      "contas-a-receber",
      programasFinanceiros["dashboard-contas-a-receber"],
    ],
    [
      "Contas a pagar",
      "contas-a-pagar",
      programasFinanceiros["dashboard-contas-a-pagar"],
    ],
    [
      "Contas recebidas",
      "contas-recebidas",
      programasFinanceiros["dashboard-contas-recebidas"],
    ],
    [
      "Contas pagas",
      "contas-pagas",
      programasFinanceiros["dashboard-contas-pagas"],
    ],
  ]),
  {
    rotulo: "Configurações",
    itens: [],
    grupos: [
      incluirAtalhos(
        grupo("Geral", "configuracoes/geral", Settings2, [
          ["Escritórios", "escritorios"],
          ["Tipos de profissional", "tipos-de-profissional"],
          ["Agendas", "agendas"],
          ["Especialidades", "especialidades"],
          ["Tipos de compromisso", "tipos-de-compromisso"],
          ["Classificação Parte Contrária", "classificacao-parte-contraria"],
          ["Classificação Clientes", "classificacao-clientes"],
          ["Estados de agendamento", "estados-de-agendamento"],
          ["Parceiros", "parceiros"],
          ["Template", "templates"],
          ["Cidades", "cidades"],
          ["Estados", "estados"],
          ["CEPs", "ceps"],
        ]),
        { Escritórios: administracao.itens[2] },
      ),
      grupo("APChat", "configuracoes/apchat", Settings2, [
        ["Templates de mensagens", "templates"],
        ["Contatos sem vínculo", "contatos-sem-vinculo"],
        ["Integração contatos", "integracao-contatos"],
        ["Usuários das integrações", "usuarios-das-integracoes", "admin-usuarios-integracoes"],
      ]),
      grupo("Atendimento", "configuracoes/atendimento", Activity, [
        ["Procedimentos", "procedimentos"],
        ["Documento padrão", "documento-padrao"],
      ]),
      grupo("Documentos", "configuracoes/documentos", FileText, [
        ["Tipos de modelo", "tipos-de-modelo"],
        ["Modelos de documento", "modelos-de-documento"],
      ]),
      {
        ...grupo("Processos", "configuracoes/processos", Gavel, [
          ["Etapas de Andamentos", "etapas-de-andamentos"],
          ["Tribunais", "tribunais"],
          ["Foros", "foros"],
          ["Comarcas", "comarcas"],
          ["Varas", "varas"],
          ["Órgãos", "orgaos"],
          ["Envolvimentos", "envolvimentos"],
          ["Áreas de processo", "areas-de-processo"],
          ["Assuntos do processo", "assuntos-do-processo"],
          ["Status processuais", "status-processuais"],
          ["Status da Requisição de Pagamento", "status-da-requisicao"],
          ["Tipos de andamento", "tipos-de-andamento"],
        ]),
        grupos: [
          grupo("Prazos", "configuracoes/processos/prazos", List, [
            ["Prazos padrões", "prazos-padroes"],
            ["Contagem de prazo", "contagem-de-prazo"],
            ["Tipos de prazo", "tipos-de-prazo"],
          ]),
        ],
      },
      grupo("Tarefas", "configuracoes/tarefas", ClipboardList, [
        ["Configuração", "configuracao"],
        ["Status de tarefas", "status-de-tarefas"],
      ]),
      grupo("Contratos", "configuracoes/contratos", FileText, [
        ["Configuração de Contrato", "configuracao"],
        ["Configuração de Clones", "clones"],
        ["Status de Contrato", "status"],
        ["Opções de pagamento", "opcoes-de-pagamento"],
        ["Eventos", "eventos"],
        ["Indexadores", "indexadores"],
      ]),
      grupo("Financeiro", "configuracoes/financeiro", ChartNoAxesCombined, [
        ["Bancos", "bancos", programasFinanceiros["bancos"]],
        ["Contas Caixa", "contas-caixa", programasFinanceiros["contas-caixa"]],
        [
          "Categoria contas",
          "categorias-de-conta",
          programasFinanceiros["categorias-de-conta"],
        ],
        [
          "Tipos de pagamento",
          "tipos-de-pagamento",
          programasFinanceiros["tipos-de-pagamento"],
        ],
        [
          "Documentos financeiros",
          "documentos-financeiros",
          programasFinanceiros["documentos-financeiros"],
        ],
        [
          "Beneficiários do crédito",
          "beneficiarios-do-credito",
          programasFinanceiros["beneficiarios-do-credito"],
        ],
        ["Parcerias de levantamento", "parcerias-de-levantamento", "parcerias-levantamento"],
        [
          "Configuração do financeiro",
          "configuracao",
          programasFinanceiros["configuracao"],
        ],
      ]),
    ],
  },
  administracao,
];

function listarItens(grupos: MenuGrupo[]): MenuItem[] {
  return grupos.flatMap(({ itens, grupos }) => [
    ...itens,
    ...listarItens(grupos ?? []),
  ]);
}

export const menuPorHref = new Map(
  listarItens(menu).map((item) => [item.href, item]),
);
