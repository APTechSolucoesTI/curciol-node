import type { TransactionSql } from "postgres";
import { normalizarTelefone } from "@curciol/shared/telefone";
import { hashSenha } from "@curciol/core/acesso";
import { copiarTabela, type CopiaTabela } from "../copiar-tabela.ts";
import { identificarEscritorioLegado } from "../escritorio-legado.ts";
import { mapearLookup, mapas } from "../mapas/index.ts";
import { codigoLegado } from "../mapas/sql.ts";
import { registrarQuarentena } from "../quarentena.ts";
import { transformarColuna } from "../transformacoes-sql.ts";
import type { Etapa } from "./tipos.ts";

const copias: readonly CopiaTabela[] = [
  {
    origem: "pessoa_endereco",
    substituir: {
      cep: (tx) => {
        const digitos = transformarColuna(tx, "l.cep", "digitos");
        return tx`case when length(${digitos}) = 8 then ${digitos} else l.cep end`;
      },
    },
  },
  {
    origem: "pessoa_representantes_legais",
    renomear: { criado_em: "created_at" },
  },
  { origem: "especialidade" },
  { origem: "pessoa_especialidade" },
  {
    origem: "classificacoes",
    substituir: { codigo: (tx) => codigoLegado(tx, "classificacoes") },
  },
  { origem: "classificacoes_cliente" },
  { origem: "parceiro" },
  { origem: "escritorio_parceiro" },
];
const tabelas = [
  "sexo",
  "nacionalidade",
  "estado_civil",
  "tipo_profissional",
  "situacao_profissional",
  "tipo_pessoa",
  "pessoa_papel_tipo",
  "pessoa",
  "pessoa_grupo",
  "pessoa_contato",
  ...copias.map(({ origem }) => origem),
  "portal_acesso",
];

async function importarCatalogos(tx: TransactionSql, escritorioId: string) {
  for (const tabela of ["sexo", "nacionalidade", "estado_civil"]) {
    await tx`insert into public.${tx(tabela)} (id, nome)
      select id, normalize(nome, NFC) from legacy.${tx(tabela)} order by id on conflict do nothing`;
  }
  await tx`
    insert into etl.quarentena (tabela, legacy_id, motivo, aceita)
    select 'nacionalidade', l.id::text,
      'Nome de nacionalidade idêntico ao registro já representado no destino.', true
    from legacy.nacionalidade l
    join public.nacionalidade n on n.nome = normalize(l.nome, NFC) and n.id <> l.id
    on conflict do nothing
  `;
  for (const tabela of ["tipo_profissional", "situacao_profissional"]) {
    await tx`insert into public.${tx(tabela)} (id, escritorio_id, nome)
      select id, ${escritorioId}::bigint, normalize(nome, NFC)
      from legacy.${tx(tabela)} order by id on conflict do nothing`;
  }
  const tipos = await tx<
    { id: string; nome: string }[]
  >`select id::text, nome from legacy.tipo_pessoa`;
  for (const { id, nome } of tipos) {
    const sigla = mapearLookup(
      "tipo_pessoa",
      BigInt(id),
      nome,
      mapas.tipo_pessoa,
    );
    await tx`insert into public.tipo_pessoa (id, escritorio_id, nome, sigla)
      values (${id}::bigint, ${escritorioId}::bigint, normalize(${nome}, NFC), ${sigla})`;
  }
  const grupos = await tx<
    { id: string; nome: string; cor: string }[]
  >`select id::text, nome, cor from legacy.grupo`;
  for (const { id, nome, cor } of grupos) {
    const codigo = mapearLookup("grupo", BigInt(id), nome, mapas.grupo);
    await tx`insert into public.pessoa_papel_tipo (id, escritorio_id, codigo, nome, cor)
      values (${id}::bigint, ${escritorioId}::bigint, ${codigo}, normalize(${nome}, NFC), ${cor})`;
  }
}

