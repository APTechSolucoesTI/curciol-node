import {
  pessoa,
  pessoaContato,
  pessoaRepresentantesLegais,
} from "@curciol/db/schema";
import { ErroNegocio } from "@curciol/shared/erros";
import {
  and,
  asc,
  count,
  eq,
  exists,
  inArray,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  exigirTelefonePessoa,
  formatarTelefonePessoa,
  mesmoTelefoneComNonoDigito,
  normalizarTelefonePessoa,
} from "./telefone.rules.ts";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];
type Pessoa = typeof pessoa.$inferSelect;
type RegistroContato = typeof pessoaContato.$inferSelect;
type Contato = Pick<
  RegistroContato,
  | "telefone"
  | "email"
  | "principal"
  | "nome"
  | "descricao"
  | "idapchat"
  | "representanteId"
> & { id?: bigint };

type ContatoInformado = {
  id?: bigint;
  nome?: string | null;
  descricao?: string | null;
  telefone?: string | null;
  email?: string | null;
  principal?: boolean;
  confirmarNome?: "usar_dono" | "manter";
};

export type DadosContatos = {
  telefone?: string | null;
  email?: string | null;
  contatos?: ContatoInformado[];
  contatoDigitado?: ContatoInformado;
  escolhaEmailPrincipal?: "levar" | "manter";
  confirmarTrocaTelefone?: boolean;
};

type TrocaTelefone = { anterior: string; novo: string };

type DonoTelefone = { id: bigint; nome: string };
type Confirmação =
  | { telefone: string; dono: DonoTelefone; nomeDigitado: string }
  | { emailAnterior: string; emailNovo: string | null }
  | { trocas: TrocaTelefone[]; pessoasRelacionadas: DonoTelefone[] };

export class ConfirmacaoContato extends ErroNegocio {
  constructor(
    codigo: string,
    mensagem: string,
    readonly dados: Confirmação,
  ) {
    super(codigo, mensagem, 409);
  }
}

const digitos = (
  coluna: typeof pessoaContato.telefone | typeof pessoa.telefone,
) => sql`regexp_replace(coalesce(${coluna}, ''), '[^0-9]', '', 'g')`;

function contatoNovo(dados: Partial<Contato> = {}): Contato {
  return {
    telefone: null,
    email: null,
    principal: false,
    nome: null,
    descricao: null,
    idapchat: null,
    representanteId: null,
    ...dados,
  };
}

function emailValido(valor: string | null | undefined) {
  const email = valor?.trim().toLowerCase();
  if (
    email &&
    (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    throw new ErroNegocio("email_invalido", "Informe um e-mail válido.", 400);
  return email || null;
}

async function localizarDono(
  db: Contexto["db"] | Transacao,
  escritorioId: bigint,
  telefone: string,
  pessoaId?: bigint,
): Promise<DonoTelefone | null> {
  const [registro] = await db
    .select({ id: pessoa.id, nome: pessoa.nome })
    .from(pessoaContato)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.id, pessoaContato.pessoaId),
        eq(pessoa.escritorioId, pessoaContato.escritorioId),
      ),
    )
    .where(
      and(
        eq(pessoaContato.escritorioId, escritorioId),
        eq(pessoaContato.principal, true),
        sql`${digitos(pessoaContato.telefone)} in (${telefone}, ${"55" + telefone})`,
        isNull(pessoa.excluidoEm),
        pessoaId !== undefined ? ne(pessoa.id, pessoaId) : undefined,
      ),
    )
    .orderBy(asc(pessoa.id))
    .limit(1);
  return registro ?? null;
}

export async function analisarTelefonePessoa(
  ctx: Contexto,
  telefone: string,
  pessoaId?: bigint,
) {
  const numero = normalizarTelefonePessoa(telefone);
  return {
    telefone: numero,
    invalido: Boolean(telefone.trim()) && numero === null,
    dono: numero
      ? await localizarDono(ctx.db, BigInt(ctx.escritorioId), numero, pessoaId)
      : null,
  };
}

function descricaoTelefone(telefone: string, dono: DonoTelefone) {
  return (
    "O telefone " +
    formatarTelefonePessoa(telefone) +
    " já é o contato principal de " +
    dono.nome +
    " (código " +
    dono.id +
    ")."
  );
}

