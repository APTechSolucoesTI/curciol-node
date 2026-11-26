import type { Banco } from "@curciol/db";
import {
  apchatContatoLog,
  apchatFila,
  pessoa,
  pessoaContato,
  tipoPessoa,
} from "@curciol/db/schema";
import {
  ApchatApiHttp,
  ApchatEspelhoPostgres,
  variantesNumeroApchat,
  type ApchatApi,
  type ApchatBanco,
  type ApchatEspelho,
  type ContatoApchat,
  type ContatoBancoApchat,
  type ResultadoContatoApchat,
} from "@curciol/integrations/apchat";
import { dataISOEmSP } from "@curciol/shared/datas";
import { formatarTelefonePessoa } from "@curciol/shared/telefone";
import { ErroNegocio } from "@curciol/shared/erros";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ContextoPublico } from "../contexto.ts";
import { normalizarTelefonePessoa } from "../pessoas/telefone.rules.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { criarBancoApchat } from "./apchat-canal.ts";
import {
  filtroNumerosLocais,
  numerosCanonicos,
  variantesLocais,
} from "./apchat-numeros.ts";
import { idApchat } from "./apchat-visibilidade.service.ts";
import { normalizarNumeroWhatsapp } from "./mensagem.service.ts";

type Transacao = Parameters<Parameters<Banco["transaction"]>[0]>[0];
type ContatosLidos = readonly ContatoBancoApchat[] | null;
type OrigemLog = typeof apchatContatoLog.$inferSelect.origem;
type Resultado = Pick<
  typeof apchatContatoLog.$inferSelect,
  "situacao" | "operacao"
> & { id: number | null; numero: string; httpStatus?: number };
type Dependencias = {
  api: Pick<ApchatApi, "mostrarContato" | "criarContato" | "atualizarContato">;
  banco?: Pick<ApchatBanco, "contatosPorNumeros">;
  espelho?: ApchatEspelho;
};
type Opcoes = Partial<Dependencias> & {
  agora?: Date;
  usuarioId?: bigint;
  origem?: OrigemLog;
  contatosLidos?: ContatosLidos;
};

export async function contatosDoNumero(
  tx: Banco | Transacao,
  escritorioId: bigint,
  numero: string,
) {
  return tx
    .select({
      contato: pessoaContato,
      cadastro: pessoa,
      tipo: tipoPessoa.sigla,
    })
    .from(pessoaContato)
    .innerJoin(
      pessoa,
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaContato.pessoaId),
        isNull(pessoa.excluidoEm),
      ),
    )
    .innerJoin(
      tipoPessoa,
      and(
        eq(tipoPessoa.escritorioId, escritorioId),
        eq(tipoPessoa.id, pessoa.tipoPessoaId),
      ),
    )
    .where(
      and(
        eq(pessoaContato.escritorioId, escritorioId),
        filtroNumerosLocais(pessoaContato.telefone, [numero]),
      ),
    )
    .orderBy(desc(pessoaContato.principal), asc(pessoaContato.id));
}

type Referencia = Awaited<ReturnType<typeof contatosDoNumero>>[number];

export function corpoDoContato(
  referencia: Referencia,
  number: string,
  agora: Date,
): ContatoApchat {
  const { contato, cadastro, tipo } = referencia;
  const name =
    contato.nome?.trim() ||
    contato.descricao?.trim() ||
    formatarTelefonePessoa(number.slice(2));
  const email = contato.email?.trim().toLowerCase();
  const base = {
    number,
    name,
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email ?? "") && { email }),
  };
  if (!contato.principal) return base;
  if (tipo === "PJ")
    return { ...base, businessName: cadastro.nome.trim() || undefined };
  const [firstName, ...sobrenomes] = cadastro.nome.trim().split(/\s+/u);
  const cpf = cadastro.cpfCnpj
    ?.replace(/\D/gu, "")
    .replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/u, "$1.$2.$3-$4");
  const nascimento = cadastro.dtNascimentoAbertura;
  return {
    ...base,
    firstName: firstName || undefined,
    lastName: sobrenomes.join(" ") || undefined,
    cpf: cpf?.length === 14 ? cpf : undefined,
    birthdayDate:
      nascimento &&
      /^\d{4}-\d{2}-\d{2}$/u.test(nascimento) &&
      nascimento <= dataISOEmSP(agora)
        ? nascimento
        : undefined,
  };
}

