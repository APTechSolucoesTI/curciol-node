import { programasFinanceiros } from "@curciol/shared/financeiro";
import type { IconeMenu } from "./icones-menu";

export type MenuItem = {
  rotulo: string;
  href: string;
  icone: IconeMenu;
  programa: string;
  aposSubgrupos?: boolean;
};
export type MenuGrupo = {
  rotulo: string;
  icone: IconeMenu;
  itens: MenuItem[];
  grupos?: MenuGrupo[];
};

type ItemDef = readonly [
  rotulo: string,
  slug: string,
  programa?: string,
  icone?: IconeMenu,
  aposSubgrupos?: boolean,
];

function grupo(
  rotulo: string,
  prefixo: string,
  icone: IconeMenu,
  itens: ItemDef[],
): MenuGrupo {
  return {
    rotulo,
    icone,
    itens: itens.map(([nome, slug, programa, iconeItem, aposSubgrupos]) => ({
      rotulo: nome,
      href: slug.startsWith("/")
        ? slug
        : "/" + prefixo + (slug ? "/" + slug : ""),
      icone: iconeItem ?? icone,
      aposSubgrupos,
      programa:
        programa ?? prefixo.replaceAll("/", "-") + (slug ? "-" + slug : ""),
    })),
  };
}

const pessoas = grupo("Pessoas", "pessoas", "fas:users", [
  ["Clientes", "clientes", "pessoas.clientes", "fas:address-book"],
  ["Parceiros", "parceiros", "pessoas.parceiros", "fas:briefcase"],
  [
    "Representantes Legais",
    "representantes-legais",
    "pessoas.representantes",
    "fas:user-tie",
  ],
  [
    "Parte Contrária",
    "parte-contraria",
    "pessoas.contraparte",
    "fas:exchange-alt",
  ],
  ["Profissionais", "profissionais", "pessoas.profissionais", "fas:briefcase"],
  ["Fornecedores", "fornecedores", "pessoas.fornecedores", "fas:truck"],
]);

const administracao = grupo("Administração", "administracao", "fas:home", [
  ["Grupos", "grupos", "admin-grupos", "fas:users"],
  ["Escritórios", "/admin/escritorios", "escritorios", "fas:university"],
  ["Usuários", "usuarios", "admin-usuarios", "fas:user"],
  [
    "Usuários das integrações",
    "usuarios-das-integracoes",
    "admin-integracoes",
    "fas:user-friends",
  ],
]);

const logs = grupo("Logs", "administracao", "fas:desktop", [
  ["Logs de acesso", "logs-de-acesso", "admin-logs-acesso", "fas:key"],
  [
    "Logs de alteração",
    "logs-de-alteracao",
    "admin-logs-alteracao",
    "fas:film",
  ],
  [
    "Usuários on-line",
    "usuarios-on-line",
    "admin-usuarios-online",
    "fas:users",
  ],
  [
    "Log de tarefas agendadas",
    "log-de-tarefas-agendadas",
    "admin-tarefas-agendadas",
    "fas:list-ul",
  ],
]);

function incluirAtalhos(grupo: MenuGrupo, atalhos: Record<string, MenuItem>) {
  return {
    ...grupo,
    itens: grupo.itens.map((item) => atalhos[item.rotulo] ?? item),
  };
}

