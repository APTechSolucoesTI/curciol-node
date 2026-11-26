import type { Banco } from "@curciol/db";
import {
  apchatContatoIgnorado,
  pessoa,
  pessoaContato,
} from "@curciol/db/schema";
import type { ApchatBanco, ListaApchat } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, eq, isNull } from "drizzle-orm";
import { exigir } from "../autorizacao.ts";
import { registrarAuditoria } from "../auditoria.ts";
import type { Contexto } from "../contexto.ts";
import {
  bloquearContatosDoEscritorio,
  salvarContatosPessoa,
} from "../pessoas/contato.service.ts";
import { normalizarTelefonePessoa } from "../pessoas/telefone.rules.ts";
import {
  enfileirarContatoApchat,
  contatosDoNumero,
  propagarIdentificador,
  sincronizarPessoaApchat,
} from "./apchat-contatos.service.ts";
import { numerosCanonicos, variantesLocais } from "./apchat-numeros.ts";
import { idApchat, opcaoApchatLigada } from "./apchat-visibilidade.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

const ignorados = apchatContatoIgnorado;
const programacao = "configuracoes-apchat-contatos-sem-vinculo";
const semContato = () =>
  new ErroNegocio(
    "apchat_contato_nao_encontrado",
    "Contato do APChat não encontrado.",
    404,
  );

export { conciliarContatosApchat } from "./apchat-contatos.service.ts";

export async function listarContatosApchat(
  db: Banco,
  escritorioId: bigint,
  banco: Pick<ApchatBanco, "listar">,
  entrada: Omit<ListaApchat, "ids" | "numeros" | "ignorados">,
) {
  const listar = await prepararConsultaContatosApchat(db, escritorioId, banco);
  return listar(entrada);
}

export async function prepararConsultaContatosApchat(
  db: Banco,
  escritorioId: bigint,
  banco: Pick<ApchatBanco, "listar">,
) {
  const [locais, excluidos] = await Promise.all([
    db
      .select({ numero: pessoaContato.telefone, id: pessoaContato.idapchat })
      .from(pessoaContato)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, pessoaContato.pessoaId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .where(eq(pessoaContato.escritorioId, escritorioId)),
    db
      .select({ id: ignorados.contatoId })
      .from(ignorados)
      .where(eq(ignorados.escritorioId, escritorioId)),
  ]);
  const ids = [
    ...new Set(
      locais.flatMap(({ id }) => {
        const numero = idApchat(id?.toString());
        return numero == null ? [] : [numero];
      }),
    ),
  ];
  const numeros = variantesLocais(
    numerosCanonicos(locais.map(({ numero }) => numero)),
  );
  const ignoradosRemotos = excluidos.flatMap(({ id }) => {
    const numero = idApchat(String(id));
    return numero == null ? [] : [numero];
  });
  return (entrada: Omit<ListaApchat, "ids" | "numeros" | "ignorados">) =>
    banco.listar({
      ...entrada,
      ids,
      numeros,
      ignorados: ignoradosRemotos,
    });
}

export async function ignorarContatoApchat(
  ctx: Contexto,
  id: number,
  banco: Pick<ApchatBanco, "contato">,
) {
  exigir(ctx, programacao + ":editar");
  if (!idApchat(id)) throw semContato();
  const contato = await banco.contato(id);
  if (!contato || contato.id !== id) throw semContato();
  const escritorioId = BigInt(ctx.escritorioId);
  return ctx.db.transaction(async (tx) => {
    const [registro] = await tx
      .insert(ignorados)
      .values({
        escritorioId,
        contatoId: BigInt(id),
        numero: normalizarNumeroWhatsapp(contato.number ?? ""),
        nome: contato.name?.slice(0, 255),
        usuarioId: BigInt(ctx.usuario.id),
        criadoEm: ctx.agora,
      })
      .onConflictDoNothing()
      .returning();
    if (registro)
      await registrarAuditoria(tx, ctx, {
        entidade: "apchat_contato_ignorado",
        entidadeId: registro.id,
        acao: "criar",
        depois: registro,
      });
  });
}

