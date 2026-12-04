import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ErroEtl } from "../src/erro.ts";
import { lookups } from "../src/etapas/01-lookups.ts";
import { etapas } from "../src/etapas/index.ts";
import { arquivos } from "../src/etapas/11-arquivos.ts";
import { verificarSenha } from "@curciol/core/acesso";
import { decifrar } from "@curciol/core/cripto";
import { executarEtapas } from "../src/executar.ts";
import { mapas } from "../src/mapas/index.ts";
import {
  registrarArredondamentos,
  transformarColuna,
} from "../src/transformacoes-sql.ts";
import { copiarTabela } from "../src/copiar-tabela.ts";
import { coletarConferencia } from "../src/conferencia-dados.ts";
import { resultadoDaConferencia } from "../src/conferencia.ts";

const env = new URL("../../../.env", import.meta.url);
if (existsSync(env)) process.loadEnvFile(env);
const url = new URL(process.env.DATABASE_URL_TEST ?? "file:///");
const local =
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
  url.port === "5433";
const compose = url.hostname === "db-test" && ["", "5432"].includes(url.port);
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  !(local || compose) ||
  url.pathname !== "/curciol_test" ||
  url.search
) {
  throw new Error("Use o PostgreSQL isolado de testes para validar o ETL.");
}
const db = postgres(url.href, {
  max: 1,
  prepare: false,
  onnotice: () => undefined,
});
vi.stubEnv("APP_ENCRYPTION_KEY", randomBytes(32).toString("hex"));
beforeAll(async () => {
  await db`select pg_advisory_lock(1270015433)`;
}, 120_000);
afterAll(async () => {
  await db.end();
  vi.unstubAllEnvs();
});

