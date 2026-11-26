import { apchatFila, pessoa, pessoaContato } from "@curciol/db/schema";
import { ApchatApiFake, ApchatBancoFake } from "@curciol/integrations/apchat";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import {
  criarEscritorio,
  criarPessoa,
  garantirUsuarioTeste,
} from "../../db/test/fixtures.ts";
import { dbTeste } from "../../db/test/setup.ts";
import {
  processarTrocaContatoApchat,
  sincronizarLoteContatosApchat,
  sincronizarPessoaApchat,
} from "../src/mensageria/apchat-contatos.service.ts";
import {
  conciliarContatosApchat,
  listarContatosApchat,
  vincularContatoApchat,
} from "../src/mensageria/apchat-vinculos.service.ts";

afterEach(() => vi.unstubAllEnvs());

it("08/RN-CT-001 08/RN-CT-002 08/RN-CT-003 08/RN-CT-006 08/RN-CT-007 08/RN-CT-008: sincroniza o número uma vez, grava o espelho primeiro e mantém o escopo", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const a = await criarEscritorio(dbTeste);
  const b = await criarEscritorio(dbTeste, { codigo: "contatos-b" });
  const dona = await criarPessoa(dbTeste, a.id, {
    nome: "MARIA DE OLIVEIRA",
    cpfCnpj: "12345678900",
    dtNascimentoAbertura: "1990-12-31",
  });
  const auxiliar = await criarPessoa(dbTeste, a.id);
  const fora = await criarPessoa(dbTeste, b.id);
  await dbTeste.insert(pessoaContato).values([
    {
      escritorioId: a.id,
      pessoaId: auxiliar.id,
      telefone: "1998765432",
      nome: "Antigo",
    },
    {
      escritorioId: a.id,
      pessoaId: dona.id,
      telefone: "19998765432",
      nome: "Maria O.",
      email: "EMAIL@EXAMPLE.TEST",
      principal: true,
    },
    {
      escritorioId: b.id,
      pessoaId: fora.id,
      telefone: "19998765432",
      principal: true,
    },
  ]);
  const banco = new ApchatBancoFake();
  banco.programar("contatosPorNumeros", [
    { id: 42, number: "551998765432", name: "Antigo" },
  ]);
  const api = new ApchatApiFake();
  const atualizar = vi.spyOn(api, "atualizarContato");
  const espelho = {
    espelhar: vi.fn(async () => {}),
    desligar: vi.fn(async () => {}),
    transferir: vi.fn(async () => ""),
    fechar: vi.fn(async () => {}),
  };
  const resultado = await sincronizarPessoaApchat(dbTeste, a.id, auxiliar.id, {
    api,
    banco,
    espelho,
    agora: new Date("2026-11-25T14:00:00Z"),
  });
  expect(resultado?.situacao).toBe("SUCESSO");
  expect(espelho.espelhar).toHaveBeenCalledWith(42, {
    number: "551998765432",
    name: "Maria O.",
    firstName: "MARIA",
    lastName: "DE OLIVEIRA",
    cpf: "123.456.789-00",
    email: "email@example.test",
    birthdayDate: "1990-12-31",
  });
  expect(espelho.espelhar.mock.invocationCallOrder[0]).toBeLessThan(
    atualizar.mock.invocationCallOrder[0],
  );
  expect(
    (
      await dbTeste
        .select()
        .from(pessoaContato)
        .where(eq(pessoaContato.escritorioId, a.id))
    ).map(({ idapchat }) => idapchat),
  ).toEqual([42n, 42n]);
  expect(
    (
      await dbTeste
        .select()
        .from(pessoaContato)
        .where(eq(pessoaContato.escritorioId, b.id))
    )[0].idapchat,
  ).toBeNull();
  expect(
    (await dbTeste.select().from(pessoa).where(eq(pessoa.id, dona.id)))[0]
      .idapchat,
  ).toBe(42n);
});

