import { ApchatEspelhoPostgres } from "@curciol/integrations/apchat";
import { afterEach, expect, it, vi } from "vitest";
import { dbTeste } from "../../db/test/setup.ts";

afterEach(() => vi.unstubAllEnvs());

it("08/RN-CT-003 08/RN-CT-009: espelho e transferência usam somente contatos da empresa do banco", async () => {
  const fim = new Error("Encerrar a fixture fictícia");
  await expect(
    dbTeste.$client.begin(async (tx) => {
      await tx.unsafe(`
      create schema curciol;
      create table curciol.contatos_fixture (id int primary key);
      insert into curciol.contatos_fixture values (17), (19);
      create table curciol.contato (
        contato_id int primary key, nome text, numero text, email text, cpf text,
        primeiro_nome text, ultimo_nome text, razao_social text, nascimento date,
        ligado boolean not null, atualizado_em timestamptz not null
      );
      create function curciol.f_contatos(int[]) returns setof curciol.contatos_fixture language sql as
        $$ select * from curciol.contatos_fixture where id = any($1) $$;
      create function curciol.f_integracao(uuid) returns boolean language sql as
        $$ select $1 = 'a9877070-5d29-4ab9-8239-50699d6637d5'::uuid $$;
      create function curciol.transferir_contato(int, int) returns text language sql as
        $$ select $1::text || '>' || $2::text $$;
    `);
      const criar = (integracaoId: string) =>
        new ApchatEspelhoPostgres({
          integracaoId,
          executar: (rodar) => rodar(tx),
        });
      const espelho = criar("a9877070-5d29-4ab9-8239-50699d6637d5");
      const contato = {
        number: "5519998765432",
        name: "Maria",
        cpf: "123.456.789-00",
        birthdayDate: "1990-12-31",
      };
      vi.stubEnv("APP_ENV", "homologacao");
      await expect(espelho.espelhar(17, contato)).rejects.toThrow();
      vi.stubEnv("APP_ENV", "producao");
      await expect(
        criar("00000000-0000-0000-0000-000000000000").espelhar(17, contato),
      ).rejects.toThrow(/empresa/i);
      await expect(espelho.espelhar(999, contato)).rejects.toThrow(/contato/i);
      await espelho.espelhar(17, contato);
      expect(await espelho.transferir(17, 19)).toBe("17>19");
      await espelho.desligar(17);
      expect(
        (await tx`select contato_id, cpf, ligado from curciol.contato`)[0],
      ).toEqual({ contato_id: 17, cpf: "12345678900", ligado: false });
      throw fim;
    }),
  ).rejects.toThrow(fim);
});