describe("transação do ETL", () => {
  it("vincula fotos e anexos ao arquivo privado, põe ausentes em quarentena e reverte cópias", async () => {
    const raiz = fileURLToPath(new URL("../../../.tooling/", import.meta.url));
    await mkdir(raiz, { recursive: true });
    const base = await mkdtemp(join(raiz, "etl-arquivos-db-"));
    const entrada = join(base, "origem");
    const destino = join(base, "destino");
    const imagem = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bwcAAAAASUVORK5CYII=",
      "base64",
    );
    const docx = Buffer.from(
      "UEsDBAoAAAAIAOw9gV10JJxTuwAAAD4BAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbJWQuQ7CMAyGX6XKiqgRAwNquwArMPACVuq2EbkUuxxvT8o1sDHa//FZrk73SFzcnPVcq0EkrgFYD+SQyxDJZ6ULyaHkMfUQUZ+xJ1guFivQwQt5mcvUoZpqSx2OVordLa/ZBF+rRJZVsXkZJ1atMEZrNErW4eLbH8r8TShz8unhwUSeZYOCpjpcKCXTUnHEJHt0uQ6uIbXQBj26jCgn41+80HVG0zc/tcUUNDEb3ztbfhWHxn/ugOfbmgdQSwMECgAAAAgA7D2BXWF7L0OJAAAA8gAAAAsAAABfcmVscy8ucmVsc43POw4CIRAG4KsQDrCzWlgYoLLZ1ngBAsMjLo8MGPX2UlisxsJy5p98f0accdU9ltxCrI090pqb5KH3egRoJmDSbSoV80hcoaT7GMlD1eaqPcJ+ng9AW4MrsTXZYiWnxe44uzwr/mMX56LBUzG3hLn/qPi6GLImj13yeyEL9r2eBstBCfh4Ub0AUEsDBAoAAAAIAOw9gV05qW7iYAAAAHcAAAARAAAAd29yZC9kb2N1bWVudC54bWxFjTEOgCAMAL9ifIA1Dg4E+QsCooltCcWgv1cH43S53HC6Ks/uwEClOXEnUXVq11KSAhC3BrTScQr0tIUz2vJojlA5+5TZBZGNIu4w9P0IaDdqja5qZn+9TGA0fAr/ytxQSwECFAAKAAAACADsPYFddCScU7sAAAA+AQAAEwAAAAAAAAAAAAAAAAAAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAAoAAAAIAOw9gV1hey9DiQAAAPIAAAALAAAAAAAAAAAAAAAAAOwAAABfcmVscy8ucmVsc1BLAQIUAAoAAAAIAOw9gV05qW7iYAAAAHcAAAARAAAAAAAAAAAAAAAAAJ4BAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAwADALkAAAAtAgAAAAA=",
      "base64",
    );
    const pdf = Buffer.from("%PDF-1.4\n% exemplo fictício\n");
    const fim = new ErroEtl("Reverter o ensaio de arquivos.");
    const nomeImagem = "a".repeat(40) + ".png";
    const anteriorLegado = process.env.LEGADO_FILES_DIR;
    const anteriorDestino = process.env.FILES_DIR;
    let caminhoCopiado: string | undefined;
    try {
      process.env.LEGADO_FILES_DIR = entrada;
      process.env.FILES_DIR = destino;
      await mkdir(join(entrada, "files"), { recursive: true });
      await mkdir(join(entrada, "assinaturas"), { recursive: true });
      await writeFile(join(entrada, "files", "foto.png"), imagem);
      await writeFile(join(entrada, "files", "documento.docx"), docx);
      await writeFile(join(entrada, "files", "documento.pdf"), pdf);
      await writeFile(join(entrada, "assinaturas", nomeImagem), imagem);
      const carga = executarEtapas(
        db,
        [
          {
            numero: "00",
            nome: "origem-dos-arquivos",
            async importar(tx) {
              const dump = await readFile(
                new URL(
                  "../../../docs/banco/curciol-schema.sql",
                  import.meta.url,
                ),
                "utf8",
              );
              const tabelas = new Set([
                "escritorio",
                "pessoa",
                "email_assinatura",
                "email_config",
                "template_escritorio",
                "mensagem",
                "mensagem_agendada",
                ...(arquivos.origens ?? []),
                ...(arquivos.tabelas ?? []),
              ]);
              for (const tabela of tabelas) {
                const definicao = new RegExp(
                  `CREATE TABLE public\\.${tabela} \\(\\s*[\\s\\S]*?\\n\\);`,
                ).exec(dump)?.[0];
                if (definicao)
                  await tx.unsafe(
                    definicao.replace(
                      "CREATE TABLE public.",
                      "CREATE TABLE legacy.",
                    ),
                  );
              }
              await tx`truncate public.estado restart identity cascade`;
              await tx`insert into public.estado (id, nome, sigla) values (1, 'Teste', 'TT')`;
              await tx`insert into public.cidade (id, estado_id, nome, codigo_ibge) values (1, 1, 'Cidade fictícia', '9999999')`;
              await tx`insert into public.escritorio (id, codigo, cidade_id, nome, cnpj, telefone, email, endereco, bairro, cep)
              values (4, 'staging', 1, 'Equipe fictícia', '00000000000001', '5519900000000', 'equipe@example.invalid', 'Rua Fictícia', 'Bairro', '00000000')`;
              await tx`insert into public.tipo_pessoa (id, escritorio_id, nome, sigla) values (1, 4, 'Física', 'PF')`;
              await tx`insert into public.pessoa (id, escritorio_id, tipo_pessoa_id, nome) values (21, 4, 1, 'Cliente fictício')`;
              await tx`insert into public.tipo_atendimento (id, codigo, nome) values (1, 'AGENDADO', 'Agendado') on conflict do nothing`;
              await tx`insert into public.atendimento (id, escritorio_id, cliente_id, profissional_id, tipo_atendimento_id)
              values (11, 4, 21, 21, 1)`;
              await tx`insert into legacy.documento (id, atendimento_id, dt_preenchimento, filename)
              values (34, 11, '2024-01-10 10:00:00', 'files/documento')`;
              await tx`insert into legacy.pessoa (id, tipo_pessoa_id, nome, foto) values (21, 1, 'Cliente fictício', 'files/foto.png')`;
              await tx`insert into legacy.escritorio (id, system_unit_id, cidade_id, nome, cnpj, telefone, email, endereco, bairro, cep, logo_documento)
              values (4, 10, 1, 'Equipe fictícia', '00000000000001', '(19) 90000-0000', 'equipe@example.invalid',
                'Rua Fictícia', 'Bairro', '00000000', 'files/foto.png')`;
              await tx`insert into legacy.email_anexo (id, nome_original, caminho, tamanho)
              values (31, 'foto.png', 'files/foto.png', 10), (32, 'ausente.pdf', 'files/ausente.pdf', 10)`;
              await tx`insert into legacy.email_assinatura (id, nome_original, tipo, html)
              values (33, 'Assinatura.png', 'IMAGEM', ${'<img src="assinaturas/' + nomeImagem + '">'}),
                (35, 'Outra.html', 'HTML', '<p>Equipe</p><script>metadados()</script>')`;
              await tx`insert into legacy.email_config (id, escritorio_id, from_email, assinatura_id, smtp_auth)
              values (90, 4, 'equipe@example.invalid', 33, 'T')`;
              await tx`insert into etl.quarentena (tabela, legacy_id, motivo)
              values ('pessoa', '999', 'Cadastro inválido.')`;
            },
          },
          arquivos,
          arquivos,
          {
            numero: "12",
            nome: "conferencia-dos-arquivos",
            async importar(tx) {
              const registros =
                await tx`select p.foto_arquivo_id, ea.arquivo_id, a.caminho, a.sha256, e.logo_documento
              from public.pessoa p
              join public.email_anexo ea on ea.id = 31 and ea.escritorio_id = p.escritorio_id
              join public.arquivo a on a.id = p.foto_arquivo_id and a.escritorio_id = p.escritorio_id
              join public.escritorio e on e.id = p.escritorio_id
              where p.escritorio_id = 4 and p.id = 21`;
              expect(registros).toHaveLength(1);
              const linha = registros[0];
              expect(linha.foto_arquivo_id).toBe(linha.arquivo_id);
              expect(linha.logo_documento).toBe(linha.caminho);
              caminhoCopiado = join(destino, linha.caminho);
              expect(await readFile(caminhoCopiado)).toEqual(imagem);
              expect(
                await tx`select tabela, legacy_id from etl.quarentena where tabela = 'email_anexo'`,
              ).toEqual([{ tabela: "email_anexo", legacy_id: "32" }]);
              expect(
                await tx`select echo.email_remetente, v.tipo, v.html, a.mime
              from public.email_assinatura echo join public.email_assinatura_versao v
                on v.escritorio_id = echo.escritorio_id and v.assinatura_id = echo.id
              join public.arquivo a on a.id = v.arquivo_id and a.escritorio_id = v.escritorio_id
              where v.escritorio_id = 4 and v.id = 33`,
              ).toEqual([
                {
                  email_remetente: "equipe@example.invalid",
                  tipo: "IMAGEM",
                  html: '<img src="cid:assinatura-curciol" alt="Assinatura">',
                  mime: "image/png",
                },
              ]);
              expect(
                await tx`select legacy_id from etl.quarentena where tabela = 'pessoa'`,
              ).toEqual([{ legacy_id: "999" }]);
              expect(
                await tx`select id::text, padrao from public.email_assinatura_versao
              where escritorio_id = 4 order by id`,
              ).toEqual([
                { id: "33", padrao: true },
                { id: "35", padrao: false },
              ]);
              const [documento] =
                await tx`select x.caminho as docx, p.caminho as pdf from public.documento d
              join public.arquivo x on x.id = d.arquivo_docx_id and x.escritorio_id = d.escritorio_id
              join public.arquivo p on p.id = d.arquivo_pdf_id and p.escritorio_id = d.escritorio_id
              where d.id = 34 and d.escritorio_id = 4`;
              expect(await readFile(join(destino, documento.docx))).toEqual(
                docx,
              );
              expect(await readFile(join(destino, documento.pdf))).toEqual(pdf);
              throw fim;
            },
          },
        ],
        () => expect.unreachable("A fixture deve reverter."),
      );
      await carga.then(
        () => expect.unreachable("A fixture deve reverter."),
        (erro: unknown) => {
          if (erro !== fim) throw erro;
        },
      );
      expect(caminhoCopiado).toBeDefined();
      expect(existsSync(caminhoCopiado!)).toBe(false);
      expect(
        (
          await readdir(destino, { recursive: true, withFileTypes: true })
        ).filter((entrada) => entrada.isFile()),
      ).toEqual([]);
    } finally {
      if (anteriorLegado === undefined) delete process.env.LEGADO_FILES_DIR;
      else process.env.LEGADO_FILES_DIR = anteriorLegado;
      if (anteriorDestino === undefined) delete process.env.FILES_DIR;
      else process.env.FILES_DIR = anteriorDestino;
      await rm(base, { recursive: true, force: true });
    }
  }, 60_000);

  it("copia um lote tolerando registros inválidos e identifica o motivo da quarentena", async () => {
    const fim = new ErroEtl("Fim da fixture de lote.");
    await expect(
      executarEtapas(
        db,
        [
          {
            numero: "00",
            nome: "fixture-de-lote",
            async importar(tx) {
              await tx`create table legacy.etl_fixture_lote (id integer, ativo character(1), valor double precision,
              revisado character(1), data_criacao timestamp without time zone)`;
              await tx`create table public.etl_fixture_lote (id bigint primary key, escritorio_id bigint not null,
          ativo boolean not null, valor numeric(14,2) not null check (valor >= 0), revisado boolean, criado_em timestamptz)`;
              await tx`insert into legacy.etl_fixture_lote values
          (1, 'S', 1.255, null, '2024-01-10 07:30'), (2, 'F', -3, null, null),
          (3, 'X', 0, null, null), (4, 'F', 4, 'N', null), (5, 'S', 'NaN', null, null),
          (6, 'S', 8, 'X', null)`;
              await copiarTabela(tx, { origem: "etl_fixture_lote" }, "4");
              expect(
                await tx`select id::text, ativo, valor::text from public.etl_fixture_lote where escritorio_id = 4 order by id`,
              ).toEqual([
                { id: "1", ativo: true, valor: "1.26" },
                { id: "4", ativo: false, valor: "4.00" },
              ]);
              expect(
                await tx`select legacy_id from etl.quarentena where tabela = 'etl_fixture_lote' order by legacy_id`,
              ).toEqual([
                { legacy_id: "2" },
                { legacy_id: "3" },
                { legacy_id: "5" },
                { legacy_id: "6" },
              ]);
              throw fim;
            },
          },
        ],
        () => expect.unreachable("A fixture deve reverter."),
      ),
    ).rejects.toBe(fim);
  });

  it("13/RN-SEG-007 08/RN-CT-011 11/RN-POR-004: reimporta os domínios sem criar acessos indevidos ao portal", async () => {
    const dump = await readFile(
      new URL("../../../docs/banco/curciol-schema.sql", import.meta.url),
      "utf8",
    );
    const dumpLog = await readFile(
      new URL("../../../docs/banco/curciol_log-schema.sql", import.meta.url),
      "utf8",
    );
    const fim = new ErroEtl("Fim da fixture de usuários.");
    const carga = executarEtapas(
      db,
      [
        {
          numero: "00",
          nome: "legado-de-equipe",
          async importar(tx) {
            const tabelas = new Set([
              "estado",
              "cidade",
              "escritorio",
              "system_users",
              "system_user_unit",
              "system_group",
              "system_user_group",
              "system_program",
              "system_group_program",
              "system_user_program",
              "email_config",
              "pessoa",
              "pessoa_contato",
              "apchat_fila",
              "log_crontab",
              "grupo",
              "pessoa_grupo",
              "tipo_pessoa",
              "sexo",
              "nacionalidade",
              "estado_civil",
              "tipo_profissional",
              "situacao_profissional",
              ...Object.keys(mapas),
              ...etapas
                .filter(({ numero }) => numero >= "03" && numero <= "10")
                .flatMap(({ tabelas }) => tabelas ?? []),
            ]);
            tabelas.delete("pessoa_papel_tipo");
            tabelas.delete("portal_acesso");
            tabelas.delete("auditoria");
            tabelas.delete("log_acesso");
            tabelas.delete("job_execucao");
            tabelas.delete("processo_vinculo_historico");
            tabelas.delete("processo_publicacoes_historico");
            tabelas.delete("atendimento_ficha_historica");
            tabelas.delete("compromisso_historico");
            tabelas.delete("agendamento_historico");
            tabelas.delete("bloqueio_historico");
            tabelas.delete("agendamento_procedimento_historico");
            tabelas.delete("atendimento_procedimento_historico");
            tabelas.delete("lote_pagamento_item_historico");
            for (const tabela of tabelas) {
              const definicao = new RegExp(
                `CREATE TABLE public\\.${tabela} \\(\\s*[\\s\\S]*?\\n\\);`,
              ).exec(dump)?.[0];
              if (!definicao)
                throw new Error(`DDL ausente no dump para ${tabela}.`);
              await tx.unsafe(
                definicao.replace(
                  "CREATE TABLE public.",
                  "CREATE TABLE legacy.",
                ),
              );
            }
            for (const tabela of ["system_access_log", "system_change_log"]) {
              const definicao = new RegExp(
                `CREATE TABLE public\\.${tabela} \\(\\s*[\\s\\S]*?\\n\\);`,
              ).exec(dumpLog)?.[0];
              if (!definicao)
                throw new Error(`DDL de log ausente no dump para ${tabela}.`);
              await tx.unsafe(
                definicao.replace(
                  "CREATE TABLE public.",
                  "CREATE TABLE legacy.",
                ),
              );
            }
            await tx`insert into legacy.system_access_log (id, login, login_time, access_ip) values
            (90, 'equipe.ficticia', now() at time zone 'America/Sao_Paulo' - interval '11 months', '192.0.2.1'),
            (91, 'equipe.ficticia', now() at time zone 'America/Sao_Paulo' - interval '13 months', '192.0.2.2')`;
            await tx`insert into legacy.system_change_log (id, logdate, login, tablename, pkvalue, operation, columnname, newvalue) values
            (92, now() at time zone 'America/Sao_Paulo' - interval '59 months', 'equipe.ficticia', 'pessoa', '21', 'UPDATE', 'senha', 'não exportar'),
            (93, now() at time zone 'America/Sao_Paulo' - interval '61 months', 'equipe.ficticia', 'pessoa', '21', 'UPDATE', 'nome', 'nunca importar')`;
            await tx`insert into legacy.log_crontab (id,system_unit_id,classe,metodo,data_hora,status,observacao) values
              (101, 10, 'Buscar Publicações', 'APIPublicacaoController::buscarPublicacoes', '2026-01-12 08:02', 0, 'dado interno'),
              (102, 10, 'Buscar Publicações', 'APIPublicacaoController::buscarPublicacoes', '2026-01-13 08:02', 1, 'dado interno')`;
            await tx`insert into legacy.apchat_fila (id,motivo,numero,pessoa_id,contato_antigo_id,numero_antigo,tentativas,proxima_tentativa,ultimo_erro) values
              (101, 'ENVIO', '5519900000000', 21, null, null, 2, '2026-01-12 08:05', 'dado interno'),
              (102, 'TRANSFERENCIA', '5519900000001', null, 9, '5519900000002', 19, '2026-01-12 08:10', 'dado interno')`;
            await tx`insert into legacy.estado (id, nome, sigla) values (1, 'São Paulo', 'SP')`;
            await tx`insert into legacy.estado (id, nome, sigla, codigo_ibge)
              values (2, 'Maranhão', 'MA', '21'), (3, 'Massachusetts', 'MA', '0')`;
            await tx`insert into legacy.cidade (id, estado_id, nome, codigo_ibge)
            values (1, 1, 'Cidade Fictícia', '9999999'),
              (2, 2, 'São Luís', '2111300'), (3, 3, 'Boston', '0')`;
            await tx`insert into legacy.escritorio (id, system_unit_id, cidade_id, nome, cnpj, telefone, email, endereco, bairro, cep)
            values (4, 10, 1, 'Equipe Fictícia', '00.000.000/0001-01', '(19) 90000-0001', 'equipe@example.invalid', 'Rua Teste', 'Bairro', '00000-000')`;
            await tx`update legacy.escritorio set url_apmail = 'https://example.invalid',
            token_apmail = 'token-testemunha', apmail_email_integracao = 'equipe@example.invalid' where id = 4`;
            await tx`insert into legacy.email_config (id, escritorio_id, port, username, password, host, from_email, from_name, smtp_auth)
            values (77, 4, '587', 'equipe@example.invalid', 'senha-smtp-teste', 'example.invalid',
              'equipe@example.invalid', 'Equipe Fictícia', 'T')`;
            await tx`insert into legacy.system_users (id, name, login, password, active, system_unit_id)
            values (5, 'Conta de teste', 'equipe.ficticia', ${"$2y$10$" + "A".repeat(53)}, 'Y', 10),
              (6, 'Outra conta', 'outra.ficticia', 'd41d8cd98f00b204e9800998ecf8427e', 'Y', 10)`;
            await tx`insert into legacy.system_group (id, name) values (1, 'Admin')`;
            await tx`insert into legacy.system_user_group (id, system_group_id, system_user_id) values (20, 1, 5)`;
            await tx`insert into legacy.system_program (id, name, controller) values (42, 'Clientes', 'ClienteList')`;
            await tx`insert into legacy.system_group_program (id, system_group_id, system_program_id)
            values (51, 1, 42), (52, 1, 9999)`;
            await tx`insert into legacy.system_user_program (id, system_user_id, system_program_id) values (53, 6, 42)`;
            await tx`insert into legacy.tipo_pessoa (id, nome) values (1, 'Física')`;
            await tx`insert into legacy.grupo (id, nome, cor) values (2, 'Cliente', '#ffffff')`;
            await tx`insert into legacy.pessoa (id, tipo_pessoa_id, nome, cpf_cnpj, telefone, usuario, senha, idapchat)
            values (21, 1, ${"Jose\u0301"}, '012.345.678-90', '(19) 90000-0002', '01234567890', 'senha fictícia', 81),
              (23, 1, 'Cliente sem usuário', '01234567891', null, 'sem-usuario-numerico', 'senha sem acesso', null),
              (24, 1, 'Cliente com documento divergente', '01234567892', null, '01234567893', 'senha para conferir', null)`;
            await tx`insert into legacy.pessoa (id, tipo_pessoa_id, nome) values (25, 1, 'Profissional sem concessão')`;
            await tx`insert into legacy.nacionalidade (id,nome) values
              (7,'Armênia'), (8,${"Arme\u0302nia"}), (9,'Brasileira')`;
            await tx`update legacy.pessoa set nacionalidade_id = 8 where id = 21`;
            await tx`insert into legacy.pessoa_grupo (id, pessoa_id, grupo_id) values (31, 21, 2), (32, 23, 2), (33, 24, 2)`;
            await tx`insert into legacy.pessoa_endereco
              (id, pessoa_id, cidade_id, cep, rua, bairro, numero, principal)
              values (33, 21, 1, '1234567', 'Rua de teste', 'Centro', '1', 'S'),
                     (34, 21, 1, '12345-678', 'Rua de teste', 'Centro', '2', 'N'),
                     (35, 21, 1, '12345 678', 'Rua de teste', 'Centro', '3', 'N')`;
            await tx`insert into legacy.pessoa_contato (id, pessoa_id, telefone, principal, idapchat)
            values (32, 21, '(19) 90000-0003', 'S', 82)`;
            await tx`insert into legacy.pessoa_contato (id, pessoa_id, telefone, email, principal)
              values (36, 21, '123', 'contato@example.invalid', 'N')`;
            await tx`insert into legacy.agenda (id, escritorio_id, profissional_id, nome, dias)
              values (35, 4, 21, 'Agenda fictícia', '1,2,3,4,5')`;
            await tx`insert into legacy.agenda_profissional (id, agenda_id, profissional_id, fl_manipula_atendimento)
              values (36, 35, 23, 'S'), (37, 35, 24, 'N'), (38, 35, 25, 'T')`;
            await tx`insert into legacy.tipo_compromisso (id, nome) values (1, 'Reunião')`;
            await tx`insert into legacy.compromisso
              (id, agenda_id, tipo_compromisso_id, dt_inicio, dt_final, observacao)
              values (624, 35, 1, '2027-05-26 14:00:00', '2027-03-26 16:00:00', 'Compromisso fictício anterior.'),
                     (625, 35, 1, '2027-05-26 14:00:00', '2027-05-26 14:30:00', 'Compromisso fictício válido.')`;
            await tx`insert into legacy.tipo_processo (id, nome) values (1, 'Judicial')`;
            await tx`insert into legacy.processo (id, tipo_processo_id, numero_cnj_numero, valor_causa, exibir_cliente)
            values (101, 1, '0000000-00.2020.0.00.0000', 100.055, 'S'), (102, 1, '0000000-01.2020.0.00.0000', 1, 'N'),
              (199, 1, '0000000-02.2020.0.00.0000', 1e19, 'N')`;
            await tx`insert into legacy.processo_vinculo (id,processo_principal_id,processo_incidente_id) values
              (201, 101, 199), (202, 101, 199), (203, 102, 199)`;
            await tx`insert into legacy.tipos_requisicao_pagamento (id, nome) values (2, 'RPV')`;
            await tx`insert into legacy.status_requisicao_pagamento (id, nome) values (5, 'Depositado')`;
            await tx`insert into legacy.requisicao_pagamento (id, processo_id, tipos_requisicao_pagamento_id)
              values (103, 101, 2), (107, 101, 2)`;
            await tx`insert into legacy.requisicao_pagamento_cliente (id, pessoa_id, entidade_devedora_id,
            requisicao_pagamento_id, status_requisicao_pagamento_id)
              values (104, 21, 21, 103, 5), (108, 21, 21, 107, 5)`;
            await tx`insert into legacy.requisicao_pagamento_etapa2 (id, requisicao_pagamento_cliente_id, processo_filho_id,
            protocolo_depre_entidade_devedora, numero_depre_entidade_devedora)
            values (105, 104, 102, '2020-02-29', ' 000042/2020 ')`;
            await tx`insert into legacy.requisicao_pagamento_etapa3 (id, requisicao_pagamento_cliente_id, processo_filho_id)
              values (106, 104, 102), (109, 108, 102)`;
            await tx`insert into legacy.beneficiario_credito (id, nome, regra) values (1, 'Cliente', 'SOMENTE_CLIENTE')`;
            await tx`insert into legacy.contrato (id, escritorio_id, numero, objeto)
            values (110, 4, '2020-01', 'Contrato fictício')`;
            await tx`insert into legacy.contrato_pessoa (id, contrato_id, cliente_id) values (112, 110, 21)`;
            await tx`insert into legacy.contrato_processo (id, contrato_id, processo_id) values (113, 110, 101), (114, 110, 102)`;
            await tx`insert into legacy.contrato_processo (id, contrato_id, processo_id, data_criacao)
              values (115, 110, 101, '2026-01-10 10:00:00')`;
            await tx`insert into legacy.jornal (id, nome, data_criacao)
              values (50, 'Diário fictício', '2026-01-10 10:00:00'),
                (51, 'Diário fictício', '2026-01-11 10:00:00')`;
            await tx`insert into legacy.publicacao_etapa (id, etapa_nome)
              values (4, 'Decisão em Primeira Instância'), (5, 'Fase Recursal')`;
            await tx`insert into legacy.publicacao (id, jornal_id, etapa_verificada, processo_id)
              values (50, 51, 'N', 101)`;
            await tx`insert into legacy.processo_publicacoes
              (id, processo_id, publicacao_id, publicacao_etapa_id, date_log, complemento)
              values (50, 101, 50, 4, '2026-01-10 10:00:00', 'Registro ativo'),
                (51, 101, 50, 5, '2026-01-11 10:00:00', 'Registro histórico')`;
            await tx`insert into legacy.contrato_pagamento_opcao (id, nome, recebe_indexador, descricao1, descricaon)
            values (3, 'Percentual', 'S', 'Uma parcela', 'Parcelas')`;
            await tx`insert into legacy.contrato_pagamento_parcela (id, contrato_id, contrato_opcao_pagamento_id, complemento_indexador)
            values (111, 110, 3, ' 17,5% ')`;
            await tx`insert into legacy.procedimento (id, nome, cor) values (1, 'Consulta', '#112233')`;
            await tx`insert into legacy.tipo_atendimento (id, nome) values (1, 'Agendado'), (2, 'Avulso')`;
            await tx`insert into legacy.atendimento (id, cliente_id, profissional_id, tipo_atendimento_id, valor_total)
            values (60, 21, 21, 2, 99)`;
            await tx`insert into legacy.estado_agenda (id, nome, cor) values (1, 'Agendado', '#112233')`;
            await tx`insert into legacy.agendamento (id, cliente_id, estado_agenda_id, agenda_id, dt_inicial, dt_final)
              values (60, 21, 1, 35, '2026-01-12 10:00:00', '2026-01-12 10:30:00'),
                (61, 21, 1, 35, '2026-01-12 14:00:00', '2026-01-12 12:00:00')`;
            await tx`insert into legacy.estado_agendamento (id, agendamento_id, estado_agenda_id, atribuido_em, observacao)
              values (91, 61, 1, '2026-01-11 09:00:00', 'Estado histórico fictício.')`;
            await tx`insert into legacy.agendamento_procedimento (id, agendamento_id, procedimento_id, parceiro_id, quantidade, valor)
              values (92, 61, 1, 21, 1, 37.25)`;
            await tx`insert into legacy.parceiro (id, nome) values (93, 'Parceiro fictício')`;
            await tx`insert into legacy.agendamento_procedimento (id, agendamento_id, procedimento_id, parceiro_id, quantidade, valor, valor_total)
              values (93, 60, 1, 93, 2, null, 37.25), (94, 60, 1, 93, 0, 10.00, 0.00)`;
            await tx`insert into legacy.bloqueio (id, agenda_id, dt_inicio, dt_final, observacao)
              values (93, 35, '2026-01-12 15:00:00', '2026-01-12 14:00:00', 'Bloqueio histórico fictício.')`;
            await tx`insert into legacy.atendimento
              (id, agendamento_id, cliente_id, profissional_id, tipo_atendimento_id, dt_inicio, dt_final, informacoes)
              values (64, 60, 21, 21, 1, '2026-01-12 10:00:00', '2026-01-12 10:30:00', 'Ficha ativa'),
                (65, 60, 21, 21, 1, '2026-01-12 09:25:00', '2026-01-12 09:55:00', 'Ficha anterior')`;
            await tx`insert into legacy.atendimento_historico (id, atendimento_id, historico, data_criacao)
              values (65, 65, 'Nota fictícia original.', '2026-01-12 09:30:00')`;
            await tx`insert into legacy.atendimento
              (id, cliente_id, profissional_id, tipo_atendimento_id, dt_inicio, dt_final, informacoes)
              values (66, 21, 21, 2, '2026-01-12 13:00:00', '2026-01-12 11:00:00', 'Avulso anterior')`;
            await tx`insert into legacy.atendimento
              (id, agendamento_id, cliente_id, profissional_id, tipo_atendimento_id, dt_inicio, dt_final, informacoes)
              values (67, 61, 21, 21, 1, '2026-01-12 14:00:00', '2026-01-12 14:45:00', 'Ficha de reserva histórica')`;
            await tx`insert into legacy.atendimento_historico (id, atendimento_id, historico, data_criacao)
              values (66, 66, 'Nota fictícia avulsa.', '2026-01-12 11:30:00'),
                (67, 67, 'Nota fictícia da reserva.', '2026-01-12 14:20:00')`;
            await tx`insert into legacy.atendimento_procedimento (id, parceiro_id, atendimento_id, procedimento_id, quantidade, valor)
            values (61, 21, 60, 1, 2, 10.005), (62, 21, 60, 1, 1.5, 7.02),
              (65, 21, 65, 1, 1, 12.34), (67, 21, 67, 1, 1, 12.34)`;
            await tx`insert into legacy.atendimento_procedimento
              (id, parceiro_id, atendimento_id, procedimento_id, quantidade, valor, valor_total)
              values (95, 93, 60, 1, 2, null, 37.25), (96, 93, 60, 1, 0, 10.00, 0.00)`;
            await tx`insert into legacy.tipo_conta (id, nome) values (1, 'Receber')`;
            await tx`insert into legacy.categoria_conta (id, tipo_conta_id, nome) values (1, 1, 'Receita de serviços')`;
            await tx`insert into legacy.tipo_doc_financeiro_padrao (id, nome) values (2, 'Manual')`;
            await tx`insert into legacy.tipo_documento_financeiro (id, tipo_conta_id, nome, padrao_id) values (4,1,'Manual',2)`;
            await tx`insert into legacy.tipo_pagamento (id, nome) values (1, 'PIX')`;
            await tx`insert into legacy.conta (id, pessoa_id, categoria_conta_id, tipo_conta_id, escritorio_id,
            tipo_documento_financeiro_id, data_emissao, descricao, total_conta, tipo_lancamento,
            requisicao_pagamento_id, numero_documento, atendimento_id, conta_origem_id)
            values (70, 21, 1, 1, 4, 4, '2026-01-10', 'Conta fictícia', 20.125, 'S', 107, 'FAT-042/2026', 60, 60),
              (75, 21, 1, 1, 4, 4, '2026-01-11', 'Conta histórica fictícia', 5.50, 'S', null, 'FAT-042/2026', null, 70)`;
            await tx`insert into legacy.lancamento (id, conta_id, tipo_pagamento_id, dt_vencimento, valor, anterior_publicacao, recebido_sem_repasse)
            values (71, 70, 1, '2026-02-10', 20.125, true, 10.25),
              (76, 75, 1, '2026-02-11', 5.50, false, null)`;
            await tx`insert into legacy.lancamento_profissional (id, lancamento_id, pessoa_id)
              values (72, 71, 21)`;
            await tx`insert into legacy.lancamento_profissional_ajuste (id, lancamento_profissional_id, tipo, valor)
              values (73, 72, 'A', 10), (74, 72, 'D', 5)`;
            await tx`insert into legacy.tipo_conta_caixa (id, nome) values (1, 'Banco')`;
            await tx`insert into legacy.conta_caixa (id, nome, tipo_conta_caixa_id, dt_inicial, saldo_inicial, saldo_instantaneo)
              values (80, 'Caixa fictício', 1, '2026-01-10 00:00:00', 10, 15.5)`;
            await tx`insert into legacy.tipo_extrato (id, nome) values (1, 'Receber')`;
            await tx`insert into legacy.extrato (id, escritorio_id, conta_caixa_id, tipo_extrato_id, entrada_valor, data_lancamento, compensado, data_compensacao)
              values (81, 4, 80, 1, 5.5, '2026-01-11', 'S', '2026-01-11')`;
            await tx`insert into legacy.lote_pagamento (id, data_pagamento, quantidade, total)
              values (82, '2026-01-11', 3, 42.14)`;
            await tx`insert into legacy.lote_pagamento_item (id, lote_pagamento_id, lancamento_id, extrato_id, valor)
              values (83, 82, 76, 81, 5.50), (84, 82, 920, 921, 24.30), (85, 82, 76, 922, 12.34)`;
            await tx`insert into legacy.parceria_levantamento (id, nome, tipo, marco1, marco2) values
              (50, 'Parceria fictícia', 'FIXA', null, null),
              (51, 'Parceria temporal fictícia', 'TEMPORAL', '2026-01-01', '2026-02-01')`;
            await tx`insert into legacy.parceria_levantamento_participante (id, parceria_levantamento_id,
              pessoa_id, nivel, percentual, percentual_antes, percentual_entre, percentual_depois, recebe_diferenca)
              values (501, 50, 21, 'FIXO', 100, null, null, null, 'S'),
              (502, 51, 21, 'MARCO12', null, 100, 100, 100, 'S')`;
            await tx`insert into legacy.levantamento_financeiro (id, requisicao_pagamento_etapa3_id,
              requisicao_pagamento_id, requisicao_pagamento_cliente_id, beneficiario_credito_id,
              regra, bruto_depositado, valor_mle, descontos, pct_nf, data_levantamento, valor_levantado, z, aa, ac, ad)
              values (55, 109, 107, 108, 1, 'SOMENTE_CLIENTE', 200, 200, 0, 16, '2026-01-11', 200, 200, 100, 40, 60)`;
            await tx`insert into legacy.levantamento_financeiro_repasse
              (id, levantamento_financeiro_id, pessoa_id, percentual, valor) values (56, 55, 21, 1, 40)`;
          },
        },
        ...etapas.filter(({ numero }) => numero <= "10"),
        {
          numero: "00",
          nome: "validar-primeira-carga",
          async importar(tx) {
            expect(await tx`select n.id::text, n.nome from public.pessoa p
              join public.nacionalidade n on n.id = p.nacionalidade_id
              where p.escritorio_id = 4 and p.id = 21`).toEqual([{ id: "7", nome: "Armênia" }]);
            await tx`set constraints all immediate`;
            await tx`set constraints all deferred`;
          },
        },
        ...etapas.filter(({ numero }) => numero <= "10"),
        {
          numero: "03",
          nome: "conferir-equipe",
          async importar(tx) {
            expect(
              await tx`select id::integer, job, status, inicio at time zone 'America/Sao_Paulo' =
              case id when 101 then timestamp '2026-01-12 08:02' else timestamp '2026-01-13 08:02' end as horario_preservado,
              mensagem is null as sem_detalhes_sensiveis from public.job_execucao where escritorio_id=4 order by id`,
            ).toEqual([
              {
                id: 101,
                job: "legado.publicacoes",
                status: "ok",
                horario_preservado: true,
                sem_detalhes_sensiveis: true,
              },
              {
                id: 102,
                job: "legado.publicacoes",
                status: "erro",
                horario_preservado: true,
                sem_detalhes_sensiveis: true,
              },
            ]);
            expect(
              await tx`select id::integer, tentativas, encerrado_em is not null as encerrado,
              ultimo_erro is null as sem_detalhes_sensiveis from public.apchat_fila where escritorio_id=4 order by id`,
            ).toEqual([
              {
                id: 101,
                tentativas: 2,
                encerrado: false,
                sem_detalhes_sensiveis: true,
              },
              {
                id: 102,
                tentativas: 19,
                encerrado: true,
                sem_detalhes_sensiveis: true,
              },
            ]);
            expect(await tx`select id::integer, lancamento_id::integer, extrato_id::integer, valor::text
              from public.lote_pagamento_item_historico where escritorio_id = 4 and lote_pagamento_id = 82`).toEqual([
              { id: 84, lancamento_id: 920, extrato_id: 921, valor: "24.30" },
            ]);
            expect(await tx`select id::integer from public.lote_pagamento_item
              where escritorio_id = 4 and lote_pagamento_id = 82`).toEqual([{ id: 83 }]);
            expect(await tx`select legacy_id from etl.quarentena where tabela = 'lote_pagamento_item'`).toEqual([
              { legacy_id: "85" },
            ]);
            expect(await tx`select dt_inicial::text as inicio, dt_final::text as fim,
              estados->0->>'observacao' as estado, procedimentos->0->>'valor' as valor
              from public.agendamento_historico where escritorio_id = 4 and id = 61`).toEqual([
              { inicio: "2026-01-12 14:00:00", fim: "2026-01-12 12:00:00", estado: "Estado histórico fictício.", valor: "37.25" },
            ]);
            expect(await tx`select historicos->0->>'historico' as nota, procedimentos->0->>'valor' as valor
              from public.atendimento_ficha_historica where escritorio_id = 4 and id = 67
              and agendamento_historico_id = 61 and agendamento_id is null and atendimento_ativo_id is null`).toEqual([
              { nota: "Nota fictícia da reserva.", valor: "12.34" },
            ]);
            expect(await tx`select id from public.agendamento where escritorio_id = 4 and id = 61`).toEqual([]);
            expect(await tx`select dt_inicio::text as inicio, dt_final::text as fim
              from public.bloqueio_historico where escritorio_id = 4 and id = 93`).toEqual([
              { inicio: "2026-01-12 15:00:00", fim: "2026-01-12 14:00:00" },
            ]);
            expect(await tx`select original->>'quantidade' as quantidade, original->>'valor' as valor,
              original->>'valor_total' as total from public.agendamento_procedimento_historico
              where escritorio_id = 4 and agendamento_id = 60 order by id`).toEqual([
              { quantidade: "2", valor: null, total: "37.25" },
              { quantidade: "0", valor: "10", total: "0" },
            ]);
            expect(await tx`select id from public.agendamento_procedimento
              where escritorio_id = 4 and id in (93, 94)`).toEqual([]);
            expect(await tx`select original->>'quantidade' as quantidade, original->>'valor' as valor,
              original->>'valor_total' as total from public.atendimento_procedimento_historico
              where escritorio_id = 4 and atendimento_id = 60 order by id`).toEqual([
              { quantidade: "2", valor: null, total: "37.25" },
              { quantidade: "0", valor: "10", total: "0" },
            ]);
            expect(await tx`select valor_total::text from public.atendimento
              where escritorio_id = 4 and id = 60`).toEqual([{ valor_total: "30.55" }]);
            const pessoas =
              await tx`select u.login, u.senha_algoritmo, u.precisa_redefinir, u.ativo, ue.padrao
            from public.usuario u join public.usuario_escritorio ue on ue.usuario_id = u.id
            where ue.escritorio_id = 4 order by u.id`;
            expect(pessoas).toEqual([
              {
                login: "equipe.ficticia",
                senha_algoritmo: "bcrypt_legado",
                precisa_redefinir: false,
                ativo: true,
                padrao: true,
              },
              {
                login: "outra.ficticia",
                senha_algoritmo: "md5_legado",
                precisa_redefinir: true,
                ativo: true,
                padrao: true,
              },
            ]);
            expect(
              await tx`select p.codigo from public.usuario_grupo ug
            join public.grupo_programa gp on gp.grupo_id = ug.grupo_id
            join public.programa p on p.id = gp.programa_id where ug.usuario_id = 5`,
            ).toEqual([{ codigo: "pessoas.clientes" }]);
            expect(
              await tx`select p.codigo, up.acoes from public.usuario_programa up
            join public.programa p on p.id = up.programa_id where up.usuario_id = 6`,
            ).toEqual([{ codigo: "pessoas.clientes", acoes: ["ver"] }]);
            expect(
              await tx`select nome, cpf_cnpj, telefone, idapchat::text from public.pessoa
            where escritorio_id = 4 and id = 21`,
            ).toEqual([
              {
                nome: "José",
                cpf_cnpj: "01234567890",
                telefone: "5519900000002",
                idapchat: "81",
              },
            ]);
            expect(
              await tx`select c.nome, e.nome as estado, c.codigo_ibge
              from public.cidade c join public.estado e on e.id = c.estado_id
              where e.sigla = 'MA' order by c.id`,
            ).toEqual([
              { nome: "São Luís", estado: "Maranhão", codigo_ibge: "2111300" },
              { nome: "Boston", estado: "Massachusetts", codigo_ibge: null },
            ]);
            expect(
              await tx`select idapchat::text, principal from public.pessoa_contato
            where escritorio_id = 4 and id = 32`,
            ).toEqual([{ idapchat: "82", principal: true }]);
            expect(
              await tx`select telefone, email, principal from public.pessoa_contato
              where escritorio_id = 4 and id = 36`,
            ).toEqual([
              {
                telefone: "123",
                email: "contato@example.invalid",
                principal: false,
              },
            ]);
            expect(
              await tx`select pessoa_id::text from public.portal_acesso where escritorio_id = 4 order by pessoa_id`,
            ).toEqual([{ pessoa_id: "21" }]);
            expect(
              await tx`select profissional_id::text, manipula_atendimento from public.agenda_profissional
              where escritorio_id = 4 and agenda_id = 35 order by profissional_id`,
            ).toEqual([
              { profissional_id: "23", manipula_atendimento: true },
              { profissional_id: "24", manipula_atendimento: false },
              { profissional_id: "25", manipula_atendimento: false },
            ]);
            expect(
              await tx`select id::text, dt_inicio::text, dt_final::text, observacao
                from public.compromisso_historico where escritorio_id = 4 and agenda_id = 35`,
            ).toEqual([{
              id: "624",
              dt_inicio: "2027-05-26 14:00:00",
              dt_final: "2027-03-26 16:00:00",
              observacao: "Compromisso fictício anterior.",
            }]);
            expect(
              await tx`select id::text from public.compromisso where escritorio_id = 4 and agenda_id = 35`,
            ).toEqual([{ id: "625" }]);
            expect(
              await tx`select p.valor_causa from public.processo p join public.processo_vinculo v
                on v.processo_incidente_id=p.id and v.escritorio_id=p.escritorio_id
              where p.escritorio_id=4 and p.id=199 and v.processo_principal_id=101`,
            ).toEqual([{ valor_causa: null }]);
            expect(
              await tx`select id::text, processo_principal_id::text, processo_incidente_id::text
                from public.processo_vinculo_historico where escritorio_id = 4`,
            ).toEqual([
              { id: "203", processo_principal_id: "102", processo_incidente_id: "199" },
            ]);
            expect(
              await tx`select legacy_id, aceita from etl.quarentena where tabela='processo_vinculo' order by legacy_id`,
            ).toEqual([
              { legacy_id: "202", aceita: true },
            ]);
            const [portal] =
              await tx`select login, senha_hash, senha_algoritmo from public.portal_acesso
            where escritorio_id = 4 and pessoa_id = 21`;
            expect(portal.login).toBe("01234567890");
            expect(portal.senha_algoritmo).toBe("argon2id");
            expect(
              await verificarSenha(
                {
                  senhaHash: portal.senha_hash,
                  senhaAlgoritmo: portal.senha_algoritmo,
                  precisaRedefinir: false,
                },
                "senha fictícia",
              ),
            ).toEqual({ ok: true });
            const integracoes =
              await tx`select tipo, config, segredo_cifrado from public.escritorio_integracao
            where escritorio_id = 4 order by tipo`;
            expect(
              integracoes.map(({ tipo, config, segredo_cifrado }) => ({
                tipo,
                config,
                segredo: decifrar(segredo_cifrado),
              })),
            ).toEqual([
              {
                tipo: "apmail",
                config: {
                  baseUrl: "https://example.invalid",
                  emailIntegracao: "equipe@example.invalid",
                },
                segredo: "token-testemunha",
              },
              {
                tipo: "smtp",
                config: {
                  host: "example.invalid",
                  porta: 587,
                  usuario: "equipe@example.invalid",
                  emailRemetente: "equipe@example.invalid",
                  nomeRemetente: "Equipe Fictícia",
                },
                segredo: JSON.stringify({ senha: "senha-smtp-teste" }),
              },
            ]);
            expect(
              await tx`select id::text, usuario_id::text from public.log_acesso where escritorio_id = 4 order by id`,
            ).toEqual([{ id: "90", usuario_id: "5" }]);
            expect(
              await tx`select id::text, acao, depois from public.auditoria where escritorio_id = 4 order by id`,
            ).toEqual([
              { id: "92", acao: "alterar", depois: { coluna: "senha" } },
            ]);
            expect(
              await tx`select protocolo_depre_numero, protocolo_depre_data::text
            from public.requisicao_pagamento_etapa2 where escritorio_id = 4 and id = 105`,
            ).toEqual([
              {
                protocolo_depre_numero: "000042/2020",
                protocolo_depre_data: "2020-02-29",
              },
            ]);
            expect(
              await tx`select valor_total::text from public.atendimento where escritorio_id = 4 and id = 60`,
            ).toEqual([{ valor_total: "30.55" }]);
            expect(
              await tx`select id::text, atendimento_ativo_id::text, original->>'dt_inicio' as inicio,
                historicos->0->>'historico' as nota, procedimentos->0->>'valor' as valor
                from public.atendimento_ficha_historica where escritorio_id = 4 and id = 65`,
            ).toEqual([{
              id: "65",
              atendimento_ativo_id: "64",
              inicio: "2026-01-12T09:25:00",
              nota: "Nota fictícia original.",
              valor: "12.34",
            }]);
            expect(
              await tx`select id::text, atendimento_ativo_id::text, agendamento_id::text,
                original->>'dt_inicio' as inicio, original->>'dt_final' as fim,
                historicos->0->>'historico' as nota
                from public.atendimento_ficha_historica where escritorio_id=4 and id=66`,
            ).toEqual([{
              id: "66", atendimento_ativo_id: null, agendamento_id: null,
              inicio: "2026-01-12T13:00:00", fim: "2026-01-12T11:00:00", nota: "Nota fictícia avulsa.",
            }]);
            expect(
              await tx`select id from public.atendimento where escritorio_id=4 and id=66`,
            ).toEqual([]);
            expect(
              await tx`select complemento_indexador from public.contrato_pagamento_parcela
            where escritorio_id = 4 and id = 111`,
            ).toEqual([{ complemento_indexador: "17.5" }]);
            expect(
              await tx`select valor::text, valor_total::text, anterior_publicacao, recebido_sem_repasse::text
            from public.lancamento where escritorio_id = 4 and id = 71`,
            ).toEqual([
              {
                valor: "20.13",
                valor_total: "20.13",
                anterior_publicacao: true,
                recebido_sem_repasse: "10.25",
              },
            ]);
            expect(
              await tx`
              select r.id::text, r.historica, c.id::text as credor_id, p.id::text as pagamento_id,
                a.id::text as conta_id, f.id::text as ficha_id
              from public.requisicao_pagamento r
              join public.requisicao_pagamento_cliente c
                on c.escritorio_id = r.escritorio_id and c.requisicao_pagamento_id = r.id
              join public.requisicao_pagamento_etapa3 p
                on p.escritorio_id = c.escritorio_id and p.requisicao_pagamento_cliente_id = c.id
              left join public.conta a on a.escritorio_id = r.escritorio_id and a.requisicao_pagamento_id = r.id
              left join public.levantamento_financeiro f
                on f.escritorio_id = r.escritorio_id and f.requisicao_pagamento_etapa3_id = p.id
                  and f.requisicao_pagamento_id = r.id and f.requisicao_pagamento_cliente_id = c.id
              where r.escritorio_id = 4 order by r.id
            `,
            ).toEqual([
              {
                id: "103",
                historica: false,
                credor_id: "104",
                pagamento_id: "106",
                conta_id: null,
                ficha_id: null,
              },
              {
                id: "107",
                historica: true,
                credor_id: "108",
                pagamento_id: "109",
                conta_id: "70",
                ficha_id: "55",
              },
            ]);
            expect(
              await tx`
              select id::text, atendimento_id::text, conta_origem_id::text from public.conta
              where escritorio_id = 4 order by id
            `,
            ).toEqual([
              { id: "70", atendimento_id: "60", conta_origem_id: null },
              { id: "75", atendimento_id: null, conta_origem_id: "70" },
            ]);
            expect(
              await tx`
              select c.id::text, c.historica, c.numero_documento, l.id::text as lancamento_id, l.valor::text
              from public.conta c join public.lancamento l on l.escritorio_id=c.escritorio_id and l.conta_id=c.id
              where c.escritorio_id=4 and c.numero_documento='FAT-042/2026' order by c.id
            `,
            ).toEqual([
              {
                id: "70",
                historica: false,
                numero_documento: "FAT-042/2026",
                lancamento_id: "71",
                valor: "20.13",
              },
              {
                id: "75",
                historica: true,
                numero_documento: "FAT-042/2026",
                lancamento_id: "76",
                valor: "5.50",
              },
            ]);
            // 06/RN-FIN-032 preserva a natureza e o valor dos ajustes históricos.
            expect(
              await tx`
              select tipo, valor::text from public.lancamento_profissional_ajuste
              where escritorio_id = 4 and lancamento_profissional_id = 72 order by id
            `,
            ).toEqual([
              { tipo: "acrescimo", valor: "10.00" },
              { tipo: "desconto", valor: "5.00" },
            ]);
            expect(
              await tx`
              select id::text, cep, principal from public.pessoa_endereco
              where escritorio_id = 4 and pessoa_id = 21 order by id
            `,
            ).toEqual([
              { id: "33", cep: "1234567", principal: true },
              { id: "34", cep: "12345678", principal: false },
              { id: "35", cep: "12345678", principal: false },
            ]);
            expect(
              await tx`select id::text, jornal_id::text from public.publicacao where escritorio_id = 4 and id = 50`,
            ).toEqual([{ id: "50", jornal_id: "50" }]);
            expect(
              await tx`select id::text, publicacao_etapa_id::text, complemento,
                  date_log at time zone 'America/Sao_Paulo' = '2026-01-11 10:00:00'::timestamp as data_original
                from public.processo_publicacoes_historico where escritorio_id = 4 and processo_id = 101`,
            ).toEqual([
              { id: "51", publicacao_etapa_id: "5", complemento: "Registro histórico", data_original: true },
            ]);
            expect(
              await tx`select id::text from public.processo_publicacoes where escritorio_id = 4 and publicacao_id = 50`,
            ).toEqual([{ id: "50" }]);
            expect(
              await tx`select tabela, legacy_id, aceita from etl.quarentena
              where tabela in ('contrato_processo', 'jornal', 'nacionalidade') order by tabela`,
            ).toEqual([
              { tabela: "contrato_processo", legacy_id: "115", aceita: true },
              { tabela: "jornal", legacy_id: "51", aceita: true },
              { tabela: "nacionalidade", legacy_id: "8", aceita: true },
            ]);
            expect(
              await tx`select tabela, legacy_id from etl.quarentena order by tabela, legacy_id`,
            ).toEqual([
              { tabela: "contrato_processo", legacy_id: "115" },
              { tabela: "jornal", legacy_id: "51" },
              { tabela: "lote_pagamento_item", legacy_id: "85" },
              { tabela: "nacionalidade", legacy_id: "8" },
              { tabela: "portal_acesso", legacy_id: "24" },
              { tabela: "processo", legacy_id: "199" },
              { tabela: "processo_vinculo", legacy_id: "202" },
              { tabela: "system_group_program", legacy_id: "52" },
            ]);
            expect(
              await tx`select valor_legado::text, valor_novo::text from etl.diferencas
            where tabela = 'lancamento' and legacy_id = '71' and coluna = 'valor'`,
            ).toEqual([{ valor_legado: "20.125", valor_novo: "20.13" }]);
            const primeiroRelatorio = await coletarConferencia(tx);
            expect(primeiroRelatorio.pendentes).toBe("4");
            expect(
              resultadoDaConferencia(
                primeiroRelatorio.linhas,
                primeiroRelatorio.pendentes,
              ),
            ).toBe(false);
            await tx`update etl.quarentena set aceita = true where tabela = 'system_group_program' and legacy_id = '52'`;
            await tx`update etl.quarentena set aceita = true where tabela = 'portal_acesso' and legacy_id = '24'`;
            await tx`update etl.quarentena set aceita = true where tabela = 'processo' and legacy_id = '199'`;
            await tx`update etl.quarentena set aceita = true where tabela = 'lote_pagamento_item' and legacy_id = '85'`;
            await tx`update legacy.system_access_log
              set login_time = now() at time zone 'America/Sao_Paulo' - interval '12 months 1 second' where id = 90`;
            await tx`update public.log_acesso
              set login_em = ((now() at time zone 'America/Sao_Paulo') - interval '12 months 1 second') at time zone 'America/Sao_Paulo'
              where escritorio_id = 4 and id = 90`;
            const conciliado = await coletarConferencia(tx);
            expect(
              conciliado.linhas.filter(({ conforme }) => !conforme),
            ).toEqual([]);
            expect(
              resultadoDaConferencia(conciliado.linhas, conciliado.pendentes),
            ).toBe(true);
            expect(conciliado.linhas).toEqual(
              expect.arrayContaining([
                expect.objectContaining({
                  chave: "nacionalidade → nacionalidade (3 no legado, 1 aceitos fora da carga)",
                  esperado: "2",
                  encontrado: "2",
                }),
                expect.objectContaining({
                  chave: "lote_pagamento_item → lote_pagamento_item (3 no legado, 1 aceitos fora da carga)",
                  esperado: "2",
                  encontrado: "2",
                }),
                expect.objectContaining({
                  chave: "Cliente 21",
                  esperado: "101",
                  encontrado: "101",
                }),
                expect.objectContaining({
                  chave: "Caixa 80, saldos recalculados",
                  esperado: "15.50",
                  encontrado: "15.50",
                }),
                expect.objectContaining({
                  chave: "Parceria 50, fixa",
                  conforme: true,
                }),
                ...["antes", "entre", "depois"].map((periodo) =>
                  expect.objectContaining({
                    chave: `Parceria 51, ${periodo}`,
                    conforme: true,
                  }),
                ),
                expect.objectContaining({
                  secao: "Levantamentos",
                  chave: "z",
                  esperado: "200.00",
                  encontrado: "200.00",
                }),
                expect.objectContaining({
                  secao: "Repasses por ficha",
                  chave: "Ficha 55",
                  esperado: "40.00",
                  encontrado: "40.00",
                }),
              ]),
            );
            await tx`update public.lancamento set valor = 20.14 where escritorio_id = 4 and id = 71`;
            await tx`update public.parceria_levantamento_participante set percentual = 0.99 where escritorio_id = 4 and id = 501`;
            await tx`update public.processo set exibir_cliente = false where escritorio_id = 4 and id = 101`;
            const divergente = await coletarConferencia(tx);
            expect(
              divergente.linhas.filter(({ conforme }) => !conforme),
            ).toEqual(
              expect.arrayContaining([
                expect.objectContaining({
                  secao: "Contas e lançamentos",
                  esperado: "25.63",
                  encontrado: "25.64",
                }),
                expect.objectContaining({
                  secao: "Percentuais por período de parceria",
                  esperado: "100",
                }),
                expect.objectContaining({
                  secao: "Processos por cliente no portal",
                  esperado: "101",
                  encontrado: "Nenhum",
                }),
              ]),
            );
            throw fim;
          },
        },
      ],
      () => expect.unreachable("A fixture deve reverter."),
    );
    await carga.then(
      () => expect.unreachable("A fixture deve reverter."),
      (erro: unknown) => {
        if (erro !== fim) throw erro;
      },
    );
  }, 180_000);

  it("normaliza dados brutos com os tipos do dump e registra diferenças em dinheiro", async () => {
    const fim = new ErroEtl("Fim da fixture.");
    await expect(
      executarEtapas(
        db,
        [
          {
            numero: "00",
            nome: "transformacoes-ficticias",
            async importar(tx) {
              await tx`create table legacy.atendimento_procedimento
          (id integer not null, valor double precision, quantidade double precision not null)`;
              await tx`insert into legacy.atendimento_procedimento values
          (1, 10.005, 2), (2, 7.0000001, 1), (3, -4.125, 1)`;
              await registrarArredondamentos(
                tx,
                "atendimento_procedimento",
                "valor",
                2,
              );
              const diferencas = await tx`
          select legacy_id, valor_novo::text from etl.diferencas
          where tabela = 'atendimento_procedimento' order by legacy_id
        `;
              expect(diferencas).toEqual([
                { legacy_id: "1", valor_novo: "10.01" },
                { legacy_id: "3", valor_novo: "-4.13" },
              ]);
              await tx`create table legacy.pessoa (
          nome varchar(255) not null, cpf_cnpj varchar(14),
          aceita_receber_mensagen_whatsapp character(1) not null,
          data_criacao timestamp without time zone)`;
              await tx`insert into legacy.pessoa values
          (${"Jose\u0301"}, '012.345.678-90', 'T', '2020-01-10 07:00:00'),
          ('Teste', ' ', 'X', null)`;
              const linhas = await tx`
          select ${transformarColuna(tx, "nome", "nfc")} as nome,
            ${transformarColuna(tx, "cpf_cnpj", "digitos")} as documento,
            ${transformarColuna(tx, "aceita_receber_mensagen_whatsapp", "booleano")} as whatsapp,
            to_char(${transformarColuna(tx, "data_criacao", "hora-sp")} at time zone 'UTC', 'HH24:MI') as hora_utc
          from legacy.pessoa order by nome
        `;
              expect(linhas).toEqual([
                {
                  nome: "José",
                  documento: "01234567890",
                  whatsapp: true,
                  hora_utc: "10:00",
                },
                {
                  nome: "Teste",
                  documento: null,
                  whatsapp: null,
                  hora_utc: null,
                },
              ]);
              throw fim;
            },
          },
        ],
        () => expect.unreachable("A fixture deve reverter."),
      ),
    ).rejects.toBe(fim);
  });

  it("recria os mapas a cada execução e recusa um ID legado ausente", async () => {
    await expect(
      executarEtapas(
        db,
        [
          {
            numero: "00",
            nome: "preparar-legado-ficticio",
            async importar(tx) {
              for (const tabela of Object.keys(mapas)) {
                const coluna =
                  tabela === "publicacao_etapa"
                    ? "etapa_nome"
                    : tabela === "system_group"
                      ? "name"
                      : tabela === "unidade_indexador"
                        ? "simbolo"
                        : "nome";
                await tx`create table legacy.${tx(tabela)} (id bigint primary key, ${tx(coluna)} text)`;
              }
              await tx`insert into legacy.tipo_conta (id, nome) values (1, 'Receber')`;
            },
          },
          lookups,
          lookups,
          {
            numero: "02",
            nome: "conferir-mapas",
            async importar(tx) {
              const linhas =
                await tx`select legacy_id::text, legacy_nome, novo_codigo from etl.map_tipo_conta`;
              expect(linhas).toEqual([
                {
                  legacy_id: "1",
                  legacy_nome: "Receber",
                  novo_codigo: "receber",
                },
              ]);
              await tx`insert into legacy.tipo_conta (id, nome) values (500, 'Registro fictício')`;
            },
          },
          lookups,
        ],
        () => expect.unreachable("A carga que falhou não pode ser anunciada."),
      ),
    ).rejects.toThrow("tipo_conta/500");
  });

  it("volta a carga anterior e sua identidade quando a etapa falha", async () => {
    const falha = new ErroEtl("Falha fictícia depois da carga.");
    await expect(
      executarEtapas(
        db,
        [
          {
            numero: "01",
            nome: "preparar-fixture",
            async importar(tx) {
              await tx`create table public.etl_fixture (id bigint generated by default as identity primary key)`;
              await tx`create table public.etl_fixture_vinculo (origem bigint, destino bigint, primary key (origem, destino))`;
              await tx`insert into public.etl_fixture (id) values (11)`;
            },
          },
          {
            numero: "02",
            nome: "recarregar-fixture",
            tabelas: ["etl_fixture", "etl_fixture_vinculo"],
            async importar(tx) {
              expect(await tx`select id from public.etl_fixture`).toHaveLength(
                0,
              );
              await tx`insert into public.etl_fixture (id) values (39)`;
              await tx`insert into public.etl_fixture_vinculo (origem, destino) values (39, 5)`;
            },
          },
          {
            numero: "03",
            nome: "conferir-fixture",
            async importar(tx) {
              const [linha] =
                await tx`insert into public.etl_fixture default values returning id::text`;
              expect(linha.id).toBe("40");
              expect(
                await tx`select origem from public.etl_fixture_vinculo`,
              ).toHaveLength(1);
              throw falha;
            },
          },
        ],
        () => expect.unreachable("A carga que falhou não pode ser anunciada."),
      ),
    ).rejects.toBe(falha);
    const [estado] =
      await db`select to_regclass('public.etl_fixture') as tabela`;
    expect(estado.tabela).toBeNull();
  });
});