async function lerGrade(
  dados: DadosContatos,
  anteriores: RegistroContato[],
  donoDe: (telefone: string) => Promise<DonoTelefone | null>,
) {
  function daLinha(c: RegistroContato): Contato {
    const {
      id,
      nome,
      descricao,
      telefone,
      email,
      principal,
      idapchat,
      representanteId,
    } = c;
    return {
      id,
      nome,
      descricao,
      telefone,
      email,
      principal,
      idapchat,
      representanteId,
    };
  }
  const digitado = dados.contatoDigitado;
  const preservar = (c: { id?: bigint }) =>
    digitado?.id === undefined || c.id !== digitado.id;
  const entradas = [
    ...(dados.contatos ?? []).filter(preservar),
    ...(digitado ? [digitado] : []),
  ];
  const usados = new Set<bigint>();
  const porId = new Map(anteriores.map((c) => [c.id, c]));
  const grade = dados.contatos ? [] : anteriores.filter(preservar).map(daLinha);
  if (digitado?.principal)
    for (const contato of grade) contato.principal = false;
  for (const entrada of entradas) {
    const anterior =
      entrada.id === undefined ? undefined : porId.get(entrada.id);
    if (entrada.id !== undefined) {
      if (!anterior)
        throw new ErroNegocio(
          "contato_nao_encontrado",
          "Contato não encontrado.",
          404,
        );
      if (usados.has(entrada.id))
        throw new ErroNegocio(
          "contato_repetido",
          "Informe cada contato uma única vez.",
          400,
        );
      usados.add(entrada.id);
    }
    if (anterior?.representanteId != null) {
      grade.push(daLinha(anterior));
      continue;
    }
    const principal = Boolean(
      entrada.principal && (!digitado?.principal || entrada === digitado),
    );
    const telefone = exigirTelefonePessoa(entrada.telefone);
    const email = emailValido(entrada.email);
    if (!telefone && !email)
      throw new ErroNegocio(
        "contato_vazio",
        "Informe o telefone ou o e-mail do contato.",
        400,
      );
    const descricao = entrada.descricao?.trim() || null;
    let nome = entrada.nome?.trim().toUpperCase() || null;
    if ((descricao?.length ?? 0) > 255 || (nome?.length ?? 0) > 255)
      throw new ErroNegocio(
        "contato_invalido",
        "Informe até 255 caracteres para o nome e a descrição do contato.",
        400,
      );
    if (
      telefone &&
      !principal &&
      telefone !== normalizarTelefonePessoa(anterior?.telefone)
    ) {
      const dono = await donoDe(telefone);
      if (dono) {
        if (nome && nome !== dono.nome && !entrada.confirmarNome)
          throw new ConfirmacaoContato(
            "confirmar_nome_contato",
            "Qual nome deseja usar neste contato?",
            { telefone, dono, nomeDigitado: nome },
          );
        if (!nome || entrada.confirmarNome === "usar_dono") nome = dono.nome;
      }
    }
    grade.push(
      contatoNovo({
        id: anterior?.id,
        telefone,
        email,
        descricao,
        nome,
        principal,
        idapchat: anterior?.idapchat ?? null,
      }),
    );
  }
  return grade;
}

function moverEmail(
  grade: Contato[],
  antes: RegistroContato,
  principal: Contato,
  escolha: DadosContatos["escolhaEmailPrincipal"],
) {
  const anterior = grade.find((c) => c.id === antes.id);
  if (!anterior || !anterior.email || anterior.email === principal.email)
    return;
  if (!escolha)
    throw new ConfirmacaoContato(
      "confirmar_email_principal",
      "O e-mail anterior deve ir para o novo contato principal?",
      {
        emailAnterior: anterior.email,
        emailNovo: principal.email,
      },
    );
  if (escolha === "manter") return;
  [principal.email, anterior.email] = [anterior.email, principal.email];
  if (!anterior.telefone && !anterior.email)
    grade.splice(grade.indexOf(anterior), 1);
}

