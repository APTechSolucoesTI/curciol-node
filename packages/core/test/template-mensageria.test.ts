import { templateAcao, templateEscritorio } from "@curciol/db/schema";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { criarEscritorio } from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  excluirTemplate,
  prepararTextoWhatsapp,
  preverTemplateWhatsapp,
  salvarTemplate,
} from "../src/mensageria/template.service.ts";
import { semearTemplatesPadrao } from "@curciol/db/seed/templates";
import {
  importarTemplatesMeta,
  montarTemplateMeta,
  situacaoTemplateMeta,
} from "../src/mensageria/template-meta.service.ts";
import { listarTemplatesMeta } from "@curciol/integrations/apchat";

it("01/RN-PES-090: completa os seis padrões do escritório sem duplicar ações ou substituir conteúdo", async () => {
  const { id } = await criarEscritorio(dbTeste);
  await dbTeste.insert(templateEscritorio).values({
    escritorioId: id,
    chave: "WHATSAPP_LEMBRETE_CONSULTA",
    descricao: "Lembrete preservado",
    tipoTemplate: "WHATSAPP",
    categoria: "LEMBRETE",
    readonly: true,
    habilitado: false,
  });
  const semear = () =>
    dbTeste.transaction((tx) => semearTemplatesPadrao(tx, id));
  await Promise.all([semear(), semear()]);
  const registros = await dbTeste
    .select()
    .from(templateEscritorio)
    .where(eq(templateEscritorio.escritorioId, id));
  expect(registros).toHaveLength(6);
  expect(registros.every((registro) => registro.readonly)).toBe(true);
  const porChave = new Map(
    registros.map((registro) => [registro.chave, registro]),
  );
  expect(porChave.get("WHATSAPP_LEMBRETE_CONSULTA")).toMatchObject({
    descricao: "Lembrete preservado",
    habilitado: false,
  });
  expect(porChave.get("WHATSAPP_CONFIRMACAO_AGENDAMENTO")).toMatchObject({
    categoria: "CONFIRMACAO",
    respostasConfirmar: "sim",
    respostasCancelar: "não",
    templateConfirmadoId: porChave.get("WHATSAPP_RESPOSTA_SIM")?.id,
    templateCanceladoId: porChave.get("WHATSAPP_RESPOSTA_NAO")?.id,
  });
  expect(
    await dbTeste
      .select()
      .from(templateAcao)
      .where(eq(templateAcao.escritorioId, id)),
  ).toHaveLength(2);
});

it("08/RN-META-001 08/RN-META-002: exige canal oficial e restringe a paginação ao Graph", async () => {
  const canal = {
    canal_id: 42,
    canal: "Oficial",
    tipo: "waba",
    waba_id: "12345",
    token: "ficticio",
    versao: "21.0",
  };
  const pedidos: string[] = [];
  const transporte: NonNullable<
    Parameters<typeof listarTemplatesMeta>[1]
  > = async (url, pedido) => {
    pedidos.push(url.href);
    expect(pedido).toMatchObject({
      metodo: "GET",
      tempoConexaoMs: 5000,
      tempoTotalMs: 20000,
      cabecalhos: { Authorization: "Bearer ficticio" },
    });
    return {
      status: 200,
      corpo: JSON.stringify({
        data: [],
        paging: { next: "https://graph.facebook.com.example.test/proibido" },
      }),
    };
  };
  await expect(
    listarTemplatesMeta({ ...canal, tipo: "outro" }, transporte),
  ).rejects.toThrow("WABA");
  await expect(listarTemplatesMeta(canal, transporte)).rejects.toThrow(
    "paginação",
  );
  expect(pedidos).toHaveLength(1);
  expect(pedidos[0]).toContain(
    "https://graph.facebook.com/v21.0/12345/message_templates?",
  );
});

it("08/RN-META-003 08/RN-META-004 08/RN-META-005 08/RN-META-006 08/RN-META-007: importa, atualiza e monta parâmetros dos modelos aprovados", async () => {
  const { id } = await criarEscritorio(dbTeste);
  const componentes = [
    { type: "HEADER", format: "TEXT", text: "Consulta de {{cliente}}" },
    { type: "BODY", text: "Olá {{cliente}} {{cliente}}, em {{data_inicial}}" },
    { type: "FOOTER", text: "Equipe" },
  ];
  const base = {
    id: "123",
    name: "consulta",
    language: "pt_BR",
    category: "UTILITY",
    parameter_format: "NAMED" as const,
  };
  const modelos = [
    { ...base, status: "PENDING", components: componentes },
    {
      ...base,
      name: "invalido",
      status: "APPROVED",
      components: [{ type: "BODY", text: "Olá {{1}} {{variavel_falsa}}" }],
    },
  ];
  await expect(
    importarTemplatesMeta(dbTeste, id, "12345", modelos),
  ).resolves.toMatchObject({ novos: 2, atualizados: 0 });
  const registros = await dbTeste
    .select()
    .from(templateEscritorio)
    .where(eq(templateEscritorio.escritorioId, id));
  expect(registros.every((t) => !t.habilitado)).toBe(true);
  const [aprovado] = [{ ...modelos[0], status: "APPROVED" }];
  await expect(
    importarTemplatesMeta(dbTeste, id, "12345", [aprovado]),
  ).resolves.toMatchObject({ novos: 0, atualizados: 1, removidos: 1 });
  const [consulta] = await dbTeste
    .select()
    .from(templateEscritorio)
    .where(eq(templateEscritorio.metaNome, "consulta"));
  expect(consulta).toMatchObject({
    titulo: "Consulta de {{cliente}}",
    rodape: "Equipe",
    metaStatus: "APPROVED",
    habilitado: true,
  });
  expect(situacaoTemplateMeta(consulta, "outra")).toBe("REMOVIDO");
  expect(() => montarTemplateMeta(consulta, "outra", {})).toThrow();
  const saida = montarTemplateMeta(consulta, "12345", { cliente: "Maria" });
  expect(saida).toEqual({
    name: "consulta",
    language: { code: "pt_BR" },
    components: [
      {
        type: "header",
        parameters: [
          { type: "text", parameter_name: "cliente", text: "Maria" },
        ],
      },
      {
        type: "body",
        parameters: [
          { type: "text", parameter_name: "cliente", text: "Maria" },
          { type: "text", parameter_name: "data_inicial", text: "-" },
        ],
      },
    ],
  });
});