async function importarCadastros(tx: TransactionSql, escritorioId: string) {
  await tx`
    create temporary table etl_telefone_pessoa (id bigint primary key, telefone text) on commit drop
  `;
  const telefones = await tx<{ id: string; telefone: string }[]>`
    select id::text, telefone from legacy.pessoa where nullif(btrim(telefone), '') is not null
  `;
  for (let inicio = 0; inicio < telefones.length; inicio += 500) {
    const lote = telefones
      .slice(inicio, inicio + 500)
      .map(({ id, telefone }) => ({
        id,
        telefone: normalizarTelefone(telefone) ?? null,
      }));
    await tx`insert into etl_telefone_pessoa ${tx(lote, "id", "telefone")}`;
  }
  await tx`
    insert into public.pessoa (id, escritorio_id, tipo_pessoa_id, nome, nome_busca,
      email, telefone, aceita_receber_mensagens_whatsapp, dt_nascimento_abertura, dt_falecimento,
      cpf_cnpj, rg_ie, orgao_emissor, sexo_id, nacionalidade_id, estado_civil_id, profissao,
      nit, ctps, situacao_profissional_id, orgao, unidade, observacao, tratamento,
      tipo_profissional_id, orgao_registro_profissional, registro_profissional, idapchat, criado_em, atualizado_em)
    select l.id, tp.escritorio_id, tp.id, normalize(l.nome, NFC), normalize(l.nome_busca, NFC),
      l.email, t.telefone, ${transformarColuna(tx, "l.aceita_receber_mensagen_whatsapp", "booleano")},
      l.dt_nascimento_abertura, l.dt_falecimento, ${transformarColuna(tx, "l.cpf_cnpj", "digitos")},
      l.rg_ie, l.orgao_emissor, l.sexo_id, n.id, l.estado_civil_id, l.profissao,
      l.nit, l.ctps, l.situacao_profissional_id, l.orgao, l.unidade, l.observacao, l.tratamento,
      l.tipo_profissional_id, l.orgao_registro_profissional, l.registro_profissional, l.idapchat,
      coalesce(${transformarColuna(tx, "l.data_criacao", "hora-sp")}, now()),
      ${transformarColuna(tx, "l.data_modificacao", "hora-sp")}
    from legacy.pessoa l
    join public.tipo_pessoa tp on tp.id = l.tipo_pessoa_id and tp.escritorio_id = ${escritorioId}::bigint
    left join etl_telefone_pessoa t on t.id = l.id
    left join public.sexo s on s.id = l.sexo_id
    left join legacy.nacionalidade nacionalidade_origem on nacionalidade_origem.id = l.nacionalidade_id
    left join public.nacionalidade n on n.nome = normalize(nacionalidade_origem.nome, NFC)
    left join public.estado_civil ec on ec.id = l.estado_civil_id
    left join public.tipo_profissional prof on prof.id = l.tipo_profissional_id and prof.escritorio_id = tp.escritorio_id
    left join public.situacao_profissional sit on sit.id = l.situacao_profissional_id and sit.escritorio_id = tp.escritorio_id
    where nullif(btrim(l.nome), '') is not null and (t.id is null or t.telefone is not null)
      and ${transformarColuna(tx, "l.aceita_receber_mensagen_whatsapp", "booleano")} is not null
      and l.sexo_id is not distinct from s.id and (l.nacionalidade_id is null or n.id is not null)
      and l.estado_civil_id is not distinct from ec.id
      and l.tipo_profissional_id is not distinct from prof.id
      and l.situacao_profissional_id is not distinct from sit.id
    order by l.id on conflict do nothing
  `;
  await tx`
    insert into public.pessoa_grupo (id, escritorio_id, pessoa_id, grupo_id, cor)
    select l.id, p.escritorio_id, p.id, g.id, coalesce(l.cor, '#ffffff')
    from legacy.pessoa_grupo l join public.pessoa p on p.id = l.pessoa_id and p.escritorio_id = ${escritorioId}::bigint
    join public.pessoa_papel_tipo g on g.id = l.grupo_id and g.escritorio_id = p.escritorio_id
    order by l.id on conflict do nothing
  `;
  for (const tabela of ["pessoa", "pessoa_grupo"]) {
    await tx`
      insert into etl.quarentena (tabela, legacy_id, motivo)
      select ${tabela}, l.id::text, 'Cadastro inválido, duplicado ou referência ausente.'
      from legacy.${tx(tabela)} l where not exists (
        select 1 from public.${tx(tabela)} p where p.id = l.id and p.escritorio_id = ${escritorioId}::bigint
      ) on conflict do nothing
    `;
  }
  await tx`drop table etl_telefone_pessoa`;
}

