import {
  assunto,
  cidade,
  escritorio,
  estado,
  levantamentoFinanceiro as ficha,
  pessoa,
  processo,
  requisicaoPagamentoCliente as credor,
  requisicaoPagamentoEtapa3 as pagamento,
} from "@curciol/db/schema";
import {
  prestacaoContasDocx,
  prestacaoContasPdf,
  type CartaPrestacaoContas,
  type LinhaPrestacaoContas,
} from "@curciol/documents/prestacao-contas";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import {
  formatarCepPessoa,
  formatarDocumentoPessoa,
} from "@curciol/shared/pessoas";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";
import { and, eq } from "drizzle-orm";
import { baixarLogoEscritorio } from "../escritorio/escritorio.service.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { ancestraisDoProcesso } from "../processos/familia.service.ts";
import { escopoFicha } from "./levantamento-contexto.ts";

const zero = Money.of("0");
type Ficha = typeof ficha.$inferSelect;

export function prestacaoContasDisponivel(
  financeiro: Pick<Ficha, "regra" | "z">,
) {
  return (
    financeiro.regra !== "SOMENTE_HONORARIOS" &&
    Money.of(financeiro.z).compare(zero) > 0
  );
}

function linha(
  rotulo: string,
  quantia: string | Money,
  nota?: string,
  opcoes?: { desconto?: boolean; destaque?: boolean },
): LinhaPrestacaoContas {
  const valor = typeof quantia === "string" ? Money.of(quantia) : quantia;
  return {
    rotulo,
    nota,
    valor: opcoes?.desconto && valor.isZero() ? "-" : valor.toFormatoBR(),
    destaque: opcoes?.destaque,
  };
}

function quadros(
  financeiro: Ficha,
  valorRequisitado: string | null,
  saldoBruto: string | null,
) {
  const bruto = Money.of(financeiro.brutoDepositado);
  const honorarios = Money.of(financeiro.u ?? "0");
  const cliente =
    financeiro.v ?? Money.of(financeiro.valorMle).minus(honorarios).toString();
  const desconto = { desconto: true };
  const descontos =
    financeiro.descontoPrevidenciario !== null ||
    financeiro.descontoAssistencial !== null ||
    financeiro.descontoIrrf !== null
      ? [
          linha(
            "Desconto Previdenciário",
            financeiro.descontoPrevidenciario ?? "0",
            "(-)",
            desconto,
          ),
          linha(
            "Desconto Assistencial",
            financeiro.descontoAssistencial ?? "0",
            "(-)",
            desconto,
          ),
          linha(
            "Desconto IRRF",
            financeiro.descontoIrrf ?? "0",
            "(-)",
            desconto,
          ),
        ]
      : [linha("Descontos Legais", financeiro.descontos, "(-)", desconto)];
  const homologado = Money.of(valorRequisitado ?? "0");
  const aa = Money.of(financeiro.aa);
  return [
    [
      ...(homologado.compare(zero) > 0
        ? [linha("Cálculos Homologados", homologado, "(bruto)")]
        : []),
      linha(
        "Valor Atualizado para Depósito",
        bruto.plus(saldoBruto ?? "0"),
        "(bruto)",
      ),
    ],
    [
      linha("Valor Depositado", bruto, "(atualizado)"),
      ...descontos,
      ...(honorarios.compare(zero) > 0
        ? [
            linha(
              "Desconto de Honorários Contratuais",
              honorarios,
              "(-)",
              desconto,
            ),
          ]
        : []),
      linha("Líquido Cliente na data do Depósito", cliente),
    ],
    [
      ...(aa.compare(zero) > 0 ? [linha("Honorários Levantados", aa)] : []),
      linha("Líquido Cliente Levantado", financeiro.z, "(atualizado)", {
        destaque: true,
      }),
    ],
  ];
}

function descreverDocumento(texto: string | null) {
  const valor = texto?.trim();
  if (!valor) return null;
  const quantidade = valor.replace(/\D/gu, "").length;
  if (quantidade === 11) return "CPF: " + formatarDocumentoPessoa(valor);
  if (quantidade === 14) return "CNPJ: " + formatarDocumentoPessoa(valor);
  return "CPF/CNPJ: " + valor;
}

function numeroProcesso(registro: typeof processo.$inferSelect) {
  return (
    registro.numeroCnjNumero || registro.numeroOutro || registro.id.toString()
  );
}

async function processoDaCarta(ctx: Contexto, id: bigint | null) {
  if (id === null) return { descricao: "Processo", objeto: null };
  const escritorioId = BigInt(ctx.escritorioId);
  const [incidente] = await ctx.db
    .select()
    .from(processo)
    .where(and(eq(processo.escritorioId, escritorioId), eq(processo.id, id)));
  if (!incidente) return { descricao: "Processo", objeto: null };
  const ancestral = (await ancestraisDoProcesso(ctx, id)).at(-1);
  const [principal] = ancestral
    ? await ctx.db
        .select()
        .from(processo)
        .where(
          and(
            eq(processo.escritorioId, escritorioId),
            eq(processo.id, ancestral.id),
          ),
        )
    : [incidente];
  const numero = numeroProcesso(incidente);
  const numeroPrincipal = principal ? numeroProcesso(principal) : null;
  const assuntoId = incidente.assuntoId ?? principal?.assuntoId;
  const [tema] = assuntoId
    ? await ctx.db
        .select({ nome: assunto.nome })
        .from(assunto)
        .where(
          and(
            eq(assunto.escritorioId, escritorioId),
            eq(assunto.id, assuntoId),
          ),
        )
    : [];
  return {
    descricao:
      "Processo " +
      numero +
      (numeroPrincipal && numeroPrincipal !== numero
        ? ` (${numeroPrincipal})`
        : ""),
    objeto: tema?.nome ?? null,
  };
}