it("08/RN-WA-010 08/RN-WA-011 08/RN-BT-007: monta o texto e preserva variáveis como texto simples", () => {
  expect(
    prepararTextoWhatsapp(
      {
        titulo: "Confirmação",
        template:
          "Olá {$cliente}, confirma {{ data_inicial }}? Responda Sim ou Não",
        rodape: "Escritório X",
      },
      { cliente: "Maria", data_inicial: "20/11/2026 14:00" },
    ),
  ).toBe(
    "*Confirmação*\n\nOlá Maria, confirma 20/11/2026 14:00? Responda Sim ou Não\n\n_Escritório X_",
  );
  expect(
    prepararTextoWhatsapp(
      {
        template:
          '%7B%24cliente%7D {{desconhecida}} <a href="{{link_detalhe}}">ver</a>',
      },
      { cliente: "<cliente> {{data_inicial}}", data_inicial: "hoje" },
    ),
  ).toBe("<cliente> {{data_inicial}} {{desconhecida}}");
  expect(
    preverTemplateWhatsapp(
      {
        tipoTemplate: "WHATSAPP",
        categoria: "CONFIRMACAO",
        template: "Olá {{cliente}}",
        botoes: "Sim\nNão",
      },
      { cliente: "<nome>" },
    ),
  ).toEqual({ texto: "Olá <nome>", botoes: ["Sim", "Não"] });
});

it("08/RN-TPL-001 08/RN-TPL-002 08/RN-TPL-003 08/RN-TPL-004 08/RN-BT-001 08/RN-BT-002 08/RN-BT-003: valida e protege templates e o fluxo", async () => {
  const { id } = await criarEscritorio(dbTeste);
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, id));
  const registros = await dbTeste
    .select()
    .from(templateEscritorio)
    .where(eq(templateEscritorio.escritorioId, id));
  const confirmado = registros.find(
    (t) => t.chave === "WHATSAPP_RESPOSTA_SIM",
  )!;
  const cancelado = registros.find((t) => t.chave === "WHATSAPP_RESPOSTA_NAO")!;
  const dados = {
    descricao: "Confirmação com botões",
    tipoTemplate: "WHATSAPP" as const,
    categoria: "CONFIRMACAO" as const,
    template: "Olá {{ cliente }}. Responda sim ou não.",
    respostasConfirmar: "Sim\nPode",
    respostasCancelar: "Não",
    templateConfirmadoId: confirmado.id,
    templateCanceladoId: cancelado.id,
    botoes: "Sim\nNão",
  };
  const salvar = (entrada: Partial<typeof dados> = {}) =>
    salvarTemplate(dbTeste, id, { ...dados, ...entrada });
  await expect(
    salvar({ respostasCancelar: "não\nPÓDE!" }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(salvar({ botoes: "Sim\nNão\nPode" })).rejects.toMatchObject({
    status: 422,
  });
  await expect(salvar({ botoes: "Sim\nSím!" })).rejects.toMatchObject({
    status: 422,
  });
  await expect(salvar({ botoes: "Talvez" })).rejects.toMatchObject({
    status: 422,
  });
  const outro = await criarEscritorio(dbTeste, { codigo: "outro-templates" });
  await dbTeste.transaction((tx) => semearTemplatesPadrao(tx, outro.id));
  const [fora] = await dbTeste
    .select()
    .from(templateEscritorio)
    .where(eq(templateEscritorio.escritorioId, outro.id));
  await expect(salvar({ templateConfirmadoId: fora.id })).rejects.toMatchObject(
    { status: 422 },
  );
  const confirmadoComBotoes = await salvar();
  expect(confirmadoComBotoes).toMatchObject({
    template: "Olá {{cliente}}. Responda sim ou não.",
    botoes: "Sim\nNão",
  });
  await expect(
    excluirTemplate(dbTeste, id, confirmado.id),
  ).rejects.toMatchObject({ status: 409 });
  const email = await salvarTemplate(dbTeste, id, {
    ...dados,
    tipoTemplate: "EMAIL",
    categoria: "OUTROS",
    titulo: "Assunto",
    rodape: "Rodapé",
  });
  expect(email).toMatchObject({
    botoes: null,
    rodape: null,
    respostasConfirmar: null,
    templateConfirmadoId: null,
  });
  await expect(
    salvarTemplate(dbTeste, id, {
      ...dados,
      tipoTemplate: "EMAIL",
    }),
  ).rejects.toMatchObject({ status: 422 });
});