function equivalentes(dados: ContatoApchat, remoto: ContatoBancoApchat) {
  return Object.entries(dados).every(([campo, valor]) => {
    if (valor == null) return true;
    const recebido = String(remoto[campo] ?? "").trim();
    if (campo === "email") return recebido.toLowerCase() === valor;
    if (campo === "cpf")
      return recebido.replace(/\D/gu, "") === String(valor).replace(/\D/gu, "");
    if (campo === "birthdayDate")
      return (
        (remoto[campo] instanceof Date
          ? remoto[campo].toISOString()
          : recebido
        ).slice(0, 10) === valor
      );
    return recebido === valor;
  });
}

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

function idResposta(dados: Record<string, unknown>) {
  const data = objeto(dados.data);
  return idApchat(
    dados.id ?? data.id ?? objeto(data.contact).id ?? objeto(dados.contact).id,
  );
}

function resultadoApi(
  numero: string,
  operacao: Resultado["operacao"],
  resposta: ResultadoContatoApchat,
  idConhecido: number | null = null,
): Resultado {
  return {
    numero,
    operacao,
    httpStatus: resposta.status,
    id:
      resposta.situacao === "OK"
        ? (idConhecido ?? idResposta(resposta.dados))
        : idConhecido,
    situacao:
      resposta.situacao === "OK"
        ? "SUCESSO"
        : idConhecido == null
          ? "ERRO"
          : "PENDENTE",
  };
}

async function buscarPelaApi(api: Dependencias["api"], numero: string) {
  for (const variante of variantesNumeroApchat(numero)) {
    const resposta = await api.mostrarContato(variante);
    if (resposta.situacao !== "NAO_ENCONTRADO") return { variante, resposta };
  }
  return null;
}

async function executarApi(
  api: Dependencias["api"],
  dados: ContatoApchat,
  numero: string,
  idLocal: number | null,
): Promise<Resultado> {
  if (idLocal != null) {
    const tentativa = await api.atualizarContato(dados);
    if (tentativa.situacao !== "NAO_ENCONTRADO")
      return resultadoApi(numero, "UPDATE", tentativa, idLocal);
  }
  const achado = await buscarPelaApi(api, numero);
  if (achado) {
    if (achado.resposta.situacao !== "OK")
      return resultadoApi(numero, "NENHUMA", achado.resposta);
    return resultadoApi(
      numero,
      "UPDATE",
      await api.atualizarContato({ ...dados, number: achado.variante }),
      idResposta(achado.resposta.dados),
    );
  }
  const criacao = await api.criarContato(dados);
  if (criacao.situacao !== "JA_EXISTE")
    return resultadoApi(numero, "CREATE", criacao);
  const repetido = await buscarPelaApi(api, numero);
  if (!repetido || repetido.resposta.situacao !== "OK")
    return resultadoApi(numero, "CREATE", repetido?.resposta ?? criacao);
  return resultadoApi(
    numero,
    "UPDATE",
    await api.atualizarContato({ ...dados, number: repetido.variante }),
    idResposta(repetido.resposta.dados),
  );
}

function escolherRemoto(
  remotos: readonly ContatoBancoApchat[],
  numero: string,
) {
  const candidatos = remotos.filter(
    (item) => normalizarNumeroWhatsapp(item.number ?? "") === numero,
  );
  return candidatos.find(({ number }) => number === numero) ?? candidatos[0];
}