function dimensoesImagem(bytes: Buffer, formato: "png" | "jpeg") {
  if (formato === "png")
    return bytes.length >= 24
      ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
      : [];
  const marcadores = [
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
    0xcf,
  ];
  for (
    let posicao = 2;
    posicao + 4 < bytes.length && bytes[posicao] === 0xff;
  ) {
    const marcador = bytes[posicao + 1];
    if (marcador === 0xff) {
      posicao++;
      continue;
    }
    const tamanho = bytes.readUInt16BE(posicao + 2);
    if (tamanho < 2 || posicao + tamanho + 2 > bytes.length) break;
    if (marcadores.includes(marcador) && tamanho >= 7)
      return [bytes.readUInt16BE(posicao + 7), bytes.readUInt16BE(posicao + 5)];
    if (marcador === 0xda) break;
    posicao += tamanho + 2;
  }
  return [];
}

async function logoDaCarta(
  ctx: Contexto,
): Promise<CartaPrestacaoContas["logo"]> {
  const resposta = await baixarLogoEscritorio(
    ctx,
    String(ctx.escritorioId),
  ).catch((erro: unknown) => {
    if (erro instanceof ErroNegocio && erro.status === 404) return null;
    throw erro;
  });
  const mime = resposta?.headers.get("content-type");
  if (!resposta || (mime !== "image/png" && mime !== "image/jpeg"))
    return undefined;
  const formato = mime === "image/png" ? "png" : "jpeg";
  const conteudo = Buffer.from(await resposta.arrayBuffer());
  const [largura, altura] = dimensoesImagem(conteudo, formato);
  return largura > 0 && altura > 0
    ? { conteudo, formato, largura, altura }
    : undefined;
}

export async function dadosPrestacaoContas(
  ctx: Contexto,
  pagamentoId: bigint,
): Promise<CartaPrestacaoContas> {
  exigir(ctx, "levantamentos:ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const [registro] = await ctx.db
    .select({
      financeiro: ficha,
      cliente: pessoa.nome,
      cpfCnpj: pessoa.cpfCnpj,
      processoId: pagamento.processoFilhoId,
      valorRequisitado: credor.valor,
      saldoBruto: pagamento.saldoBruto,
    })
    .from(ficha)
    .innerJoin(
      credor,
      and(
        eq(credor.escritorioId, escritorioId),
        eq(credor.id, ficha.requisicaoPagamentoClienteId),
      ),
    )
    .innerJoin(
      pagamento,
      and(
        eq(pagamento.escritorioId, escritorioId),
        eq(pagamento.id, ficha.requisicaoPagamentoEtapa3Id),
      ),
    )
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, credor.pessoaId),
      ),
    )
    .where(escopoFicha(escritorioId, pagamentoId));
  if (!registro)
    throw new ErroNegocio(
      "levantamento_nao_encontrado",
      "Este pagamento não tem financeiro gerado.",
      404,
    );
  if (!prestacaoContasDisponivel(registro.financeiro))
    throw new ErroNegocio(
      "prestacao_indisponivel",
      "Este financeiro não tem valor ao cliente: não há prestação de contas a enviar.",
      422,
    );

  const { financeiro } = registro;
  const [enderecos, origem] = await Promise.all([
    ctx.db
      .select({
        nome: escritorio.nome,
        endereco: escritorio.endereco,
        numero: escritorio.numero,
        bairro: escritorio.bairro,
        cep: escritorio.cep,
        telefone: escritorio.telefone,
        email: escritorio.email,
        cidade: cidade.nome,
        estado: estado.sigla,
      })
      .from(escritorio)
      .innerJoin(cidade, eq(cidade.id, escritorio.cidadeId))
      .innerJoin(estado, eq(estado.id, cidade.estadoId))
      .where(eq(escritorio.id, escritorioId)),
    processoDaCarta(ctx, financeiro.processoId ?? registro.processoId),
  ]);
  const sede = enderecos[0];
  let rodape = "";
  if (sede) {
    const endereco = [
      sede.endereco,
      sede.numero,
      sede.bairro,
      `${sede.cidade}/${sede.estado}`,
      sede.cep ? "CEP " + formatarCepPessoa(sede.cep) : "",
    ]
      .filter(Boolean)
      .join(", ");
    const digitos = sede.telefone.replace(/\D/gu, "");
    const telefone = /^55\d{10,11}$/u.test(digitos)
      ? digitos.slice(2)
      : digitos;
    rodape = [endereco, formatarTelefonePessoa(telefone), sede.email]
      .filter(Boolean)
      .join(" | ");
  }
  return {
    cliente: registro.cliente.normalize("NFC"),
    documento: descreverDocumento(registro.cpfCnpj),
    processo: origem.descricao,
    assunto: origem.objeto,
    escritorio: (
      sede?.nome || "Curciol Sociedade de Advogados"
    ).toLocaleUpperCase("pt-BR"),
    rodape,
    logo: await logoDaCarta(ctx),
    quadros: quadros(
      financeiro,
      registro.valorRequisitado,
      registro.saldoBruto,
    ),
  };
}

export async function gerarPrestacaoContas(
  ctx: Contexto,
  pagamentoId: bigint,
  formato: "pdf" | "docx",
) {
  const dados = await dadosPrestacaoContas(ctx, pagamentoId);
  const nome = `prestacao-de-contas-${pagamentoId}.${formato}`;
  if (formato === "pdf")
    return {
      nome,
      mime: "application/pdf",
      conteudo: await prestacaoContasPdf(dados),
    };
  return {
    nome,
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    conteudo: prestacaoContasDocx(dados),
  };
}
