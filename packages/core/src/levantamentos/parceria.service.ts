import {
  levantamentoFinanceiro,
  parceriaLevantamento as parceria,
  parceriaLevantamentoParticipante as participantesParceria,
  pessoa,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import { Money } from "@curciol/shared/money";
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import { exigir } from "../autorizacao.ts";
import type { Contexto } from "../contexto.ts";
import { dataCivilLevantamento } from "./calculo.ts";

const niveis = ["FIXO", "MARCO1", "MARCO2", "MARCO12"] as const;
type Nivel = (typeof niveis)[number];
type TipoParceria = "FIXA" | "TEMPORAL";

export type LinhaParceria = {
  pessoaId?: bigint | null;
  nome?: string;
  nivel?: string | null;
  percentual?: string | null;
  percentualAntes?: string | null;
  percentualEntre?: string | null;
  percentualDepois?: string | null;
  recebeResiduo?: boolean | number | string;
};

type PessoaNaParceria = {
  pessoaId: bigint;
  recebeResiduo: boolean;
  ordem: number;
};
type LinhaLida = {
  pessoaId: bigint;
  recebeResiduo: boolean;
  nivel: Nivel;
  fixo: Money | null;
  antes: Money | null;
  entre: Money | null;
  depois: Money | null;
};
type EntradaParceria = {
  tipo: TipoParceria;
  marco1?: string | null;
  marco2?: string | null;
  participantes: readonly LinhaParceria[];
};

function invalida(mensagem: string): never {
  throw new ErroNegocio("parceria_invalida", mensagem, 422);
}

function temValor(valor?: string | null): valor is string {
  return Boolean(valor?.trim());
}

function lerPercentual(valor: string, nome: string) {
  const texto = valor.trim();
  if (!/^[+-]?\d+(?:[,.]\d{1,6})?$/u.test(texto))
    invalida(
      `Percentual inválido para ${nome}: '${texto}'. Use números com vírgula ou ponto e até seis casas decimais.`,
    );
  return Money.of(texto.replace(",", "."));
}

function nivelValido(nivel: string): nivel is Nivel {
  return niveis.some((permitido) => permitido === nivel);
}

function lerLinha(
  tipo: TipoParceria,
  linha: LinhaParceria,
  i: number,
): LinhaLida[] {
  const campos = [
    linha.percentual,
    linha.percentualAntes,
    linha.percentualEntre,
    linha.percentualDepois,
  ];
  if (linha.pessoaId == null) {
    if (campos.some(temValor))
      invalida(
        `Informe a pessoa de cada participante (linha ${i + 1}) ou remova a linha em branco.`,
      );
    return [];
  }
  const nome = linha.nome?.trim() || `o participante da linha ${i + 1}`;
  const [fixo, antes, entre, depois] = campos.map((campo) =>
    temValor(campo) ? lerPercentual(campo, nome) : null,
  );
  const recebeResiduo = [true, 1, "S", "t"].includes(
    linha.recebeResiduo ?? false,
  );
  const pessoa = { pessoaId: linha.pessoaId, recebeResiduo };
  if (tipo === "FIXA") {
    if (!fixo)
      invalida(`Informe o percentual de ${nome} (use 0 se não participa).`);
    return [
      {
        ...pessoa,
        nivel: "FIXO",
        fixo,
        antes: null,
        entre: null,
        depois: null,
      },
    ];
  }

  const nivel = linha.nivel?.trim();
  if (!nivel) invalida(`Escolha o nível de ${nome}.`);
  if (!nivelValido(nivel))
    invalida(
      "Nível inválido na parceria por tempo (use fixo, nível 1, nível 2 ou nível 1 e 2).",
    );
  if (nivel === "FIXO") {
    if (!antes)
      invalida(
        `Informe o percentual de ${nome} (nível fixo: vale nos 3 períodos; use 0 se não participa).`,
      );
    return [
      { ...pessoa, nivel, fixo: null, antes, entre: antes, depois: antes },
    ];
  }
  if (!antes || !depois)
    invalida(
      `Informe os percentuais "antes do 1º marco" e "depois do 2º marco" de ${nome} (use 0 se não participa).`,
    );
  const entreEfetivo =
    nivel === "MARCO1" ? depois : nivel === "MARCO2" ? antes : entre;
  if (!entreEfetivo)
    invalida(
      `Informe o percentual "entre os marcos" de ${nome} (use 0 se não participa).`,
    );
  return [{ ...pessoa, nivel, fixo: null, antes, entre: entreEfetivo, depois }];
}

function somarPercentuais(percentuais: (Money | null)[]) {
  return percentuais.reduce<Money>(
    (total, percentual) => total.plus(percentual ?? "0"),
    Money.of("0"),
  );
}

function imprimirPercentual(percentual: Money) {
  return percentual
    .toString(4)
    .replace(/\.?0+$/u, "")
    .replace(".", ",");
}

export function normalizarParticipantesParceria(
  tipo: TipoParceria,
  linhas: readonly LinhaParceria[],
) {
  const participantes = linhas.flatMap((linha, i) => lerLinha(tipo, linha, i));
  if (!participantes.length) invalida("Informe ao menos um participante.");
  const campos = ["fixo", "antes", "entre", "depois"] as const;
  if (
    participantes.some((linha) =>
      campos.some((campo) => (linha[campo]?.compare("0") ?? 0) < 0),
    )
  )
    invalida("Os percentuais não podem ser negativos.");
  if (
    new Set(participantes.map(({ pessoaId }) => pessoaId)).size !==
    participantes.length
  )
    invalida("Há participante repetido na parceria.");
  if (participantes.filter(({ recebeResiduo }) => recebeResiduo).length !== 1)
    invalida(
      "Marque exatamente um participante para receber a diferença de centavos.",
    );
  if (tipo === "FIXA") {
    const soma = somarPercentuais(participantes.map(({ fixo }) => fixo));
    if (!soma.equals("100"))
      invalida("Os percentuais da parceria devem somar 100%.");
  } else {
    const somas = (["antes", "entre", "depois"] as const).map((campo) =>
      somarPercentuais(participantes.map((linha) => linha[campo])),
    );
    if (somas.some((soma) => !soma.equals("100"))) {
      const [a, e, d] = somas.map(imprimirPercentual);
      invalida(
        `Cada período deve somar 100%: antes do 1º marco ${a}%, entre os marcos ${e}%, depois do 2º marco ${d}%.`,
      );
    }
  }
  const fracao = (pct: Money | null) => pct?.div("100").toString(8) ?? null;
  return participantes.map(
    ({ pessoaId, nivel, recebeResiduo, fixo, antes, entre, depois }, i) => ({
      pessoaId,
      nivel,
      recebeResiduo,
      ordem: i + 1,
      percentual: fracao(fixo),
      percentualAntes: fracao(antes),
      percentualEntre: fracao(entre),
      percentualDepois: fracao(depois),
    }),
  );
}

function diasEntreDatasCivis(de: string, ate: string) {
  const utc = (data: string) => Date.parse(data + "T00:00:00Z");
  return Math.max(0, (utc(ate) - utc(de)) / 86_400_000);
}

export function diasCorridos(de: string, ate: string) {
  const inicio = dataCivilLevantamento(de);
  const fim = dataCivilLevantamento(ate);
  if (!inicio || !fim) invalida("Informe datas válidas.");
  return diasEntreDatasCivis(inicio, fim);
}

function validarMarcos(entrada: EntradaParceria) {
  const marco1 = dataCivilLevantamento(entrada.marco1);
  const marco2 = dataCivilLevantamento(entrada.marco2);
  if (!marco1 || !marco2)
    invalida("Informe os dois marcos da parceria por tempo.");
  if (marco1 > marco2)
    invalida("O primeiro marco deve ser anterior ao segundo.");
  return { marco1, marco2 };
}

function diasAteMarco(
  inicio: string,
  fim: string,
  marco: string,
  total: number,
) {
  if (inicio >= marco) return 0;
  if (fim <= marco) return total;
  return diasEntreDatasCivis(inicio, marco);
}

function fracaoExata(valor: Money) {
  return valor.toString(40);
}

export function calcularPercentuaisParceria(
  entrada: EntradaParceria,
  datas?: { distribuicao?: string | null; levantamento?: string | null },
) {
  const linhas = normalizarParticipantesParceria(
    entrada.tipo,
    entrada.participantes,
  );
  const participante = (linha: PessoaNaParceria, fracao: string) => ({
    pessoaId: linha.pessoaId,
    recebeResiduo: linha.recebeResiduo,
    ordem: linha.ordem,
    fracao,
  });
  if (entrada.tipo === "FIXA")
    return {
      pesos: null,
      participantes: linhas.map((linha) =>
        participante(linha, linha.percentual ?? "0"),
      ),
    };

  const { marco1, marco2 } = validarMarcos(entrada);
  const inicio = dataCivilLevantamento(datas?.distribuicao);
  const fim = dataCivilLevantamento(datas?.levantamento);
  if (!inicio || !fim || inicio > fim)
    invalida(
      "Informe a data de distribuição (anterior ou igual à data do levantamento) para a parceria por tempo.",
    );
  const total = diasEntreDatasCivis(inicio, fim) || 1;
  const atePrimeiro = diasAteMarco(inicio, fim, marco1, total);
  const ateSegundo = diasAteMarco(inicio, fim, marco2, total);
  const antes = Money.of(String(atePrimeiro));
  const entre = Money.of(String(ateSegundo - atePrimeiro));
  const depois = Money.of(String(total - ateSegundo));
  const divisor = String(total);
  return {
    pesos: {
      antes: fracaoExata(antes.div(divisor)),
      entre: fracaoExata(entre.div(divisor)),
      depois: fracaoExata(depois.div(divisor)),
    },
    participantes: linhas.map((linha) =>
      participante(
        linha,
        fracaoExata(
          antes
            .times(linha.percentualAntes ?? "0")
            .plus(entre.times(linha.percentualEntre ?? "0"))
            .plus(depois.times(linha.percentualDepois ?? "0"))
            .div(divisor),
        ),
      ),
    ),
  };
}

export function montarParceriaPrevidencia(ids: {
  sociedadeId: bigint;
  primeiroColaboradorId: bigint;
  segundoColaboradorId: bigint;
}): EntradaParceria & { nome: string } {
  return {
    tipo: "FIXA",
    nome: "PREVIDÊNCIA",
    participantes: [
      { pessoaId: ids.sociedadeId, percentual: "50", recebeResiduo: true },
      { pessoaId: ids.primeiroColaboradorId, percentual: "25" },
      { pessoaId: ids.segundoColaboradorId, percentual: "25" },
    ],
  };
}

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
type CadastroParceria = EntradaParceria & {
  id?: bigint;
  nome: string;
  ativo?: boolean;
};

const programa = "parcerias-levantamento";
const normalizarNome = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toUpperCase();

function escopoParceria(escritorioId: bigint, id: bigint) {
  return and(
    eq(parceria.escritorioId, escritorioId),
    eq(parceria.id, id),
    isNull(parceria.excluidoEm),
  );
}

function escopoParticipantes(escritorioId: bigint, id: bigint) {
  return and(
    eq(participantesParceria.escritorioId, escritorioId),
    eq(participantesParceria.parceriaLevantamentoId, id),
  );
}

async function registroDaParceria(
  tx: Transacao,
  escritorioId: bigint,
  id: bigint,
  trava: "share" | "update",
) {
  const [registro] = await tx
    .select()
    .from(parceria)
    .where(escopoParceria(escritorioId, id))
    .for(trava);
  if (!registro)
    throw new ErroNegocio(
      "parceria_nao_encontrada",
      "Parceria não encontrada.",
      404,
    );
  return registro;
}

function participantesGravados(
  tx: Transacao,
  escritorioId: bigint,
  id: bigint,
) {
  return tx
    .select()
    .from(participantesParceria)
    .where(escopoParticipantes(escritorioId, id))
    .orderBy(participantesParceria.ordem, participantesParceria.id);
}

export async function lerParceriaNaTransacao(
  tx: Transacao,
  escritorioId: bigint,
  id: bigint,
) {
  const registro = await registroDaParceria(tx, escritorioId, id, "share");
  const participantes = await participantesGravados(tx, escritorioId, id);
  return { ...registro, participantes };
}

export function lerParceria(ctx: Contexto, id: bigint) {
  exigir(ctx, programa + ":ver");
  return ctx.db.transaction((tx) =>
    lerParceriaNaTransacao(tx, BigInt(ctx.escritorioId), id),
  );
}

export function calcularPercentuaisParceriaGravada(
  registro: Awaited<ReturnType<typeof lerParceriaNaTransacao>>,
  datas?: Parameters<typeof calcularPercentuaisParceria>[1],
) {
  const percentual = (fracao: string | null) =>
    fracao === null ? null : Money.of(fracao).times("100").toString(6);
  return calcularPercentuaisParceria(
    {
      ...registro,
      participantes: registro.participantes.map((linha) => ({
        ...linha,
        percentual: percentual(linha.percentual),
        percentualAntes: percentual(linha.percentualAntes),
        percentualEntre: percentual(linha.percentualEntre),
        percentualDepois: percentual(linha.percentualDepois),
      })),
    },
    datas,
  );
}

export async function salvarParceria(ctx: Contexto, entrada: CadastroParceria) {
  exigir(ctx, programa + (entrada.id === undefined ? ":criar" : ":editar"));
  const nome = entrada.nome.trim().normalize("NFC").toLocaleUpperCase("pt-BR");
  if (!nome || nome.length > 120)
    invalida("Informe o nome da parceria com até 120 caracteres.");
  if (entrada.tipo !== "FIXA" && entrada.tipo !== "TEMPORAL")
    invalida("Informe o tipo de parceria.");
  const marcos =
    entrada.tipo === "TEMPORAL"
      ? validarMarcos(entrada)
      : { marco1: null, marco2: null };
  const participantes = normalizarParticipantesParceria(
    entrada.tipo,
    entrada.participantes,
  );
  const escritorioId = BigInt(ctx.escritorioId);
  const autor = BigInt(ctx.usuario.id);

  return ctx.db.transaction(async (tx) => {
    // Serializa a validação de nomes normalizados por escritório.
    const chave = `parceria-levantamento:${escritorioId}`;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`,
    );
    const anterior =
      entrada.id === undefined
        ? null
        : await registroDaParceria(tx, escritorioId, entrada.id, "update");
    const nomes = await tx
      .select({ nome: parceria.nome })
      .from(parceria)
      .where(
        and(
          eq(parceria.escritorioId, escritorioId),
          isNull(parceria.excluidoEm),
          anterior ? ne(parceria.id, anterior.id) : undefined,
        ),
      );
    if (
      nomes.some(
        (registro) => normalizarNome(registro.nome) === normalizarNome(nome),
      )
    )
      invalida(`Já existe uma parceria com o nome "${nome}".`);

    const pessoas = await tx
      .select({ id: pessoa.id })
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          isNull(pessoa.excluidoEm),
          inArray(
            pessoa.id,
            participantes.map(({ pessoaId }) => pessoaId),
          ),
        ),
      );
    if (pessoas.length !== participantes.length)
      invalida("Selecione participantes cadastrados no escritório.");
    const dados = {
      nome,
      tipo: entrada.tipo,
      ativo: entrada.ativo ?? anterior?.ativo ?? true,
      ...marcos,
    };
    const [salvo] = anterior
      ? await tx
          .update(parceria)
          .set({ ...dados, atualizadoPor: autor, atualizadoEm: ctx.agora })
          .where(escopoParceria(escritorioId, anterior.id))
          .returning()
      : await tx
          .insert(parceria)
          .values({
            ...dados,
            escritorioId,
            criadoPor: autor,
            criadoEm: ctx.agora,
          })
          .returning();
    const linhasAnteriores = anterior
      ? await participantesGravados(tx, escritorioId, salvo.id)
      : [];
    if (anterior)
      await tx
        .delete(participantesParceria)
        .where(escopoParticipantes(escritorioId, salvo.id));
    const linhas = await tx
      .insert(participantesParceria)
      .values(
        participantes.map((linha) => ({
          ...linha,
          escritorioId,
          parceriaLevantamentoId: salvo.id,
          criadoPor: autor,
          criadoEm: ctx.agora,
        })),
      )
      .returning();
    const depois = { ...salvo, participantes: linhas };
    await registrarAuditoria(tx, ctx, {
      entidade: "parceria_levantamento",
      entidadeId: salvo.id,
      acao: anterior ? "alterar" : "criar",
      antes: anterior
        ? { ...anterior, participantes: linhasAnteriores }
        : undefined,
      depois,
    });
    return depois;
  });
}

export async function excluirParceria(ctx: Contexto, id: bigint) {
  exigir(ctx, programa + ":excluir");
  const escritorioId = BigInt(ctx.escritorioId);
  await ctx.db.transaction(async (tx) => {
    const registro = await registroDaParceria(tx, escritorioId, id, "update");
    const [ficha] = await tx
      .select({ id: levantamentoFinanceiro.id })
      .from(levantamentoFinanceiro)
      .where(
        and(
          eq(levantamentoFinanceiro.escritorioId, escritorioId),
          eq(levantamentoFinanceiro.parceriaLevantamentoId, id),
        ),
      )
      .limit(1);
    if (ficha)
      throw new ErroNegocio(
        "parceria_em_uso",
        "Parceria usada em financeiros gerados. Desative em vez de excluir.",
        409,
      );
    await tx
      .update(parceria)
      .set({
        ativo: false,
        excluidoEm: ctx.agora,
        atualizadoEm: ctx.agora,
        atualizadoPor: BigInt(ctx.usuario.id),
      })
      .where(escopoParceria(escritorioId, id));
    await registrarAuditoria(tx, ctx, {
      entidade: "parceria_levantamento",
      entidadeId: id,
      acao: "excluir",
      antes: registro,
    });
  });
}

export async function listarParcerias(
  ctx: Contexto,
  consulta: { page?: number; pageSize?: number; q?: string; nome?: string; ativo?: "sim" | "nao"; participantes?: number; tipo?: TipoParceria; sort?: string; dir?: "asc" | "desc" } = {},
) {
  exigir(ctx, programa + ":ver");
  const escritorioId = BigInt(ctx.escritorioId);
  const { page = 1, pageSize = 20, q, tipo } = consulta;
  const porNome = (texto?: string) => {
    const termo = texto?.trim().normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
    return termo ? sql`strpos(translate(lower(normalize(${parceria.nome}, NFC)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), ${termo}) > 0` : undefined;
  };
  const pessoas = count(participantesParceria.id);
  const filtro = and(
    eq(parceria.escritorioId, escritorioId),
    isNull(parceria.excluidoEm),
    tipo ? eq(parceria.tipo, tipo) : undefined,
    consulta.ativo ? eq(parceria.ativo, consulta.ativo === "sim") : undefined,
    porNome(q),
    porNome(consulta.nome),
  );
  const base = ctx.db.select({
      id: parceria.id, nome: parceria.nome, tipo: parceria.tipo, ativo: parceria.ativo,
      participantes: pessoas.as("participantes"),
    }).from(parceria).leftJoin(participantesParceria, and(
      eq(participantesParceria.escritorioId, escritorioId),
      eq(participantesParceria.parceriaLevantamentoId, parceria.id),
    )).where(filtro).groupBy(parceria.id)
      .having(consulta.participantes === undefined ? undefined : eq(pessoas, consulta.participantes))
      .as("parcerias");
  const campos = { nome: base.nome, tipo: base.tipo, ativo: base.ativo, participantes: base.participantes };
  const campo = campos[consulta.sort as keyof typeof campos] ?? base.id;
  const ordem = consulta.dir === "asc" ? asc(campo) : desc(campo);
  const [itens, [total]] = await Promise.all([
    ctx.db.select().from(base).orderBy(ordem, desc(base.id))
      .limit(pageSize).offset((page - 1) * pageSize),
    ctx.db.select({ total: count() }).from(base),
  ]);
  return { itens, total: total.total, page, pageSize };
}
