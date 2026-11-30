import { createHash } from "node:crypto";
import {
  ApchatApiHttp,
  ErroBancoApchat,
  type ApchatBanco,
} from "@curciol/integrations/apchat";
import type { ConfiguracaoApchat } from "@curciol/shared/mensageria";
import type { Contexto } from "../contexto.ts";
import { criarBancoApchat, idIntegracaoApchat } from "./apchat-canal.ts";
import { carregarConfiguracaoApchat } from "./apchat.ts";
import { lerVinculoApchat } from "./apchat-usuarios.service.ts";
import { idApchat } from "./apchat-visibilidade.service.ts";

type Escopo = Pick<Contexto, "db" | "escritorioId"> & {
  usuario: { id: number };
  agora?: Date;
};
type BancoAcessos = Pick<ApchatBanco, "acessos" | "configuracoes">;
const mensagens = {
  sem_integracao:
    "A integração com o APChat não está configurada (Escritório › Configurações › APChat). Notificações e acessos bloqueados.",
  erro: "O APChat não está respondendo. Notificações e acessos ficam bloqueados até a conexão voltar.",
  sem_ligacao:
    "Seu usuário não está vinculado a um usuário do APChat (Administração › Usuários das integrações).",
  sem_atendente:
    "O usuário do APChat vinculado a você não existe mais no APChat (Administração › Usuários das integrações).",
  sem_servidor:
    "O servidor do APChat da URL do Escritório não tem banco cadastrado na Curciol. Notificações e acessos bloqueados.",
  outra_empresa:
    "A integração do Escritório (URL e token) não é da mesma empresa do banco do APChat ligado à Curciol. Notificações e acessos bloqueados até as duas configurações serem da mesma empresa.",
  sem_conferencia:
    "Não foi possível conferir se a integração do Escritório é da mesma empresa do banco do APChat (as funções da Curciol no APChat precisam ser atualizadas). Notificações e acessos bloqueados.",
} as const;
type Situacao = keyof typeof mensagens;

export function bloqueioApchat(situacao: Situacao) {
  return {
    situacao,
    motivo: mensagens[situacao],
    rotulo: situacao === "erro" ? "Fora de serviço" : "Indisponível",
  };
}
export type BloqueioApchat = ReturnType<typeof bloqueioApchat>;

export type DependenciasAcessoApchat = {
  carregar: typeof carregarConfiguracaoApchat;
  abrirBanco: (config: ConfiguracaoApchat) => ApchatBanco;
  testarApi: (config: ConfiguracaoApchat) => Promise<boolean>;
};
const padrao: DependenciasAcessoApchat = {
  carregar: carregarConfiguracaoApchat,
  abrirBanco: criarBancoApchat,
  testarApi: ({ urlApi, token }) =>
    new ApchatApiHttp({ url: urlApi, token }).testarConexao(),
};
const conferencias = new WeakMap<
  Escopo["db"],
  Map<
    number,
    {
      identidade: string;
      ate: number;
      resultado: Promise<Situacao | "ok">;
    }
  >
>();

export function identidadeIntegracaoApchat(config: ConfiguracaoApchat) {
  return createHash("sha256")
    .update(JSON.stringify([config.urlApi, config.urlBanco, config.token]))
    .digest("hex");
}

function situacaoBanco(erro: unknown): Situacao {
  if (erro instanceof ErroBancoApchat && erro.motivo) return erro.motivo;
  if (
    typeof erro === "object" &&
    erro !== null &&
    "code" in erro &&
    erro.code === "42883"
  )
    return "sem_conferencia";
  return "erro";
}

async function conferir(
  banco: ApchatBanco,
  config: ConfiguracaoApchat,
  testarApi: DependenciasAcessoApchat["testarApi"],
): Promise<Situacao | "ok"> {
  try {
    if (!(await banco.integracaoDaEmpresa())) return "outra_empresa";
    return (await testarApi(config)) ? "ok" : "erro";
  } catch (erro) {
    return situacaoBanco(erro);
  }
}

export async function vinculoAcessoApchat(ctx: Escopo, servidor: string) {
  const vinculo = await lerVinculoApchat(
    ctx.db,
    BigInt(ctx.escritorioId),
    BigInt(ctx.usuario.id),
    servidor,
  );
  const atendente = idApchat(vinculo?.apchatUsuarioId?.toString());
  return vinculo && atendente !== null
    ? {
        atendente,
        avisos: vinculo.avisos,
        mostrarAbertos: vinculo.mostrarAbertos,
      }
    : null;
}