async function executarComEspelho(
  dependencias: Dependencias,
  dados: ContatoApchat,
  numero: string,
  contatosLidos?: ContatosLidos,
): Promise<Resultado> {
  const { api, banco, espelho } = dependencias;
  if (!banco || !espelho)
    throw new Error("O espelho do APChat está indisponível.");
  if (contatosLidos === null)
    throw new Error("O banco do APChat está indisponível.");
  const variantes = variantesNumeroApchat(numero);
  const existente = escolherRemoto(
    contatosLidos ?? (await banco.contatosPorNumeros(variantes)),
    numero,
  );
  if (existente?.number) {
    const id = existente.id;
    const corpo = { ...dados, number: existente.number };
    try {
      await espelho.espelhar(id, corpo);
      if (equivalentes(corpo, existente))
        return { numero, id, operacao: "NENHUMA", situacao: "SUCESSO" };
      return resultadoApi(
        numero,
        "UPDATE",
        await api.atualizarContato(corpo),
        id,
      );
    } catch {
      return { numero, id, operacao: "UPDATE", situacao: "PENDENTE" };
    }
  }
  const criado = await api.criarContato(dados);
  const resultado = resultadoApi(numero, "CREATE", criado);
  if (criado.situacao !== "OK" && criado.situacao !== "JA_EXISTE")
    return resultado;
  try {
    const remoto = escolherRemoto(
      await banco.contatosPorNumeros(variantes),
      numero,
    );
    const id = remoto?.id ?? resultado.id;
    if (id == null) return { ...resultado, situacao: "PENDENTE" };
    resultado.id = id;
    const corpo = { ...dados, number: remoto?.number ?? numero };
    await espelho.espelhar(id, corpo);
    if (criado.situacao === "JA_EXISTE")
      return resultadoApi(
        numero,
        "UPDATE",
        await api.atualizarContato(corpo),
        id,
      );
    return resultado;
  } catch {
    return { ...resultado, situacao: "PENDENTE" };
  }
}

export async function propagarIdentificador(
  tx: Transacao,
  escritorioId: bigint,
  numero: string,
  id: number,
) {
  const contatos = await contatosDoNumero(tx, escritorioId, numero);
  const ids = contatos.map(({ contato }) => contato.id);
  const principais = contatos
    .filter(({ contato }) => contato.principal)
    .map(({ cadastro }) => cadastro.id);
  if (ids.length)
    await tx
      .update(pessoaContato)
      .set({ idapchat: BigInt(id) })
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          inArray(pessoaContato.id, ids),
        ),
      );
  if (principais.length)
    await tx
      .update(pessoa)
      .set({ idapchat: BigInt(id) })
      .where(
        and(
          eq(pessoa.escritorioId, escritorioId),
          inArray(pessoa.id, principais),
        ),
      );
}

export async function enfileirarContatoApchat(
  tx: Transacao,
  escritorioId: bigint,
  pessoaId: bigint,
  numero: string,
  agora: Date,
  troca?: { idAntigo: number | null; numeroAntigo: string },
) {
  await tx
    .insert(apchatFila)
    .values({
      escritorioId,
      pessoaId,
      numero,
      criadoEm: agora,
      motivo: troca ? "TRANSFERENCIA" : "ENVIO",
      contatoAntigoId: troca?.idAntigo == null ? null : BigInt(troca.idAntigo),
      numeroAntigo: troca?.numeroAntigo,
      proximaTentativa: new Date(agora.getTime() + 5 * 60_000),
    })
    .onConflictDoNothing();
}

export async function carregarIntegracaoContatos(
  db: Banco | Transacao,
  escritorioId: bigint,
) {
  const config = await carregarConfiguracaoApchat(db, escritorioId);
  if (!config) return null;
  const api = new ApchatApiHttp({ url: config.urlApi, token: config.token });
  const banco = config.urlBanco ? criarBancoApchat(config) : undefined;
  const integracaoId = new URL(config.urlApi).pathname
    .split("/")
    .filter(Boolean)
    .at(-1);
  const espelho =
    config.urlBanco && integracaoId
      ? new ApchatEspelhoPostgres({ integracaoId, urlBanco: config.urlBanco })
      : undefined;
  return {
    api,
    banco,
    espelho,
    servidor: new URL(config.urlApi).hostname,
    async fechar() {
      await Promise.all([banco?.fechar(), espelho?.fechar()]);
    },
  };
}

