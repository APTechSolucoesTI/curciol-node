import type { TransactionSql } from "postgres";
import { normalizarTelefone } from "@curciol/shared/telefone";
import { editarSmtp } from "@curciol/shared/email";
import { cifrar } from "@curciol/core/cripto";
import { ErroEtl } from "../erro.ts";
import { mapearLookup, mapas } from "../mapas/index.ts";
import { programasLegados } from "../mapas/programas.ts";
import { registrarQuarentena } from "../quarentena.ts";
import { classificarSenhaEquipe } from "../transformacoes.ts";
import { transformarColuna } from "../transformacoes-sql.ts";
import type { Etapa } from "./tipos.ts";

async function importarGeografia(tx: TransactionSql) {
  await tx`
    insert into public.estado (id, nome, sigla, codigo_ibge, exterior, criado_em, atualizado_em)
    select id, normalize(nome, NFC), sigla, nullif(btrim(codigo_ibge), '0'),
      btrim(codigo_ibge) is not distinct from '0',
      coalesce(${transformarColuna(tx, "data_criacao", "hora-sp")}, now()),
      ${transformarColuna(tx, "data_modificacao", "hora-sp")}
    from legacy.estado order by id on conflict do nothing
  `;
  await tx`
    insert into public.cidade (id, nome, estado_id, codigo_ibge, criado_em, atualizado_em)
    select c.id, normalize(c.nome, NFC), c.estado_id, nullif(btrim(c.codigo_ibge), '0'),
      coalesce(${transformarColuna(tx, "c.data_criacao", "hora-sp")}, now()),
      ${transformarColuna(tx, "c.data_modificacao", "hora-sp")}
    from legacy.cidade c join public.estado e on e.id = c.estado_id
    order by c.id on conflict do nothing
  `;
  for (const tabela of ["estado", "cidade"]) {
    await tx`
      insert into etl.quarentena (tabela, legacy_id, motivo)
      select ${tabela}, l.id::text, 'Cadastro duplicado ou referência geográfica ausente.'
      from legacy.${tx(tabela)} l where not exists (select 1 from public.${tx(tabela)} p where p.id = l.id)
      on conflict do nothing
    `;
  }
}

type EscritorioLegado = {
  id: string;
  telefone: string;
  token_apchat: string | null;
  url_apchat: string | null;
  url_tela_apchat: string | null;
  webhook_apchat_chave: string | null;
  webhook_apchat_ips: string | null;
  token_apmail: string | null;
  url_apmail: string | null;
  apmail_email_integracao: string | null;
};

async function importarEscritorios(tx: TransactionSql) {
  const escritorios = await tx<EscritorioLegado[]>`
    select id::text, telefone, token_apchat, url_apchat, url_tela_apchat,
      webhook_apchat_chave, webhook_apchat_ips, token_apmail, url_apmail, apmail_email_integracao
    from legacy.escritorio order by id
  `;
  for (const e of escritorios) {
    const telefone = normalizarTelefone(e.telefone);
    if (!telefone) {
      await registrarQuarentena(tx, "escritorio", e.id, "Telefone inválido.");
      continue;
    }
    const [escritorio] = await tx`
      insert into public.escritorio (id, codigo, system_unit_id, cidade_id, nome, cnpj, telefone,
        email, endereco, bairro, cep, numero, complemento, url_sistema, url_apchat,
        url_tela_apchat, webhook_apchat_ips, url_apmail, apchat_abrir_app, apmail_abrir_app,
        apmail_email_integracao, criado_em, atualizado_em)
      select l.id, 'legado-' || l.id, l.system_unit_id, c.id, normalize(l.nome, NFC),
        regexp_replace(l.cnpj, '[^0-9]', '', 'g'), ${telefone}, l.email, l.endereco, l.bairro,
        regexp_replace(l.cep, '[^0-9]', '', 'g'), l.numero, l.complemento, l.url_sistema,
        l.url_apchat, l.url_tela_apchat, l.webhook_apchat_ips, l.url_apmail,
        ${transformarColuna(tx, "l.apchat_abrir_app", "booleano")},
        ${transformarColuna(tx, "l.apmail_abrir_app", "booleano")}, l.apmail_email_integracao,
        coalesce(${transformarColuna(tx, "l.data_criacao", "hora-sp")}, now()),
        ${transformarColuna(tx, "l.data_modificacao", "hora-sp")}
      from legacy.escritorio l join public.cidade c on c.id = l.cidade_id
      where l.id = ${e.id}::integer on conflict do nothing returning id
    `;
    if (!escritorio) {
      await registrarQuarentena(
        tx,
        "escritorio",
        e.id,
        "Cidade ausente ou unidade duplicada.",
      );
      continue;
    }
    if (e.token_apchat && e.url_apchat) {
      const config = {
        urlApi: e.url_apchat,
        urlTela: e.url_tela_apchat ?? undefined,
      };
      const segredo = {
        token: e.token_apchat,
        chaveWebhook: e.webhook_apchat_chave ?? undefined,
        ipsWebhook: e.webhook_apchat_ips?.split(/[,\s]+/).filter(Boolean),
      };
      await tx`insert into public.escritorio_integracao (escritorio_id, tipo, config, segredo_cifrado)
        values (${e.id}::bigint, 'apchat', ${tx.json(config)}, ${cifrar(JSON.stringify(segredo))})`;
    }
    if (e.token_apmail && e.url_apmail) {
      await tx`insert into public.escritorio_integracao (escritorio_id, tipo, config, segredo_cifrado)
        values (${e.id}::bigint, 'apmail', ${tx.json({
          baseUrl: e.url_apmail,
          emailIntegracao: e.apmail_email_integracao,
        })}, ${cifrar(e.token_apmail)})`;
    }
  }
}