function aplicarDadosNaGrade(
  grade: Contato[],
  telefone: string | null,
  email: string | null,
) {
  const editaveis = grade.filter((c) => c.representanteId === null);
  const compativel = (c: Contato) =>
    (!c.telefone || c.telefone === telefone) && (!c.email || c.email === email);
  const candidato =
    editaveis.find(
      (c) =>
        compativel(c) &&
        telefone &&
        c.telefone === telefone &&
        c.email === email,
    ) ??
    editaveis.find(
      (c) => compativel(c) && telefone && c.telefone === telefone,
    ) ??
    editaveis.find((c) => compativel(c) && email && c.email === email);
  const mesmoTelefone = telefone
    ? editaveis.find((c) => c.telefone === telefone)
    : undefined;
  const principal = candidato ?? mesmoTelefone ?? contatoNovo();
  if (!grade.includes(principal)) grade.push(principal);
  if (!candidato && mesmoTelefone?.email && mesmoTelefone.email !== email)
    grade.push(contatoNovo({ email: mesmoTelefone.email }));
  Object.assign(principal, { telefone, email, principal: true });
  return principal;
}

async function aplicarPrincipal(
  grade: Contato[],
  anteriores: RegistroContato[],
  dados: DadosContatos,
  antes: Pessoa | undefined,
  atual: Pessoa,
  donoDe: (telefone: string) => Promise<DonoTelefone | null>,
) {
  const marcados = grade.filter((c) => c.principal);
  if (marcados.length > 1)
    throw new ErroNegocio(
      "mais_de_um_contato_principal",
      "Selecione apenas um contato como principal!",
      400,
    );
  const anterior = anteriores.find((c) => c.principal);
  const telefone =
    dados.telefone === undefined
      ? (antes?.telefone ?? null)
      : exigirTelefonePessoa(dados.telefone);
  const email =
    dados.email === undefined
      ? (antes?.email ?? null)
      : emailValido(dados.email);
  const mudouDados =
    telefone !== (antes?.telefone ?? null) || email !== (antes?.email ?? null);
  let principal = marcados[0] as Contato | undefined;
  let aviso: string | undefined;
  const mudouGrade =
    principal &&
    (principal.id !== anterior?.id ||
      !anterior ||
      principal.telefone !== anterior.telefone ||
      principal.email !== anterior.email);

  if (principal && (mudouGrade || !mudouDados)) {
    if (!principal.telefone && !principal.email)
      throw new ErroNegocio(
        "contato_vazio",
        "Informe o telefone ou o e-mail do contato.",
        400,
      );
    const dono = principal.telefone && (await donoDe(principal.telefone));
    if (dono && principal.telefone)
      throw new ErroNegocio(
        "contato_principal_duplicado",
        descricaoTelefone(principal.telefone, dono) +
          " Ele pode ser salvo aqui só como contato não principal.",
        409,
      );
    if (anterior && anterior.id !== principal.id)
      moverEmail(grade, anterior, principal, dados.escolhaEmailPrincipal);
  } else if (mudouDados || (!anterior && (telefone || email))) {
    const dono = telefone && (await donoDe(telefone));
    if (principal && telefone && !dono) {
      Object.assign(principal, { telefone, email });
    } else if (principal && email && !dono) {
      Object.assign(principal, { telefone: null, email });
    } else {
      if (principal) principal.principal = false;
      principal = undefined;
      if (dono && telefone) {
        aviso =
          descricaoTelefone(telefone, dono) +
          " O número foi salvo como contato não principal.";
        const copia = grade.find(
          (c) =>
            c.telefone === telefone &&
            !c.principal &&
            c.representanteId === null,
        );
        if (copia) copia.nome = dono.nome;
        else grade.push(contatoNovo({ telefone, nome: dono.nome }));
      }
      if ((!dono && telefone) || email)
        principal = aplicarDadosNaGrade(grade, dono ? null : telefone, email);
    }
  }

  if (principal) principal.nome = atual.nome;
  for (const contato of grade)
    if (
      !contato.principal &&
      contato.representanteId === null &&
      (contato.nome === atual.nome || contato.nome === antes?.nome)
    )
      contato.nome = null;
  return { principal, aviso };
}