it("08/RN-CT-004 08/RN-CT-011: busca as duas variantes antes de criar e enfileira falha uma vez", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const local = await criarPessoa(dbTeste, escritorioId);
  await dbTeste.insert(pessoaContato).values({
    escritorioId,
    pessoaId: local.id,
    telefone: "19998765432",
    principal: true,
  });
  const agora = new Date("2026-11-25T14:00:00Z");
  const api = new ApchatApiFake();
  const busca = vi.spyOn(api, "mostrarContato").mockResolvedValue({
    situacao: "NAO_ENCONTRADO",
    status: 404,
    motivo: "Fictício",
  });
  const criar = vi.spyOn(api, "criarContato").mockResolvedValue({
    situacao: "INDISPONIVEL",
    status: 503,
    motivo: "Fictício",
  });
  await sincronizarPessoaApchat(dbTeste, escritorioId, local.id, {
    api,
    agora,
  });
  await sincronizarPessoaApchat(dbTeste, escritorioId, local.id, {
    api,
    agora,
  });
  expect(busca.mock.calls.slice(0, 2)).toEqual([
    ["5519998765432"],
    ["551998765432"],
  ]);
  expect(criar).toHaveBeenCalledTimes(2);
  expect(await dbTeste.select().from(apchatFila)).toMatchObject([
    {
      escritorioId,
      numero: "5519998765432",
      tentativas: 0,
      proximaTentativa: new Date("2026-11-25T14:05:00Z"),
    },
  ]);
});

it("08/RN-CT-012 08/RN-CT-013: lista sem vínculo, liga o contato local e concilia variante sem substituir vínculo", async () => {
  vi.stubEnv("APP_ENV", "homologacao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  await garantirUsuarioTeste(dbTeste, 1);
  const local = await criarPessoa(dbTeste, escritorioId, { nome: "Maria" });
  const outro = await criarPessoa(dbTeste, escritorioId, { nome: "Outra" });
  const numero = "5519998765432";
  const api = new ApchatApiFake();
  const banco = new ApchatBancoFake();
  const espelho = {
    espelhar: vi.fn(async () => {}),
    desligar: vi.fn(async () => {}),
    transferir: vi.fn(async () => ""),
    fechar: vi.fn(async () => {}),
  };
  banco.programar("contato", [{ id: 42, name: "Nome remoto", number: numero }]);
  banco.programar("listar", [
    { total: 1, itens: [{ id: 42, name: "Nome remoto", number: numero }] },
  ]);
  await expect(
    listarContatosApchat(dbTeste, escritorioId, banco, {
      situacao: "SEM_VINCULO",
    }),
  ).resolves.toMatchObject({ total: 1 });
  const ctx = {
    db: dbTeste,
    escritorioId: Number(escritorioId),
    agora: new Date("2026-11-25T14:00:00Z"),
    requestId: "apchat-vinculos",
    permissoes: new Set<string>(),
    usuario: { id: 1, nome: "Operador", isAdmin: true, isSocio: false },
  };
  await vincularContatoApchat(
    ctx,
    local.id,
    42,
    { principal: true, nome: "Maria da Silva" },
    banco,
  );
  await expect(
    vincularContatoApchat(ctx, outro.id, 42, { principal: true }, banco),
  ).rejects.toMatchObject({ status: 409 });
  const [contato] = await dbTeste
    .select()
    .from(pessoaContato)
    .where(eq(pessoaContato.pessoaId, local.id));
  expect(contato).toMatchObject({
    idapchat: 42n,
    telefone: "19998765432",
    principal: true,
  });
  banco.programar("contatosForaDoEspelho", [
    { id: 77, name: "Variante", number: "551998765432" },
  ]);
  expect(
    await conciliarContatosApchat(ctx, { api, banco, espelho }),
  ).toMatchObject({ pendentes: 1, variantes: 0 });
  vi.stubEnv("APP_ENV", "producao");
  expect(
    await conciliarContatosApchat(ctx, { api, banco, espelho }),
  ).toMatchObject({ variantes: 1 });
  expect(espelho.espelhar).toHaveBeenCalledWith(
    77,
    expect.objectContaining({ number: "551998765432" }),
  );
  expect((await dbTeste.select().from(pessoaContato))[0].idapchat).toBe(42n);
});

it("08/RN-CT-010: reúne os números em uma leitura e limita a cinco preparações remotas concorrentes", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const pessoas = [];
  for (let i = 0; i < 7; i++)
    pessoas.push(await criarPessoa(dbTeste, escritorioId));
  const contatos = pessoas.map(({ id: pessoaId }, i) => ({
    escritorioId,
    pessoaId,
    telefone: "113333000" + i,
    nome: "Contato " + i,
  }));
  await dbTeste.insert(pessoaContato).values(contatos);
  const api = new ApchatApiFake();
  const banco = new ApchatBancoFake();
  banco.programar(
    "contatosPorNumeros",
    contatos.map(({ telefone, nome }, i) => ({
      id: i + 1,
      number: "55" + telefone,
      name: nome,
    })),
  );
  let simultaneos = 0;
  let maximo = 0;
  const espelho = {
    espelhar: vi.fn(async () => {
      maximo = Math.max(maximo, ++simultaneos);
      await new Promise((resolver) => setTimeout(resolver, 60));
      simultaneos--;
    }),
    desligar: vi.fn(async () => {}),
    transferir: vi.fn(async () => ""),
    fechar: vi.fn(async () => {}),
  };
  const resultado = await sincronizarLoteContatosApchat(
    {
      db: dbTeste,
      escritorioId,
      agora: new Date(),
      requestId: "lote",
    },
    pessoas.map(({ id }) => id),
    { api, banco, espelho },
  );
  expect(resultado).toHaveLength(7);
  expect(espelho.espelhar).toHaveBeenCalledTimes(7);
  expect(maximo).toBeGreaterThan(1);
  expect(maximo).toBeLessThanOrEqual(5);
  expect(
    banco.consultas.filter(({ operacao }) => operacao === "contatosPorNumeros"),
  ).toHaveLength(1);
  banco.programar(
    "contatosPorNumeros",
    new Error("Banco fictício indisponível"),
  );
  const rejeitados = await sincronizarLoteContatosApchat(
    { db: dbTeste, escritorioId, agora: new Date(), requestId: "lote-falhou" },
    pessoas.map(({ id }) => id),
    { api, banco, espelho },
  );
  expect(rejeitados.map((registro) => registro?.situacao)).toEqual(
    Array(7).fill("ERRO"),
  );
  expect(
    await dbTeste
      .select()
      .from(apchatFila)
      .where(eq(apchatFila.escritorioId, escritorioId)),
  ).toHaveLength(7);
  expect(
    banco.consultas.filter(({ operacao }) => operacao === "contatosPorNumeros"),
  ).toHaveLength(2);
});