export async function sincronizarNumeroApchat(
  tx: Transacao,
  escritorioId: bigint,
  pessoaId: bigint,
  numero: string,
  dependencias: Dependencias,
  agora: Date,
  origem: OrigemLog,
  usuarioId?: bigint,
  contatosLidos?: ContatosLidos,
) {
  const [referencia] = await contatosDoNumero(tx, escritorioId, numero);
  if (!referencia)
    return {
      numero,
      id: null,
      situacao: "IGNORADO",
      operacao: "NENHUMA",
    } as const;
  const dados = corpoDoContato(referencia, numero, agora);
  let resultado: Resultado;
  try {
    resultado = dependencias.banco
      ? await executarComEspelho(dependencias, dados, numero, contatosLidos)
      : await executarApi(
          dependencias.api,
          dados,
          numero,
          idApchat(referencia.contato.idapchat?.toString()),
        );
  } catch {
    resultado = { id: null, numero, operacao: "NENHUMA", situacao: "ERRO" };
  }
  if (resultado.id != null)
    await propagarIdentificador(tx, escritorioId, numero, resultado.id);
  if (resultado.situacao !== "SUCESSO" && origem !== "FILA")
    await enfileirarContatoApchat(tx, escritorioId, pessoaId, numero, agora);
  await tx.insert(apchatContatoLog).values({
    escritorioId,
    pessoaId,
    usuarioId,
    origem,
    numero,
    operacao: resultado.operacao,
    situacao: resultado.situacao,
    httpStatus: resultado.httpStatus,
    criadoEm: agora,
    apchatContatoId: resultado.id == null ? null : BigInt(resultado.id),
    mensagem:
      resultado.situacao === "SUCESSO"
        ? null
        : "A sincronização do contato precisa de nova tentativa.",
  });
  return resultado;
}