async function importarContatos(tx: TransactionSql, escritorioId: string) {
  const contatos = await tx<{ id: string; telefone: string | null }[]>`
    select id::text, nullif(btrim(telefone), '') as telefone from legacy.pessoa_contato order by id
  `;
  for (const contato of contatos) {
    const telefone = contato.telefone
      ? (normalizarTelefone(contato.telefone) ?? contato.telefone)
      : null;
    const [inserido] = await tx`
      insert into public.pessoa_contato (id, escritorio_id, pessoa_id, descricao, telefone,
        email, principal, nome, representante_id, idapchat, criado_em, atualizado_em)
      select l.id, p.escritorio_id, p.id, l.descricao, ${telefone}, l.email,
        ${transformarColuna(tx, "l.principal", "booleano")}, normalize(l.nome, NFC),
        l.representante_id, l.idapchat, coalesce(${transformarColuna(tx, "l.created_at", "hora-sp")}, now()),
        ${transformarColuna(tx, "l.updated_at", "hora-sp")}
      from legacy.pessoa_contato l
      join public.pessoa p on p.id = l.pessoa_id and p.escritorio_id = ${escritorioId}::bigint
      left join public.pessoa r on r.id = l.representante_id and r.escritorio_id = p.escritorio_id
      where l.id = ${contato.id}::integer and l.representante_id is not distinct from r.id
        and ${transformarColuna(tx, "l.principal", "booleano")} is not null
      on conflict do nothing returning id
    `;
    if (!inserido)
      await registrarQuarentena(
        tx,
        "pessoa_contato",
        contato.id,
        "Vínculo inválido ou contato principal duplicado.",
      );
  }
}

async function importarPortal(tx: TransactionSql, escritorioId: string) {
  const clientes = await tx<
    { id: string; login: string; documento: string | null; senha: string }[]
  >`
    select l.id::text, l.usuario as login, p.cpf_cnpj as documento, l.senha from legacy.pessoa l
    join public.pessoa p on p.id = l.id and p.escritorio_id = ${escritorioId}::bigint
    where nullif(l.senha, '') is not null and l.usuario ~ '^[0-9]+$' and exists (
      select 1 from public.pessoa_grupo pg join public.pessoa_papel_tipo g
        on g.id = pg.grupo_id and g.escritorio_id = pg.escritorio_id
      where pg.pessoa_id = p.id and pg.escritorio_id = p.escritorio_id and g.codigo = 'cliente'
    ) order by l.id
  `;
  for (const cliente of clientes) {
    if (
      cliente.login !== cliente.documento ||
      !/^\d{11}(?:\d{3})?$/.test(cliente.login)
    ) {
      await registrarQuarentena(
        tx,
        "portal_acesso",
        cliente.id,
        "Usuário legado do portal divergente do documento válido.",
      );
      continue;
    }
    await tx`
      insert into public.portal_acesso (escritorio_id, pessoa_id, login, senha_hash, senha_algoritmo)
      values (${escritorioId}::bigint, ${cliente.id}::bigint, ${cliente.login},
        ${await hashSenha(cliente.senha)}, 'argon2id')
    `;
  }
}

export const pessoas: Etapa = {
  numero: "03",
  nome: "pessoas",
  tabelas,
  async limpar(tx) {
    // O vínculo de usuário aponta para pessoa. A limpeza do cadastro preserva usuários e grupos já importados.
    const escritorio = await identificarEscritorioLegado(tx);
    await tx`update public.usuario u set pessoa_id = null
      where exists (select 1 from public.pessoa p where p.id = u.pessoa_id and p.escritorio_id = ${escritorio}::bigint)`;
    for (const tabela of [...tabelas].reverse()) {
      if (
        tabela === "sexo" ||
        tabela === "nacionalidade" ||
        tabela === "estado_civil"
      ) {
        await tx`delete from public.${tx(tabela)}`;
      } else {
        await tx`delete from public.${tx(tabela)} where escritorio_id = ${escritorio}::bigint`;
      }
    }
  },
  async importar(tx) {
    const escritorio = await identificarEscritorioLegado(tx);
    await importarCatalogos(tx, escritorio);
    await importarCadastros(tx, escritorio);
    await importarContatos(tx, escritorio);
    for (const copia of copias) await copiarTabela(tx, copia, escritorio);
    await importarPortal(tx, escritorio);
    await tx`update public.usuario u set pessoa_id = correspondencias.pessoa_id
      from (
        select l.system_users_id, min(p.id) as pessoa_id
        from legacy.pessoa l join public.pessoa p on p.id = l.id and p.escritorio_id = ${escritorio}::bigint
        where l.system_users_id is not null group by l.system_users_id having count(*) = 1
      ) correspondencias
      where u.id = correspondencias.system_users_id`;
  },
};