it("08/RN-CT-009: só transfere histórico quando o telefone antigo deixa os cadastros ativos", async () => {
  vi.stubEnv("APP_ENV", "producao");
  const { id: escritorioId } = await criarEscritorio(dbTeste);
  const local = await criarPessoa(dbTeste, escritorioId);
  const antigo = "5519998765432";
  const novo = "5519998755555";
  await dbTeste.insert(pessoaContato).values([
    { escritorioId, pessoaId: local.id, telefone: antigo },
    { escritorioId, pessoaId: local.id, telefone: novo },
  ]);
  const banco = new ApchatBancoFake();
  banco.programar("contatosPorNumeros", [
    { id: 42, number: antigo, name: "Antigo" },
    { id: 44, number: novo, name: "Novo" },
  ]);
  const espelho = {
    espelhar: vi.fn(async () => {}),
    desligar: vi.fn(async () => {}),
    transferir: vi.fn(async () => ""),
    fechar: vi.fn(async () => {}),
  };
  const trocar = (idAntigo?: number) =>
    dbTeste.transaction((tx) =>
      processarTrocaContatoApchat(
        tx,
        escritorioId,
        antigo,
        novo,
        {
          banco,
          espelho,
        },
        idAntigo,
      ),
    );
  await expect(trocar()).resolves.toBe(true);
  expect(espelho.transferir).not.toHaveBeenCalled();
  await dbTeste.delete(pessoaContato).where(eq(pessoaContato.telefone, antigo));
  await expect(trocar(43)).resolves.toBe(true);
  expect(espelho.transferir).not.toHaveBeenCalled();
  await expect(trocar(42)).resolves.toBe(true);
  expect(espelho.transferir).toHaveBeenCalledExactlyOnceWith(42, 44);
});