async function importarUsuarios(tx: TransactionSql) {
  const usuarios = await tx<
    {
      id: string;
      nome: string;
      login: string;
      email: string | null;
      senha: string;
      ativo: string | null;
    }[]
  >`
    select id::text, normalize(name, NFC) as nome, btrim(login) as login,
      nullif(btrim(email), '') as email, password as senha, upper(btrim(active)) as ativo
    from legacy.system_users order by id
  `;
  for (const { id, nome, login, email, senha, ativo } of usuarios) {
    const credenciais = classificarSenhaEquipe(senha);
    if (
      !credenciais ||
      !login ||
      !["Y", "N", "S", "T", "F"].includes(ativo ?? "")
    ) {
      await registrarQuarentena(
        tx,
        "system_users",
        id,
        "Credencial, login ou estado inválido.",
      );
      continue;
    }
    const inseridos = await tx`insert into public.usuario
      ${tx({ id, nome, login, email, ativo: ["Y", "S", "T"].includes(ativo!), ...credenciais })}
      on conflict do nothing returning id`;
    if (!inseridos.length)
      await registrarQuarentena(
        tx,
        "system_users",
        id,
        "Login ou e-mail duplicado.",
      );
  }
  await tx`
    with unidades as (
      select id as usuario_id, system_unit_id, true as preferida from legacy.system_users
      union all
      select system_user_id, system_unit_id, false from legacy.system_user_unit
    ), mapeadas as (
      select u.id as usuario_id, e.id as escritorio_id, bool_or(l.preferida) as preferida
      from unidades l
      join public.usuario u on u.id = l.usuario_id
      join public.escritorio e on e.system_unit_id = l.system_unit_id
      group by u.id, e.id
    )
    insert into public.usuario_escritorio (usuario_id, escritorio_id, padrao)
    select usuario_id, escritorio_id,
      row_number() over (partition by usuario_id order by preferida desc, escritorio_id) = 1
    from mapeadas
  `;
}

async function importarSmtp(tx: TransactionSql) {
  const configuracoes = await tx<
    {
      id: string;
      escritorio_id: string;
      porta: string | null;
      usuario: string | null;
      senha: string | null;
      host: string | null;
      email: string | null;
      nome: string | null;
    }[]
  >`
    select l.id::text, e.id::text as escritorio_id, l.port as porta, l.username as usuario,
      l.password as senha, l.host, lower(btrim(l.from_email)) as email, l.from_name as nome
    from legacy.email_config l join public.escritorio e on e.id = l.escritorio_id
    order by l.id desc
  `;
  for (const l of configuracoes) {
    const validacao = editarSmtp.safeParse({
      host: l.host,
      porta: Number(l.porta),
      usuario: l.usuario,
      senha: l.senha,
      emailRemetente: l.email,
      nomeRemetente: l.nome,
    });
    if (!validacao.success || !validacao.data.senha) {
      await registrarQuarentena(
        tx,
        "email_config",
        l.id,
        "Configuração SMTP inválida.",
      );
      continue;
    }
    const { senha, ...config } = validacao.data;
    const [smtp] = await tx`
      insert into public.escritorio_integracao (escritorio_id, tipo, config, segredo_cifrado)
      values (${l.escritorio_id}::bigint, 'smtp', ${tx.json(config)}, ${cifrar(JSON.stringify({ senha }))})
      on conflict do nothing returning id
    `;
    if (!smtp)
      await registrarQuarentena(
        tx,
        "email_config",
        l.id,
        "Configuração SMTP duplicada para o escritório.",
      );
  }
}