async function incorporarRepresentantes(
  tx: Transacao,
  atual: Pessoa,
  grade: Contato[],
) {
  const vinculo = pessoaRepresentantesLegais;
  const representantes = await tx
    .select({
      id: vinculo.representanteId,
      descricao: vinculo.descricao,
      nome: pessoa.nome,
      telefone: pessoaContato.telefone,
      email: pessoaContato.email,
    })
    .from(vinculo)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.id, vinculo.representanteId),
        eq(pessoa.escritorioId, vinculo.escritorioId),
      ),
    )
    .innerJoin(
      pessoaContato,
      and(
        eq(pessoaContato.pessoaId, pessoa.id),
        eq(pessoaContato.escritorioId, pessoa.escritorioId),
        eq(pessoaContato.principal, true),
      ),
    )
    .where(
      and(
        eq(vinculo.escritorioId, atual.escritorioId),
        eq(vinculo.pessoaJuridicaId, atual.id),
        isNull(pessoa.excluidoEm),
      ),
    );
  const vigentes = new Set(representantes.map((r) => r.id));
  const comRepresentantes = grade.filter(
    (c) => c.representanteId === null || vigentes.has(c.representanteId),
  );
  for (const rep of representantes) {
    const associado =
      comRepresentantes.find((c) => c.representanteId === rep.id) ??
      comRepresentantes.find(
        (c) =>
          !c.principal &&
          c.representanteId === null &&
          ((rep.telefone && c.telefone === rep.telefone) ||
            (rep.email && c.email === rep.email)),
      );
    const contato = associado ?? contatoNovo();
    Object.assign(contato, {
      telefone: rep.telefone,
      email: rep.email,
      nome: rep.nome,
      descricao: contato.descricao ?? rep.descricao,
      representanteId: rep.id,
      principal: false,
    });
    if (!associado) comRepresentantes.push(contato);
  }
  return comRepresentantes;
}

function contatosDeOutroCadastro(atual: Pessoa, contato: RegistroContato) {
  const telefone = normalizarTelefonePessoa(contato.telefone);
  return and(
    eq(pessoaContato.escritorioId, atual.escritorioId),
    ne(pessoaContato.pessoaId, atual.id),
    eq(pessoaContato.principal, false),
    or(
      telefone
        ? inArray(digitos(pessoaContato.telefone), [telefone, "55" + telefone])
        : undefined,
      contato.idapchat !== null
        ? eq(pessoaContato.idapchat, contato.idapchat)
        : undefined,
    ) ?? sql`false`,
  );
}

async function prepararTrocas(
  tx: Transacao,
  ctx: Contexto,
  atual: Pessoa,
  grade: Contato[],
  anteriores: RegistroContato[],
  confirmar: boolean | undefined,
) {
  const porId = new Map(anteriores.map((c) => [c.id, c]));
  const trocas: TrocaTelefone[] = [];
  const pessoasRelacionadas = new Map<bigint, DonoTelefone>();
  for (const contato of grade) {
    if (!contato.id || contato.representanteId !== null) continue;
    const anterior = porId.get(contato.id);
    const numeroAnterior = normalizarTelefonePessoa(anterior?.telefone);
    if (
      !anterior ||
      !numeroAnterior ||
      !contato.telefone ||
      mesmoTelefoneComNonoDigito(numeroAnterior, contato.telefone)
    )
      continue;
    trocas.push({ anterior: numeroAnterior, novo: contato.telefone });
    contato.idapchat = null;
    if (!confirmar) {
      const relacionados = await tx
        .selectDistinct({ id: pessoa.id, nome: pessoa.nome })
        .from(pessoaContato)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.id, pessoaContato.pessoaId),
            eq(pessoa.escritorioId, pessoaContato.escritorioId),
          ),
        )
        .where(
          and(
            contatosDeOutroCadastro(atual, anterior),
            isNull(pessoa.excluidoEm),
          ),
        );
      for (const relacionado of relacionados)
        pessoasRelacionadas.set(relacionado.id, relacionado);
    }
  }
  if (trocas.length && !confirmar)
    throw new ConfirmacaoContato(
      "confirmar_troca_telefone",
      "Confirme a troca de número. O histórico no APChat será associado ao número novo.",
      {
        trocas,
        pessoasRelacionadas: [...pessoasRelacionadas.values()],
      },
    );
  if (trocas.length) {
    await registrarAuditoria(tx, ctx, {
      entidade: "pessoa_contato_troca",
      entidadeId: atual.id,
      acao: "alterar",
      depois: { quantidade: trocas.length },
    });
  }
  return trocas;
}