export function restaurarContatoApchat(ctx: Contexto, id: number) {
  exigir(ctx, programacao + ":editar");
  if (!idApchat(id)) throw semContato();
  return ctx.db.transaction(async (tx) => {
    const [anterior] = await tx
      .delete(ignorados)
      .where(
        and(
          eq(ignorados.escritorioId, BigInt(ctx.escritorioId)),
          eq(ignorados.contatoId, BigInt(id)),
        ),
      )
      .returning();
    if (!anterior) throw semContato();
    await registrarAuditoria(tx, ctx, {
      entidade: "apchat_contato_ignorado",
      entidadeId: anterior.id,
      acao: "excluir",
      antes: anterior,
    });
  });
}

export async function lerConversaContatoApchat(
  ctx: Contexto,
  id: number,
  banco: Pick<ApchatBanco, "contato" | "conversa">,
) {
  exigir(ctx, programacao + ":ver");
  const contato = await banco.contato(id);
  if (!contato || contato.id !== id) throw semContato();
  const escritorioId = BigInt(ctx.escritorioId);
  const numero = normalizarNumeroWhatsapp(contato.number ?? "");
  const [conversa, locais] = await Promise.all([
    banco.conversa(id, 3000),
    numero ? contatosDoNumero(ctx.db, escritorioId, numero) : [],
  ]);
  return {
    contato: {
      id,
      nome: contato.name,
      numero: contato.number,
      criadoEm: contato.createdAt ?? null,
    },
    cadastros: [
      ...new Map(
        locais.map(({ cadastro }) => [
          cadastro.id,
          {
            id: cadastro.id,
            nome: cadastro.nome,
          },
        ]),
      ).values(),
    ],
    possuiTelefone: Boolean(numero),
    telefoneCadastro: normalizarTelefonePessoa(contato.number),
    ticketId: idApchat(contato.ticketId),
    mensagens: conversa
      .filter((item) => !opcaoApchatLigada(item.isDeleted))
      .map((item) => ({
        id: String(item.id),
        texto: item.fileName ? "[Arquivo]" : item.body?.trim() || "[Arquivo]",
        nossa: item.fromMe,
        data: item.createdAt,
        arquivada: opcaoApchatLigada(item.arquivada),
        atendente: typeof item.atendente === "string" ? item.atendente : null,
      })),
  };
}

export async function ticketRecenteDoContatoApchat(
  ctx: Contexto,
  id: number,
  banco: Pick<ApchatBanco, "contato">,
) {
  exigir(ctx, programacao + ":ver");
  const contato = await banco.contato(id);
  if (!contato || contato.id !== id) throw semContato();
  const ticket = idApchat(contato.ticketId);
  if (ticket == null)
    throw new ErroNegocio(
      "apchat_ticket_nao_encontrado",
      "O contato não possui um atendimento disponível.",
      404,
    );
  return ticket;
}

