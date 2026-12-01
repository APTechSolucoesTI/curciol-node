import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { MAX_ARQUIVO } from "@curciol/core/arquivos";
import { sanitizarTemplateEmail } from "@curciol/core/email";
import type { TransactionSql } from "postgres";
import { registrarQuarentena } from "./quarentena.ts";

type Imagem = { id: string; caminho: string; mime: string; tamanho: number };
type ImportarImagem = (
  id: string,
  campo: string,
  caminho: string,
) => Promise<Imagem | null>;

export const tabelasDeAssinatura = [
  "email_assinatura",
  "email_assinatura_versao",
] as const;
const tabelasVinculadas = [
  "template_escritorio",
  "mensagem",
  "mensagem_agendada",
];
const caminhosLegados =
  /\bsrc\s*=\s*(["'])(?:\.\/)?(assinaturas\/[a-f0-9]{40}\.(?:png|jpe?g|gif))\1/gi;

export async function desvincularAssinaturas(
  tx: TransactionSql,
  escritorio: string,
) {
  for (const tabela of tabelasVinculadas) {
    if (tabela === "template_escritorio") {
      await tx`update public.template_escritorio set assinatura_id = null, assinatura_versao_id = null
        where escritorio_id = ${escritorio}::bigint and (assinatura_id is not null or assinatura_versao_id is not null)`;
    } else {
      await tx`update public.${tx(tabela)} set assinatura_id = null
        where escritorio_id = ${escritorio}::bigint and assinatura_id is not null`;
    }
  }
}

export async function importarAssinaturas(
  tx: TransactionSql,
  escritorio: string,
  pastaDestino: string,
  importarImagem: ImportarImagem,
) {
  const linhas = await tx<
    {
      id: string;
      nome: string;
      tipo: string;
      html: string;
      criado_por: string | null;
    }[]
  >`
    select id::text, nome_original as nome, tipo, html, system_user_id::text as criado_por
    from legacy.email_assinatura order by criado_em, id
  `;
  if (!linhas.length) return;
  const [configuracao] = await tx<
    { email: string | null; versao_padrao: string | null }[]
  >`
    select lower(nullif(btrim(coalesce(i.config->>'emailRemetente', e.email)), '')) as email,
      (select l.assinatura_id::text from legacy.email_config l
        where l.escritorio_id = e.id
          and lower(btrim(l.from_email)) = lower(btrim(coalesce(i.config->>'emailRemetente', e.email)))
        order by l.id desc limit 1) as versao_padrao
    from public.escritorio e left join public.escritorio_integracao i
      on i.escritorio_id = e.id and i.tipo = 'smtp' where e.id = ${escritorio}::bigint
  `;
  let assinaturaId: string | undefined;
  let ultimaVersao: string | undefined;
  let versaoConfigurada: string | undefined;
  for (const linha of linhas) {
    const nome = linha.nome.trim();
    if (!configuracao?.email || !nome) {
      await registrarQuarentena(
        tx,
        "email_assinatura",
        linha.id,
        "Remetente ou nome da assinatura inválido.",
      );
      continue;
    }
    const referencias = [...linha.html.matchAll(caminhosLegados)];
    let arquivoId: string | null = null;
    let html = linha.html;
    if (linha.tipo === "IMAGEM") {
      const referencia =
        referencias.length === 1 ? referencias[0][2] : undefined;
      const imagem = referencia
        ? await importarImagem(linha.id, "arquivo_id", referencia)
        : null;
      if (!imagem) {
        await registrarQuarentena(
          tx,
          "email_assinatura",
          linha.id,
          "Imagem da assinatura ausente ou inválida.",
        );
        continue;
      }
      arquivoId = imagem.id;
      html = '<img src="cid:assinatura-curciol" alt="Assinatura">';
    } else {
      let total = 0;
      for (const [posicao, correspondencia] of referencias.entries()) {
        const imagem = await importarImagem(
          linha.id,
          `html_${posicao}`,
          correspondencia[2],
        );
        if (!imagem || total + imagem.tamanho > MAX_ARQUIVO) {
          await registrarQuarentena(
            tx,
            "email_assinatura",
            linha.id,
            "Imagem de assinatura HTML ausente ou inválida.",
          );
          html = html.replace(correspondencia[0], "");
          continue;
        }
        total += imagem.tamanho;
        const dados = await readFile(resolve(pastaDestino, imagem.caminho));
        html = html.replace(
          correspondencia[0],
          `src="data:${imagem.mime};base64,${dados.toString("base64")}"`,
        );
      }
      html = sanitizarTemplateEmail(html);
      if (!html.trim()) {
        await registrarQuarentena(
          tx,
          "email_assinatura",
          linha.id,
          "Assinatura HTML vazia.",
        );
        continue;
      }
    }
    if (!assinaturaId) {
      const [assinatura] = await tx<{ id: string }[]>`
        insert into public.email_assinatura (id, escritorio_id, email_remetente)
        values (${linha.id}::bigint, ${escritorio}::bigint, ${configuracao.email}) returning id::text
      `;
      assinaturaId = assinatura.id;
    }
    await tx`
      insert into public.email_assinatura_versao
        (id, escritorio_id, assinatura_id, arquivo_id, nome_original, tipo, html, padrao, criado_por, criado_em)
      select l.id, ${escritorio}::bigint, ${assinaturaId}::bigint, ${arquivoId}::uuid,
        ${nome}, l.tipo, ${html}, false, ${linha.criado_por}::bigint,
        l.criado_em at time zone 'America/Sao_Paulo'
      from legacy.email_assinatura l where l.id = ${linha.id}::bigint
    `;
    ultimaVersao = linha.id;
    if (linha.id === configuracao.versao_padrao) versaoConfigurada = linha.id;
  }
  if (!ultimaVersao) return;
  await tx`
    update public.email_assinatura_versao set padrao = true
    where escritorio_id = ${escritorio}::bigint and id = ${versaoConfigurada ?? ultimaVersao}::bigint
  `;
  for (const tabela of tabelasVinculadas) {
    const versao =
      tabela === "template_escritorio"
        ? tx`, assinatura_versao_id = a.id`
        : tx``;
    await tx`
      update public.${tx(tabela)} p set assinatura_id = a.assinatura_id ${versao}
      from legacy.${tx(tabela)} l join public.email_assinatura_versao a
        on a.id = l.assinatura_id and a.escritorio_id = ${escritorio}::bigint
      where p.id = l.id and p.escritorio_id = a.escritorio_id
    `;
  }
}