async function importarPermissoes(tx: TransactionSql) {
  const grupos = await tx<{ id: string; nome: string }[]>`
    select id::text, normalize(name, NFC) as nome from legacy.system_group order by id
  `;
  for (const { id, nome } of grupos) {
    const codigo = mapearLookup(
      "system_group",
      BigInt(id),
      nome,
      mapas.system_group,
    );
    await tx`insert into public.grupo (id, nome, codigo) values (${id}::bigint, ${nome}, ${codigo})
      on conflict do nothing`;
  }
  await tx`insert into public.grupo (id, nome, codigo)
    select coalesce(max(id), 0) + 1, 'Sócio', 'socio' from public.grupo on conflict (codigo) do nothing`;
  await tx`insert into public.usuario_grupo (usuario_id, grupo_id)
    select u.id, g.id from legacy.system_user_group l
    join public.usuario u on u.id = l.system_user_id
    join public.grupo g on g.id = l.system_group_id on conflict do nothing`;
  const permissoes = await tx<
    {
      id: string;
      origem: string;
      titular: string | null;
      controller: string | null;
    }[]
  >`
    select l.id::text, 'system_group_program' as origem, g.id::text as titular, p.controller
      from legacy.system_group_program l
      left join public.grupo g on g.id = l.system_group_id
      left join legacy.system_program p on p.id = l.system_program_id
    union all
    select l.id::text, 'system_user_program', u.id::text, p.controller
      from legacy.system_user_program l
      left join public.usuario u on u.id = l.system_user_id
      left join legacy.system_program p on p.id = l.system_program_id
    order by origem, id
  `;
  for (const p of permissoes) {
    const programa =
      p.controller && Object.hasOwn(programasLegados, p.controller)
        ? programasLegados[p.controller]
        : undefined;
    if (!programa || !p.titular) {
      await registrarQuarentena(
        tx,
        p.origem,
        p.id,
        "Programa legado ou titular sem correspondência confirmada.",
      );
      continue;
    }
    const [codigo, nome, modulo] = programa;
    await tx`insert into public.programa (codigo, nome, modulo, acoes)
      values (${codigo}, ${nome}, ${modulo}, array['ver']) on conflict do nothing`;
    const porGrupo = p.origem === "system_group_program";
    const destino = tx(porGrupo ? "grupo_programa" : "usuario_programa");
    const vinculo = tx(porGrupo ? "grupo_id" : "usuario_id");
    await tx`insert into public.${destino} (${vinculo}, programa_id, acoes)
      select ${p.titular}::bigint, id, array['ver'] from public.programa where codigo = ${codigo} on conflict do nothing`;
  }
}

export const escritorioUsuarios: Etapa = {
  numero: "02",
  nome: "escritorio-usuarios",
  tabelas: [
    "estado",
    "cidade",
    "escritorio",
    "escritorio_integracao",
    "usuario",
    "usuario_escritorio",
    "grupo",
    "programa",
    "grupo_programa",
    "usuario_grupo",
    "usuario_programa",
  ],
  origens: [
    "system_users",
    "system_group_program",
    "system_user_program",
    "email_config",
  ],
  async importar(tx) {
    await importarGeografia(tx);
    await importarEscritorios(tx);
    await importarSmtp(tx);
    await importarUsuarios(tx);
    await importarPermissoes(tx);
    const [disponivel] = await tx`select 1 from public.escritorio limit 1`;
    if (!disponivel)
      throw new ErroEtl("Nenhum escritório válido para continuar a migração.");
  },
};
