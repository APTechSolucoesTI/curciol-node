import { ApchatBancoPostgres } from "@curciol/integrations/apchat";
import { expect, it } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";

it("executa as consultas do APChat com funções fictícias do PostgreSQL isolado", async () => {
  const reverter = new Error("Encerrar a fixture fictícia");
  await expect(
    dbTeste.$client.begin(async (tx) => {
      await tx.unsafe(`
      create schema curciol;
      set local search_path = public, curciol;
      create function curciol.unaccent(text) returns text language sql immutable as $$ select $1 $$;
      create table curciol.contato (contato_id int primary key);
      create table curciol.contatos_mock (
        id int, name varchar, number varchar, email varchar, cpf varchar,
        "firstName" varchar, "lastName" varchar, "businessName" varchar,
        "birthdayDate" varchar, pushname varchar, "isGroup" boolean, "createdAt" timestamptz
      );
      insert into curciol.contatos_mock (id, name, number, "isGroup", "createdAt")
        values (17, 'Contato fictício', '5519998765432', false, now());
      create function curciol.f_contatos(p_ids int[] default null, p_numeros varchar[] default null)
      returns setof curciol.contatos_mock language sql as $$
        select * from curciol.contatos_mock
        where ($1 is null or id = any($1)) and ($2 is null or number = any($2))
      $$;
      create table curciol.tickets_mock (
        id int, status varchar, "lastMessage" text, "contactId" int, "userId" int, "queueId" int,
        "createdAt" timestamptz, "updatedAt" timestamptz, "lastMessageAt" bigint, "closedAt" bigint,
        arquivado boolean, "whatsappId" int, "closedByUserId" int, "isGroup" boolean, shared boolean,
        "userIdArray" jsonb, "groupUserIdArray" jsonb, "chatFlowId" int
      );
      insert into curciol.tickets_mock (id, status, "contactId", "userId", "queueId", "whatsappId", "createdAt", "updatedAt", arquivado)
        values (42, 'open', 17, 9, 8, 14, now(), now(), false);
      create function curciol.f_tickets(p_ids int[] default null, p_contatos int[] default null, p_abertos boolean default false)
      returns setof curciol.tickets_mock language sql as $$
        select * from curciol.tickets_mock
        where ($1 is null or id = any($1)) and ($2 is null or "contactId" = any($2))
          and (not $3 or status in ('open', 'pending'))
      $$;
      create table curciol.mensagens_mock (
        id varchar, body text, "mediaType" varchar, "fileName" text, "fromMe" boolean,
        "isDeleted" boolean, "ticketId" int, "contactId" int, "userId" int,
        "createdAt" timestamptz, arquivada boolean, ack int, "messageId" varchar
      );
      insert into curciol.mensagens_mock (id, body, "fromMe", "ticketId", "contactId", "createdAt", arquivada)
        values ('mensagem-ficticia', 'Sim', false, 42, 17, '2026-11-25T13:02:00Z', false);
      create function curciol.f_mensagens(p_tickets int[] default null, p_contatos int[] default null,
        p_desde timestamptz default null, p_ate timestamptz default null)
      returns setof curciol.mensagens_mock language sql as $$
        select * from curciol.mensagens_mock
        where ($1 is null or "ticketId" = any($1)) and ($2 is null or "contactId" = any($2))
          and ($3 is null or "createdAt" >= $3) and ($4 is null or "createdAt" <= $4)
      $$;
      create function curciol.f_filas() returns table (id int, queue text) language sql as $$ values (8, 'Fila fictícia') $$;
      create function curciol.f_canais() returns table (id int, name text) language sql as $$ values (14, 'Canal fictício') $$;
      create function curciol.f_atendentes()
        returns table (id int, name text, email text, inactive boolean, profile text, configs jsonb, ver_todos boolean)
        language sql as $$ values (9, 'Atendente fictício', 'atendente@example.test', false, 'user', '{}'::jsonb, false) $$;
      create function curciol.f_filas_atendentes() returns table ("userId" int, "queueId" int) language sql as $$ values (9, 8) $$;
      create function curciol.f_canais_atendentes() returns table ("userId" int, "whatsappId" int, "isActive" boolean) language sql as $$ values (9, 14, true) $$;
      create function curciol.f_carteiras(int[]) returns table ("contactId" int, "walletId" int) language sql as $$ values (17, 9) $$;
      create function curciol.f_configuracoes() returns jsonb language sql as $$ select '{}'::jsonb $$;
      create function curciol.f_integracao(uuid) returns boolean language sql as $$ select true $$;
      create function curciol.f_chat_nao_lidas(int[]) returns table (
        usuario int, tipo text, conversa_id int, nome text, qtd int, ultima text, ultima_tipo text, ultima_em timestamptz
      ) language sql as $$ values (9, 'usuario', 8, 'Fictício', 1, 'Olá', 'text', now()) $$;
      create function curciol.f_waba(uuid) returns table (canal_id int, canal text, tipo text, waba_id text, token text, versao text)
        language sql as $$ values (14, 'Fictício', 'waba', '123', null::text, 'v1') $$;
    `);
      let erroSql: unknown;
      const banco = new ApchatBancoPostgres({
        integracaoId: "9f63dfd2-ffa0-4078-aebc-5d342cd7f822",
        executar: (ler) =>
          ler(async (_operacao, texto, parametros = []) => {
            try {
              return await tx.unsafe(
                texto,
                parametros.map((valor) =>
                  typeof valor === "object" && valor !== null
                    ? tx.array(
                        [...valor],
                        typeof valor[0] === "number" ? 23 : 25,
                      )
                    : valor,
                ),
              );
            } catch (falha) {
              erroSql = falha;
              throw falha;
            }
          }),
      });
      const numeros = ["5519998765432"];
      try {
        expect(await banco.contato(17)).toMatchObject({ id: 17, ticketId: 42 });
        expect(await banco.contatosPorNumeros(numeros)).toHaveLength(1);
        expect(
          await banco.listar({
            situacao: "VINCULADOS",
            numeros,
            filtros: { nome: "Contato" },
          }),
        ).toMatchObject({ itens: [{ id: 17 }], total: 1 });
        expect(
          await banco.listar({ situacao: "SEM_VINCULO", numeros }),
        ).toMatchObject({ itens: [], total: 0 });
        expect(await banco.conversa(17)).toMatchObject([{ body: "Sim" }]);
        expect(await banco.impressaoTickets()).toMatch(/^[0-9a-f]{32}$/u);
        expect(await banco.ticketsAbertosComUltima()).toMatchObject([
          { id: 42, nao_respondidas: 1 },
        ]);
        expect(
          await banco.mensagensEnviadasPara(
            numeros,
            "2026-11-25T12:00:00Z",
            "2026-11-25T14:00:00Z",
          ),
        ).toEqual([]);
        expect(await banco.ticketsFechadosDosNumeros(numeros)).toEqual([]);
        expect(await banco.mensagensDoTicket(42, false)).toMatchObject([
          { body: "Sim" },
        ]);
        expect(await banco.acessos(9)).toMatchObject({
          canais: [14],
          filas: [8],
          existe: true,
        });
        expect(await banco.conferirTicket(42, 9)).toMatchObject({
          ticket: { id: 42 },
          carteira: [9],
        });
        expect(await banco.chatNaoLidas([9])).toHaveLength(1);
        expect(await banco.atendentes()).toHaveLength(1);
        expect(await banco.contatosForaDoEspelho()).toHaveLength(1);
        expect(
          await banco.conversaDepois(numeros, "2026-11-25T13:00:00Z"),
        ).toMatchObject([{ body: "Sim" }]);
        expect(await banco.ultimoTicket(numeros, 14)).toBe(42);
        const recebido = "2026-11-25T13:02:00Z";
        const antes = "2026-11-24T13:02:00Z";
        expect(
          await banco.mensagemClienteRecente(numeros, 14, antes, recebido),
        ).toBe(true);
        expect(
          await banco.mensagemClienteRecente(numeros, 15, antes, recebido),
        ).toBe(false);
        expect(
          await banco.mensagemClienteRecente(
            numeros,
            14,
            recebido,
            "2026-11-26T13:02:00Z",
          ),
        ).toBe(false);
        expect(
          await banco.mensagemClienteRecente(
            numeros,
            14,
            antes,
            "2026-11-25T13:01:59Z",
          ),
        ).toBe(false);
        expect(await banco.wabaDaIntegracao()).toMatchObject({ canal_id: 14 });
        expect(await banco.configuracoes()).toEqual({});
        expect(await banco.carteiras([17])).toEqual(new Map([[17, [9]]]));
        await tx`insert into curciol.mensagens_mock
          (id, body, "fromMe", "ticketId", "contactId", "createdAt", arquivada)
          values ('copia-waba', 'Cópia sem contato', false, 42, null, '2026-11-25T13:03:00Z', false)`;
        expect(await banco.conversa(17)).toMatchObject([
          { body: "Sim" },
          { body: "Cópia sem contato" },
        ]);
      } catch (falha) {
        throw erroSql ?? falha;
      }
      throw reverter;
    }),
  ).rejects.toBe(reverter);
});