export async function comIntegracaoApchat<T>(
  ctx: Escopo,
  opcao: {
    avisos: boolean;
    revalidarApi?: boolean;
    dependencias?: DependenciasAcessoApchat;
  },
  usar: (fonte: {
    banco: ApchatBanco;
    servidor: string;
    identidade: string;
    atendente: number;
    mostrarAbertos: boolean;
  }) => Promise<T>,
): Promise<{ valor: T } | BloqueioApchat | null> {
  const deps = opcao.dependencias ?? padrao;
  const config = await deps
    .carregar(ctx.db, BigInt(ctx.escritorioId))
    .catch(() => null);
  if (!config) return bloqueioApchat("sem_integracao");
  const servidor = new URL(config.urlApi).hostname;
  const vinculo = await vinculoAcessoApchat(ctx, servidor);
  if (opcao.avisos && vinculo?.avisos === false) return null;
  if (!config.urlBanco) return bloqueioApchat("sem_servidor");
  if (!idIntegracaoApchat(config.urlApi))
    return bloqueioApchat("outra_empresa");
  if (!vinculo) return bloqueioApchat("sem_ligacao");

  // PENDENCIA PEND-091: a autorização no adaptador continua valendo a cada leitura.
  const identidade = identidadeIntegracaoApchat(config);
  const agora = ctx.agora?.getTime() ?? Date.now();
  const mapa = conferencias.get(ctx.db) ?? new Map();
  conferencias.set(ctx.db, mapa);
  let banco: ApchatBanco | undefined;
  try {
    let certificado = mapa.get(ctx.escritorioId);
    if (
      !certificado ||
      certificado.identidade !== identidade ||
      certificado.ate <= agora
    ) {
      banco = deps.abrirBanco(config);
      certificado = {
        identidade,
        ate: agora + 60_000,
        resultado: conferir(banco, config, deps.testarApi),
      };
      mapa.set(ctx.escritorioId, certificado);
    }
    const situacao = await certificado.resultado;
    if (situacao !== "ok") return bloqueioApchat(situacao);
    if (
      opcao.revalidarApi &&
      !banco &&
      !(await deps.testarApi(config).catch(() => false))
    ) {
      certificado.resultado = Promise.resolve("erro");
      return bloqueioApchat("erro");
    }
    banco ??= deps.abrirBanco(config);
    return { valor: await usar({ banco, servidor, identidade, ...vinculo }) };
  } catch (erro) {
    return bloqueioApchat(situacaoBanco(erro));
  } finally {
    await banco?.fechar().catch(() => {});
  }
}

type Acessos = {
  acessos: Awaited<ReturnType<BancoAcessos["acessos"]>>;
  config: Awaited<ReturnType<BancoAcessos["configuracoes"]>>;
};
const acessos = new WeakMap<
  Escopo["db"],
  Map<
    string,
    {
      identidade: string | BancoAcessos;
      atendente: number;
      ate: number;
      valor?: Acessos;
      pendente?: Promise<Acessos>;
    }
  >
>();
const chaveUsuario = (ctx: Escopo) => ctx.escritorioId + ":" + ctx.usuario.id;

export function esquecerAcessosApchat(ctx: Escopo) {
  acessos.get(ctx.db)?.delete(chaveUsuario(ctx));
}

export async function lerAcessosApchat(
  ctx: Escopo,
  banco: BancoAcessos,
  atendente: number,
  identidade: string | BancoAcessos = banco,
): Promise<Acessos> {
  const mapa = acessos.get(ctx.db) ?? new Map();
  acessos.set(ctx.db, mapa);
  const chave = chaveUsuario(ctx);
  const registro = mapa.get(chave);
  const anterior =
    registro?.atendente === atendente && registro.identidade === identidade
      ? registro
      : undefined;
  const agora = ctx.agora?.getTime() ?? Date.now();
  if (anterior?.pendente) return anterior.pendente;
  if (anterior?.valor && anterior.ate > agora) return anterior.valor;
  const consulta = {
    identidade,
    atendente,
    ate: agora,
    valor: anterior?.valor,
    pendente: undefined as Promise<Acessos> | undefined,
  };
  mapa.set(chave, consulta);
  consulta.pendente = (async () => {
    try {
      const atual = await banco.acessos(atendente);
      if (!atual.existe) {
        if (mapa.get(chave) === consulta) mapa.delete(chave);
        return { acessos: atual, config: {} };
      }
      const config = await banco.configuracoes().catch((erro: unknown) => {
        if (situacaoBanco(erro) !== "erro" || !anterior?.valor) throw erro;
        return anterior.valor.config;
      });
      consulta.valor = { acessos: atual, config };
      consulta.ate = agora + 300_000;
      return consulta.valor;
    } catch (erro) {
      if (situacaoBanco(erro) === "erro" && anterior?.valor)
        return anterior.valor;
      if (mapa.get(chave) === consulta) mapa.delete(chave);
      throw erro;
    } finally {
      consulta.pendente = undefined;
    }
  })();
  return consulta.pendente;
}