async function propagarPrincipal(
  tx: Transacao,
  atual: Pessoa,
  anterior: RegistroContato | undefined,
  principal: Contato | undefined,
) {
  if (!principal?.telefone) return;
  if (
    anterior?.telefone === principal.telefone &&
    anterior.nome === principal.nome
  )
    return;
  if (anterior?.telefone) {
    await tx
      .update(pessoaContato)
      .set({
        telefone: principal.telefone,
        nome: atual.nome,
        ...(anterior.telefone === principal.telefone ? {} : { idapchat: null }),
      })
      .where(contatosDeOutroCadastro(atual, anterior));
  }
  await tx
    .update(pessoaContato)
    .set({ nome: atual.nome })
    .where(
      and(
        eq(pessoaContato.escritorioId, atual.escritorioId),
        ne(pessoaContato.pessoaId, atual.id),
        eq(pessoaContato.principal, false),
        inArray(digitos(pessoaContato.telefone), [
          principal.telefone,
          "55" + principal.telefone,
        ]),
      ),
    );
}

async function gravarGrade(
  tx: Transacao,
  ctx: Contexto,
  atual: Pessoa,
  anteriores: RegistroContato[],
  grade: Contato[],
) {
  const escopo = and(
    eq(pessoaContato.escritorioId, atual.escritorioId),
    eq(pessoaContato.pessoaId, atual.id),
  );
  const marcados = new Set(
    grade.flatMap((c) => (c.id === undefined ? [] : [c.id])),
  );
  const removidos = anteriores
    .filter((c) => !marcados.has(c.id))
    .map((c) => c.id);
  if (removidos.length)
    await tx
      .delete(pessoaContato)
      .where(and(escopo, inArray(pessoaContato.id, removidos)));
  const principalAnterior = anteriores.find((c) => c.principal);
  const principalAtual = grade.find((c) => c.principal);
  if (
    principalAnterior &&
    marcados.has(principalAnterior.id) &&
    principalAnterior.id !== principalAtual?.id
  )
    await tx
      .update(pessoaContato)
      .set({ principal: false })
      .where(and(escopo, eq(pessoaContato.id, principalAnterior.id)));
  const porId = new Map(anteriores.map((c) => [c.id, c]));
  for (const contato of grade) {
    const { id, ...dados } = contato;
    const registro = id !== undefined ? porId.get(id) : undefined;
    if (
      registro &&
      (Object.keys(dados) as (keyof typeof dados)[]).every(
        (campo) => dados[campo] === registro[campo],
      )
    )
      continue;
    const valores = {
      ...dados,
      atualizadoEm: ctx.agora,
      atualizadoPor: BigInt(ctx.usuario.id),
    };
    if (id !== undefined)
      await tx
        .update(pessoaContato)
        .set(valores)
        .where(and(escopo, eq(pessoaContato.id, id)));
    else
      await tx.insert(pessoaContato).values({
        ...valores,
        escritorioId: atual.escritorioId,
        pessoaId: atual.id,
        criadoEm: ctx.agora,
        criadoPor: BigInt(ctx.usuario.id),
      });
  }
}