export async function vincularContatoApchat(
  ctx: Contexto,
  pessoaId: bigint,
  contatoId: number,
  entrada: {
    nome?: string;
    principal?: boolean;
    descricao?: string;
    troca?: {
      contatoLocalId: bigint;
      confirmado: boolean;
      anterior?: string;
      novo?: string;
    };
  },
  banco: Pick<ApchatBanco, "contato">,
) {
  exigir(ctx, programacao + ":editar");
  if (!idApchat(contatoId)) throw semContato();
  const contato = await banco.contato(contatoId);
  if (!contato || contato.id !== contatoId) throw semContato();
  const numero = normalizarNumeroWhatsapp(contato.number ?? "");
  if (!numero)
    throw new ErroNegocio(
      "telefone_invalido",
      "O contato do APChat precisa de um telefone válido.",
      422,
    );
  const escritorioId = BigInt(ctx.escritorioId);
  const transferenciaPendente = await ctx.db.transaction(async (tx) => {
    const [registro] = await tx
      .select()
      .from(pessoa)
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, pessoaId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .for("update");
    if (!registro)
      throw new ErroNegocio(
        "pessoa_nao_encontrada",
        "Pessoa não encontrada.",
        404,
      );
    await bloquearContatosDoEscritorio(tx, escritorioId);
    const [referencia] = await contatosDoNumero(tx, escritorioId, numero);
    if (
      entrada.principal &&
      referencia?.contato.principal &&
      referencia.cadastro.id !== pessoaId
    )
      throw new ErroNegocio(
        "telefone_principal_em_uso",
        "O telefone já é principal em outro cadastro.",
        409,
      );
    const grade = await tx
      .select()
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, pessoaId),
        ),
      )
      .orderBy(asc(pessoaContato.id));
    const existente = grade.find(
      ({ telefone }) => normalizarNumeroWhatsapp(telefone ?? "") === numero,
    );
    const alvo = entrada.troca
      ? grade.find(
          ({ id, telefone, representanteId }) =>
            id === entrada.troca?.contatoLocalId &&
            representanteId == null &&
            normalizarNumeroWhatsapp(telefone ?? ""),
        )
      : undefined;
    if (entrada.troca && !alvo)
      throw new ErroNegocio(
        "contato_nao_encontrado",
        "Telefone do cadastro não encontrado.",
        404,
      );
    if (
      alvo &&
      entrada.troca?.confirmado &&
      (normalizarNumeroWhatsapp(entrada.troca.anterior ?? "") !==
        normalizarNumeroWhatsapp(alvo.telefone ?? "") ||
        normalizarNumeroWhatsapp(entrada.troca.novo ?? "") !== numero)
    )
      throw new ErroNegocio(
        "apchat_telefone_alterado",
        "Um dos telefones mudou. Confira os números e confirme novamente.",
        409,
      );
    if (alvo && existente && existente.id !== alvo.id)
      throw new ErroNegocio(
        "telefone_duplicado",
        "Já existe um contato com este telefone no cadastro.",
        409,
      );
    const atual = alvo ?? existente;
    const registros = grade
      .filter(({ id }) => id !== atual?.id)
      .map((item) => ({
        ...item,
        principal: entrada.principal ? false : item.principal,
      }));
    const nome =
      entrada.nome?.trim().toUpperCase() ||
      (entrada.principal
        ? registro.nome
        : atual?.nome || referencia?.contato.nome || contato.name);
    const novo = {
      id: atual?.id,
      nome,
      principal: entrada.principal ?? atual?.principal ?? false,
      telefone: numero.slice(2),
      descricao: entrada.descricao ?? atual?.descricao,
      email: atual?.email,
      confirmarNome: "manter" as const,
    };
    const alteracao = await salvarContatosPessoa(tx, ctx, registro, registro, {
      contatos: [...registros, novo],
      escolhaEmailPrincipal: "manter",
      confirmarTrocaTelefone: entrada.troca?.confirmado ?? true,
    });
    await propagarIdentificador(tx, escritorioId, numero, contatoId);
    await tx
      .delete(ignorados)
      .where(
        and(
          eq(ignorados.escritorioId, escritorioId),
          eq(ignorados.contatoId, BigInt(contatoId)),
        ),
      );
    await registrarAuditoria(tx, ctx, {
      entidade: "apchat_contato",
      entidadeId: contatoId,
      acao: "alterar",
      depois: { pessoaId, principal: novo.principal },
    });
    if (process.env.APP_ENV !== "producao" || !alvo) return false;
    const numeroAntigo = normalizarNumeroWhatsapp(alvo.telefone ?? "");
    if (!numeroAntigo || numeroAntigo === numero || !alteracao.trocas.length)
      return false;
    await enfileirarContatoApchat(
      tx,
      escritorioId,
      pessoaId,
      numero,
      ctx.agora,
      {
        numeroAntigo,
        idAntigo: idApchat(alvo.idapchat?.toString()),
      },
    );
    return true;
  });
  let aviso: string | undefined;
  try {
    const sincronizacao = await sincronizarPessoaApchat(
      ctx.db,
      escritorioId,
      pessoaId,
      {
        agora: ctx.agora,
        usuarioId: BigInt(ctx.usuario.id),
        origem: "CONTATOS_SEM_VINCULO",
      },
    );
    if (sincronizacao?.problemas)
      aviso = "A atualização de contatos no APChat ficou na fila.";
  } catch {
    aviso =
      "O cadastro foi atualizado. Não foi possível conferir a sincronização com o APChat.";
  }
  return {
    pessoaId,
    contatoId,
    numero,
    aviso:
      aviso ??
      (transferenciaPendente
        ? "A transferência do histórico ficou na fila do APChat."
        : undefined),
  };
}