export const menu: MenuGrupo[] = [
  grupo("Agendamentos", "agendamentos", "far:calendar-alt", [
    ["Agendamentos", "agenda", "agenda", "fas:calendar-day"],
    ["Listagem", "listagem", "agendamentos", "fas:list"],
    ["Atendimento", "/atendimento", "atendimento", "far:clipboard"],
  ]),
  pessoas,
  grupo("Documentos", "documentos", "far:file-alt", [
    ["Gerar", "gerar", "documentos-gerar"],
  ]),
  {
    ...grupo("Processos", "processos", "fas:gavel", [
      ["Processos", "", "processos"],
      ["Publicações", "publicacoes", "publicacoes", "fas:list"],
      [
        "Requisição de Pagamento",
        "requisicoes-de-pagamento",
        "requisicoes-pagamento",
        "far:money-bill-alt",
      ],
    ]),
    grupos: [
      grupo("Tarefas", "tarefas", "fas:list-ul", [
        ["Lista", "lista", "tarefas"],
        ["Kanban", "kanban", "tarefas-kanban", "fas:columns"],
        ["Gantt", "gantt", "tarefas-gantt", "fas:th-list"],
      ]),
    ],
  },
  grupo("Contratos", "contratos", "fas:file-alt", [
    ["Gerar Contrato", "gerar", "contratos-gerar"],
    ["Contratos", "", "contratos"],
  ]),
  {
    ...grupo("Financeiro", "financeiro", "fas:dollar-sign", [
      [
        "Fluxo de caixa",
        "fluxo-de-caixa",
        programasFinanceiros["fluxo-de-caixa"],
        "fas:exchange-alt",
      ],
      [
        "Extrato",
        "extrato",
        programasFinanceiros["extrato"],
        "fas:clipboard-list",
      ],
      [
        "Repasses a colaboradores",
        "repasses",
        "repasses",
        "fas:hand-holding-usd",
        true,
      ],
    ]),
    grupos: [
      grupo("Contas", "financeiro", "far:money-bill-alt", [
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
      ]),
    ],
  },
  grupo("Dashboard", "dashboard", "fas:chart-pie", [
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
    icone: "fas:cogs",
    itens: [],
    grupos: [
      incluirAtalhos(
        grupo("Geral", "configuracoes/geral", "fas:cogs", [
          ["Escritórios", "escritorios", undefined, "far:building"],
          [
            "Tipos de profissional",
            "tipos-de-profissional",
            undefined,
            "fas:users",
          ],
          ["Agendas", "agendas", undefined, "far:address-book"],
          ["Especialidades", "especialidades", undefined, "fas:binoculars"],
          [
            "Tipos de compromisso",
            "tipos-de-compromisso",
            undefined,
            "fas:calendar-times",
          ],
          [
            "Classificação Parte Contrária",
            "classificacao-parte-contraria",
            undefined,
            "fas:dot-circle",
          ],
          [
            "Classificação Clientes",
            "classificacao-clientes",
            undefined,
            "fas:dot-circle",
          ],
          [
            "Estados de agendamento",
            "estados-de-agendamento",
            undefined,
            "fas:traffic-light",
          ],
          ["Parceiros", "parceiros", undefined, "fas:id-card"],
          ["Template", "templates", undefined, "fab:html5"],
          ["Cidades", "cidades", undefined, "fas:map-signs"],
          ["Estados", "estados", undefined, "far:map"],
          ["CEPs", "ceps", undefined, "fas:map-pin"],
        ]),
        { Escritórios: { ...administracao.itens[1], icone: "far:building" } },
      ),
      grupo("APChat", "configuracoes/apchat", "fab:whatsapp", [
        [
          "Contatos sem vínculo",
          "contatos-sem-vinculo",
          undefined,
          "fas:user-tag",
        ],
        [
          "Integração contatos",
          "integracao-contatos",
          undefined,
          "fas:sync-alt",
        ],
        ["Templates de mensagens", "templates"],
        [
          "Usuários das integrações",
          "usuarios-das-integracoes",
          "admin-usuarios-integracoes",
          "fas:user-friends",
        ],
      ]),
      grupo("Atendimento", "configuracoes/atendimento", "far:clipboard", [
        ["Procedimentos", "procedimentos", undefined, "fas:angle-right"],
        ["Documento padrão", "documento-padrao", undefined, "fas:angle-right"],
      ]),
      grupo("Documentos", "configuracoes/documentos", "far:file-alt", [
        ["Tipos de modelo", "tipos-de-modelo", undefined, "fas:angle-right"],
        [
          "Modelos de documento",
          "modelos-de-documento",
          undefined,
          "fas:angle-right",
        ],
      ]),
      {
        ...grupo("Processos", "configuracoes/processos", "fas:gavel", [
          [
            "Etapas de Andamentos",
            "etapas-de-andamentos",
            undefined,
            "fas:angle-right",
          ],
          ["Tribunais", "tribunais", undefined, "fas:angle-right"],
          ["Foros", "foros", undefined, "fas:angle-right"],
          ["Comarcas", "comarcas", undefined, "fas:angle-right"],
          ["Varas", "varas", undefined, "fas:angle-right"],
          ["Órgãos", "orgaos", undefined, "fas:angle-right"],
          ["Envolvimentos", "envolvimentos", undefined, "fas:angle-right"],
          [
            "Áreas de processo",
            "areas-de-processo",
            undefined,
            "fas:angle-right",
          ],
          [
            "Assuntos do processo",
            "assuntos-do-processo",
            undefined,
            "fas:angle-right",
          ],
          [
            "Status processuais",
            "status-processuais",
            undefined,
            "fas:angle-right",
          ],
          [
            "Status da Requisição de Pagamento",
            "status-da-requisicao",
            undefined,
            "fas:angle-right",
          ],
          [
            "Tipos de andamento",
            "tipos-de-andamento",
            undefined,
            "fas:angle-right",
          ],
        ]),
        grupos: [
          grupo("Prazos", "configuracoes/processos/prazos", "fas:angle-right", [
            ["Prazos padrões", "prazos-padroes"],
            ["Contagem de prazo", "contagem-de-prazo"],
            ["Tipos de prazo", "tipos-de-prazo"],
          ]),
        ],
      },
      grupo("Tarefas", "configuracoes/tarefas", "fas:list-ul", [
        ["Configuração", "configuracao", undefined, "fas:angle-right"],
        [
          "Status de tarefas",
          "status-de-tarefas",
          undefined,
          "fas:angle-right",
        ],
      ]),
      grupo("Contratos", "configuracoes/contratos", "fas:file-alt", [
        [
          "Configuração de Contrato",
          "configuracao",
          undefined,
          "fas:angle-right",
        ],
        ["Configuração de Clones", "clones", undefined, "fas:angle-right"],
        ["Status de Contrato", "status", undefined, "fas:angle-right"],
        [
          "Opções de pagamento",
          "opcoes-de-pagamento",
          undefined,
          "fas:angle-right",
        ],
        ["Eventos", "eventos", undefined, "fas:angle-right"],
        ["Indexadores", "indexadores", undefined, "fas:angle-right"],
      ]),
      grupo("Financeiro", "configuracoes/financeiro", "fas:dollar-sign", [
        ["Bancos", "bancos", programasFinanceiros["bancos"], "fas:university"],
        ["Contas Caixa", "contas-caixa", programasFinanceiros["contas-caixa"]],
        [
          "Categoria contas",
          "categorias-de-conta",
          programasFinanceiros["categorias-de-conta"],
          "fas:angle-right",
        ],
        [
          "Tipos de pagamento",
          "tipos-de-pagamento",
          programasFinanceiros["tipos-de-pagamento"],
          "fas:angle-right",
        ],
        [
          "Documentos financeiros",
          "documentos-financeiros",
          programasFinanceiros["documentos-financeiros"],
          "fas:angle-right",
        ],
        [
          "Beneficiários do crédito",
          "beneficiarios-do-credito",
          programasFinanceiros["beneficiarios-do-credito"],
          "fas:hand-holding-usd",
        ],
        [
          "Parcerias de levantamento",
          "parcerias-de-levantamento",
          "parcerias-levantamento",
          "fas:handshake",
        ],
        [
          "Configuração do financeiro",
          "configuracao",
          programasFinanceiros["configuracao"],
          "fas:cog",
        ],
      ]),
    ],
  },
  administracao,
  logs,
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