export async function bloquearNumerosApchat(
  tx: Transacao,
  numeros: readonly string[],
) {
  for (const numero of [...new Set(numeros)].sort())
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${"apchat:" + numero}))`,
    );
}

export async function sincronizarPessoaApchat(
  db: Banco,
  escritorioId: bigint,
  pessoaId: bigint,
  opcoes: Opcoes = {},
) {
  if (process.env.APP_ENV !== "producao") return null;
  const { agora = new Date(), origem = "CADASTRO_CLIENTE", usuarioId } = opcoes;
  const externo = opcoes.api
    ? undefined
    : await carregarIntegracaoContatos(db, escritorioId);
  const dependencias = opcoes.api
    ? { api: opcoes.api, banco: opcoes.banco, espelho: opcoes.espelho }
    : externo;
  if (!dependencias) return null;
  try {
    return await db.transaction(async (tx) => {
      const contatos = await tx
        .select({
          telefone: pessoaContato.telefone,
          principal: pessoaContato.principal,
        })
        .from(pessoaContato)
        .innerJoin(
          pessoa,
          and(
            eq(pessoa.escritorioId, escritorioId),
            eq(pessoa.id, pessoaId),
            isNull(pessoa.excluidoEm),
          ),
        )
        .where(
          and(
            eq(pessoaContato.escritorioId, escritorioId),
            eq(pessoaContato.pessoaId, pessoa.id),
          ),
        )
        .orderBy(desc(pessoaContato.principal), asc(pessoaContato.id));
      const numeros = numerosCanonicos(
        contatos.map(({ telefone }) => telefone),
      );
      await bloquearNumerosApchat(tx, numeros);
      const resultados = [];
      for (const numero of numeros)
        resultados.push(
          await sincronizarNumeroApchat(
            tx,
            escritorioId,
            pessoaId,
            numero,
            dependencias,
            agora,
            origem,
            usuarioId,
            opcoes.contatosLidos,
          ),
        );
      const problemas = resultados.filter(
        ({ situacao }) => situacao === "ERRO" || situacao === "PENDENTE",
      ).length;
      const situacao: Resultado["situacao"] = resultados.some(
        (item) => item.situacao === "ERRO",
      )
        ? "ERRO"
        : problemas
          ? "PENDENTE"
          : resultados.length
            ? "SUCESSO"
            : "IGNORADO";
      return {
        situacao,
        operacao: resultados[0]?.operacao ?? "NENHUMA",
        resultados,
        problemas,
      };
    });
  } finally {
    await externo?.fechar();
  }
}

type ContextoContatosApchat = ContextoPublico & {
  db: Banco;
  escritorioId: bigint | number;
};

export async function processarTrocaContatoApchat(
  tx: Transacao,
  escritorioId: bigint,
  numeroAntigo: string,
  numeroNovo: string | undefined,
  dependencias: Pick<Dependencias, "banco" | "espelho">,
  idAntigo?: number | null,
) {
  if (
    numeroNovo === numeroAntigo ||
    (await contatosDoNumero(tx, escritorioId, numeroAntigo)).length
  )
    return true;
  const { banco, espelho } = dependencias;
  if (!banco || !espelho) return false;
  const antigo = escolherRemoto(
    await banco.contatosPorNumeros(variantesNumeroApchat(numeroAntigo)),
    numeroAntigo,
  );
  if (!antigo || (idAntigo != null && antigo.id !== idAntigo)) return true;
  if (!numeroNovo) {
    await espelho.desligar(antigo.id);
    return true;
  }
  if (!(await contatosDoNumero(tx, escritorioId, numeroNovo)).length)
    return true;
  const novo = escolherRemoto(
    await banco.contatosPorNumeros(variantesNumeroApchat(numeroNovo)),
    numeroNovo,
  );
  if (!novo) return false;
  if (antigo.id !== novo.id) await espelho.transferir(antigo.id, novo.id);
  return true;
}

export async function atualizarTrocasApchat(
  db: Banco,
  escritorioId: bigint,
  pessoaId: bigint,
  mudancas: readonly {
    anterior: string;
    novo?: string;
    idAntigo?: bigint | null;
  }[],
  agora: Date,
) {
  if (process.env.APP_ENV !== "producao" || !mudancas.length) return;
  const externo = await carregarIntegracaoContatos(db, escritorioId);
  if (!externo) return;
  try {
    for (const mudanca of mudancas) {
      const anterior = normalizarNumeroWhatsapp(mudanca.anterior);
      const novo = normalizarNumeroWhatsapp(mudanca.novo ?? "");
      if (!anterior || novo === anterior) continue;
      await db.transaction(async (tx) => {
        await bloquearNumerosApchat(tx, novo ? [anterior, novo] : [anterior]);
        let concluida = false;
        try {
          concluida = await processarTrocaContatoApchat(
            tx,
            escritorioId,
            anterior,
            novo,
            externo,
          );
        } catch {
          // A interrupção do provedor mantém a troca na fila.
        }
        if (!concluida)
          await enfileirarContatoApchat(
            tx,
            escritorioId,
            pessoaId,
            novo ?? anterior,
            agora,
            {
              numeroAntigo: anterior,
              idAntigo: idApchat(mudanca.idAntigo?.toString()),
            },
          );
      });
    }
  } finally {
    await externo.fechar();
  }
}

type LeituraConciliacao = Dependencias & {
  banco: Pick<ApchatBanco, "contatosPorNumeros" | "contatosForaDoEspelho">;
  espelho: ApchatEspelho;
};

export async function conciliarContatosApchat(
  ctx: ContextoContatosApchat,
  origem?: LeituraConciliacao,
) {
  const { db, agora } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const externo = origem
    ? undefined
    : await carregarIntegracaoContatos(db, escritorioId);
  const api = origem?.api ?? externo?.api;
  const banco = origem?.banco ?? externo?.banco;
  const espelho = origem?.espelho ?? externo?.espelho;
  const resumo = {
    vinculados: 0,
    variantes: 0,
    semVinculo: 0,
    pendentes: 0,
    erros: 0,
  };
  try {
    if (!api || !banco || !espelho) return resumo;
    const remotos = (await banco.contatosForaDoEspelho(200)).slice(0, 200);
    for (const remoto of remotos) {
      if (process.env.APP_ENV !== "producao") {
        resumo.pendentes++;
        continue;
      }
      const numero = normalizarNumeroWhatsapp(remoto.number ?? "");
      if (!numero || !remoto.number) {
        resumo.semVinculo++;
        continue;
      }
      await db.transaction(async (tx) => {
        await bloquearNumerosApchat(tx, [numero]);
        const [referencia] = await contatosDoNumero(tx, escritorioId, numero);
        if (!referencia) {
          resumo.semVinculo++;
          return;
        }
        if (
          normalizarTelefonePessoa(remoto.number) !==
          normalizarTelefonePessoa(referencia.contato.telefone)
        ) {
          try {
            const dados = corpoDoContato(referencia, remoto.number!, agora);
            await espelho.espelhar(remoto.id, dados);
            const atualizado = await api.atualizarContato(dados);
            if (atualizado.situacao === "OK") resumo.variantes++;
            else resumo.erros++;
          } catch {
            resumo.erros++;
          }
          return;
        }
        const resultado = await sincronizarNumeroApchat(
          tx,
          escritorioId,
          referencia.cadastro.id,
          numero,
          { api, banco, espelho },
          agora,
          "CONCILIACAO",
          undefined,
          [remoto],
        );
        if (resultado.situacao === "SUCESSO") resumo.vinculados++;
        else resumo.erros++;
      });
    }
    return resumo;
  } finally {
    await externo?.fechar();
  }
}

export async function sincronizarLoteContatosApchat(
  ctx: ContextoContatosApchat,
  pessoasIds: readonly bigint[],
  opcoes: Pick<Opcoes, "api" | "banco" | "espelho" | "usuarioId"> = {},
) {
  const { db, agora } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const selecionados = [...new Set(pessoasIds)].slice(0, 100);
  if (!selecionados.length) return [];
  const encontrados = await db.$count(
    pessoa,
    and(
      eq(pessoa.escritorioId, escritorioId),
      isNull(pessoa.excluidoEm),
      inArray(pessoa.id, selecionados),
    ),
  );
  if (encontrados !== selecionados.length)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Um ou mais cadastros não estão disponíveis neste escritório.",
      404,
    );
  if (process.env.APP_ENV !== "producao")
    throw new ErroNegocio(
      "apchat_sincronizacao_ambiente",
      "A sincronização de contatos está indisponível neste ambiente.",
      422,
    );
  const externo = opcoes.api
    ? undefined
    : await carregarIntegracaoContatos(db, escritorioId);
  const api = opcoes.api ?? externo?.api;
  const banco = opcoes.banco ?? externo?.banco;
  const espelho = opcoes.espelho ?? externo?.espelho;
  try {
    if (!api)
      throw new ErroNegocio(
        "apchat_sem_configuracao",
        "Configure o APChat deste escritório para sincronizar contatos.",
        422,
      );
    const contatos = await db
      .select({
        pessoaId: pessoaContato.pessoaId,
        telefone: pessoaContato.telefone,
      })
      .from(pessoaContato)
      .innerJoin(
        pessoa,
        and(
          eq(pessoa.escritorioId, escritorioId),
          eq(pessoa.id, pessoaContato.pessoaId),
          isNull(pessoa.excluidoEm),
        ),
      )
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          inArray(pessoaContato.pessoaId, selecionados),
        ),
      );
    const numeros = numerosCanonicos(contatos.map(({ telefone }) => telefone));
    const contatosLidos =
      banco && numeros.length
        ? await banco
            .contatosPorNumeros(variantesLocais(numeros))
            .catch(() => null)
        : undefined;
    const anteriores = new Set<string>();
    const primeiraLeitura: bigint[] = [];
    const releituras: bigint[] = [];
    for (const id of selecionados) {
      const daPessoa = numerosCanonicos(
        contatos
          .filter(({ pessoaId }) => pessoaId === id)
          .map(({ telefone }) => telefone),
      );
      if (daPessoa.some((numero) => anteriores.has(numero)))
        releituras.push(id);
      else primeiraLeitura.push(id);
      for (const numero of daPessoa) anteriores.add(numero);
    }
    const sincronizar = (id: bigint, lidos?: ContatosLidos) =>
      sincronizarPessoaApchat(db, escritorioId, id, {
        ...opcoes,
        api,
        banco,
        espelho,
        contatosLidos: lidos,
        agora,
        origem: "SINCRONIZAR_TODOS",
      });
    const resultado = [];
    for (let i = 0; i < primeiraLeitura.length; i += 5)
      resultado.push(
        ...(await Promise.all(
          primeiraLeitura
            .slice(i, i + 5)
            .map((id) => sincronizar(id, contatosLidos)),
        )),
      );
    for (const id of releituras)
      resultado.push(
        await sincronizar(id, contatosLidos === null ? null : undefined),
      );
    return resultado;
  } finally {
    await externo?.fechar();
  }
}

export async function lerDetalheSincronizacaoApchat(
  ctx: ContextoContatosApchat,
  pessoaId: bigint,
) {
  const { db, agora } = ctx;
  const escritorioId = BigInt(ctx.escritorioId);
  const [cadastro] = await db
    .select({
      id: pessoa.id,
      nome: pessoa.nome,
      telefone: pessoa.telefone,
      email: pessoa.email,
      cpfCnpj: pessoa.cpfCnpj,
    })
    .from(pessoa)
    .where(
      and(
        eq(pessoa.escritorioId, escritorioId),
        eq(pessoa.id, pessoaId),
        isNull(pessoa.excluidoEm),
      ),
    );
  if (!cadastro)
    throw new ErroNegocio(
      "pessoa_nao_encontrada",
      "Pessoa não encontrada.",
      404,
    );

  const [contatos, historico] = await Promise.all([
    db
      .select()
      .from(pessoaContato)
      .where(
        and(
          eq(pessoaContato.escritorioId, escritorioId),
          eq(pessoaContato.pessoaId, pessoaId),
        ),
      )
      .orderBy(desc(pessoaContato.principal), asc(pessoaContato.id)),
    db
      .select({
        id: apchatContatoLog.id,
        situacao: apchatContatoLog.situacao,
        operacao: apchatContatoLog.operacao,
        numero: apchatContatoLog.numero,
        mensagem: apchatContatoLog.mensagem,
        data: apchatContatoLog.criadoEm,
      })
      .from(apchatContatoLog)
      .where(
        and(
          eq(apchatContatoLog.escritorioId, escritorioId),
          eq(apchatContatoLog.pessoaId, pessoaId),
        ),
      )
      .orderBy(desc(apchatContatoLog.id))
      .limit(10),
  ]);
  const [numero] = numerosCanonicos(contatos.map(({ telefone }) => telefone));
  const [referencia] = numero
    ? await contatosDoNumero(db, escritorioId, numero)
    : [];
  const preparado =
    referencia && numero ? corpoDoContato(referencia, numero, agora) : null;
  const externo = preparado
    ? await carregarIntegracaoContatos(db, escritorioId).catch(() => null)
    : null;
  try {
    let remoto: ContatoApchat | null = null;
    let consulta = "INDISPONIVEL";
    if (preparado && externo) {
      const achado = await buscarPelaApi(externo.api, preparado.number).catch(
        () => undefined,
      );
      consulta =
        achado === null
          ? "NAO_ENCONTRADO"
          : (achado?.resposta.situacao ?? "INDISPONIVEL");
      if (achado?.resposta.situacao === "OK") {
        const dados = objeto(
          achado.resposta.dados.data ?? achado.resposta.dados,
        );
        const campo = (chave: string) =>
          typeof dados[chave] === "string"
            ? dados[chave].slice(0, 255)
            : undefined;
        remoto = {
          number: achado.variante,
          name: campo("name") ?? "",
          email: campo("email"),
          businessName: campo("businessName"),
          firstName: campo("firstName"),
          lastName: campo("lastName"),
          cpf: campo("cpf"),
          birthdayDate: campo("birthdayDate"),
        };
      }
    }
    return {
      pessoa: cadastro,
      historico,
      preparado,
      remoto,
      consulta,
    };
  } finally {
    await externo?.fechar();
  }
}