export async function bloquearContatosDoEscritorio(
  tx: Transacao,
  escritorioId: bigint,
) {
  const chave = escritorioId + ":contatos";
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${chave}::text, 0))`,
  );
}

export async function salvarContatosPessoa(
  tx: Transacao,
  ctx: Contexto,
  atual: Pessoa,
  antes: Pessoa | undefined,
  dados: DadosContatos,
) {
  await bloquearContatosDoEscritorio(tx, atual.escritorioId);
  const anteriores = await tx
    .select()
    .from(pessoaContato)
    .where(
      and(
        eq(pessoaContato.escritorioId, atual.escritorioId),
        eq(pessoaContato.pessoaId, atual.id),
      ),
    )
    .orderBy(asc(pessoaContato.id));
  const caches = new Map<string, Promise<DonoTelefone | null>>();
  function donoDe(telefone: string) {
    const cache = caches.get(telefone);
    if (cache) return cache;
    const consulta = localizarDono(tx, atual.escritorioId, telefone, atual.id);
    caches.set(telefone, consulta);
    return consulta;
  }
  const grade = await lerGrade(dados, anteriores, donoDe);
  const { principal, aviso } = await aplicarPrincipal(
    grade,
    anteriores,
    dados,
    antes,
    atual,
    donoDe,
  );
  const completa = await incorporarRepresentantes(tx, atual, grade);
  const removidos = anteriores.flatMap((item) => {
    const numero = normalizarTelefonePessoa(item.telefone);
    if (!numero || completa.some(({ telefone }) =>
      telefone && mesmoTelefoneComNonoDigito(numero, telefone),
    )) return [];
    return [{ numero, idapchat: item.idapchat }];
  });
  const trocas = await prepararTrocas(
    tx,
    ctx,
    atual,
    completa,
    anteriores,
    dados.confirmarTrocaTelefone,
  );
  await gravarGrade(tx, ctx, atual, anteriores, completa);
  await propagarPrincipal(
    tx,
    atual,
    anteriores.find((c) => c.principal),
    principal,
  );
  const telefone = principal?.telefone ?? null;
  const email = principal?.email ?? null;
  if (telefone === atual.telefone && email === atual.email)
    return { pessoa: atual, aviso, trocas, removidos };
  const [pessoaAtual] = await tx
    .update(pessoa)
    .set({ telefone, email })
    .where(
      and(eq(pessoa.id, atual.id), eq(pessoa.escritorioId, atual.escritorioId)),
    )
    .returning();
  return { pessoa: pessoaAtual, aviso, trocas, removidos };
}

export function filtroTelefonePessoa(
  db: Contexto["db"],
  escritorioId: bigint,
  busca: string,
) {
  const termo = busca.trim();
  const numero = termo.replace(/\D/g, "");
  const semDdi =
    numero.startsWith("55") && numero.length >= 12
      ? numero.slice(2)
      : undefined;
  function combina(
    coluna: typeof pessoaContato.telefone | typeof pessoa.telefone,
  ): SQL {
    if (!numero) {
      const texto = termo
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/[\\%_]/g, "\\$&");
      return sql`translate(lower(${coluna}), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') like ${"%" + texto + "%"}`;
    }
    const padrao = sql`${digitos(coluna)} like ${"%" + numero + "%"}`;
    return semDdi
      ? sql`(${padrao} or ${digitos(coluna)} like ${"%" + semDdi + "%"})`
      : padrao;
  }
  return {
    prioridade: sql`case when ${combina(pessoa.telefone)} then 0 else 1 end`,
    filtro: termo
      ? or(
          combina(pessoa.telefone),
          exists(
            db
              .select({ id: pessoaContato.id })
              .from(pessoaContato)
              .where(
                and(
                  eq(pessoaContato.escritorioId, escritorioId),
                  eq(pessoaContato.pessoaId, pessoa.id),
                  combina(pessoaContato.telefone),
                ),
              ),
          ),
        )
      : undefined,
  };
}

export async function buscarPessoasPorTelefone(
  ctx: Contexto,
  busca: string,
  pagina = 1,
  porPagina = 10,
) {
  const escritorioId = BigInt(ctx.escritorioId);
  const telefone = filtroTelefonePessoa(ctx.db, escritorioId, busca);
  const filtro = and(
    eq(pessoa.escritorioId, escritorioId),
    isNull(pessoa.excluidoEm),
    telefone.filtro,
  );
  const itens = await ctx.db
    .select({
      id: pessoa.id,
      nome: pessoa.nome,
      telefone: pessoa.telefone,
      email: pessoa.email,
    })
    .from(pessoa)
    .where(filtro)
    .orderBy(telefone.prioridade, asc(pessoa.nome), asc(pessoa.id))
    .limit(porPagina)
    .offset((pagina - 1) * porPagina);
  const [{ total }] = await ctx.db
    .select({ total: count() })
    .from(pessoa)
    .where(filtro);
  return { itens, total, pagina, porPagina };
}
