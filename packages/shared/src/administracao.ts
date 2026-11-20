import { z } from "zod";

const nome = z.string().trim().min(1).max(160);
const email = z.union([z.email().max(254), z.literal("")]);
const id = z.int().positive();
const acoes = z
  .array(
    z.strictObject({
      programaId: id,
      acoes: z.array(z.string().min(1).max(100)).max(50),
    }),
  )
  .max(400);

export const schemaPerfil = z.strictObject({ nome, email });
export const schemaTrocarSenha = z.strictObject({
  atual: z.string().min(1).max(1024),
  nova: z.string().min(1).max(1024),
});
export const schemaAdministracao = z.discriminatedUnion("operacao", [
  z.strictObject({
    operacao: z.literal("usuario"),
    id: id.optional(),
    nome,
    email,
    login: z.string().trim().min(1).max(254),
    senha: z.string().max(1024),
    escritorios: z.array(id).max(200),
    escritorioPadrao: id.optional(),
    grupos: z.array(id).max(200),
    permissoes: acoes,
  }),
  z.strictObject({
    operacao: z.literal("grupo"),
    id: id.optional(),
    nome,
    descricao: z.string().trim().max(1000),
    permissoes: acoes,
  }),
  z.strictObject({
    operacao: z.literal("estado_usuario"),
    id,
    ativo: z.boolean(),
  }),
  z.strictObject({ operacao: z.literal("redefinir_usuario"), id }),
  z.strictObject({ operacao: z.literal("desativar_totp"), id }),
  z.strictObject({ operacao: z.literal("derrubar_sessao"), id }),
]);
export type OperacaoAdministracao = z.infer<typeof schemaAdministracao>;

export const secoesAdmin = {
  usuarios: {
    titulo: "Usuários",
    programa: "admin-usuarios",
    colunas: ["nome", "login", "email", "ativo"],
  },
  grupos: {
    titulo: "Grupos",
    programa: "admin-grupos",
    colunas: ["nome", "descricao"],
  },
  "usuarios-on-line": {
    titulo: "Usuários on-line",
    programa: "admin-usuarios-online",
    colunas: ["nome", "login", "ultimoUsoEm", "ip"],
  },
  "logs-de-acesso": {
    titulo: "Logs de acesso",
    programa: "admin-logs-acesso",
    colunas: ["nome", "loginEm", "logoutEm", "ip"],
  },
  "logs-de-alteracao": {
    titulo: "Logs de alteração",
    programa: "admin-logs-alteracao",
    colunas: ["entidade", "entidadeId", "nome", "acao", "criadoEm"],
  },
  "log-de-tarefas-agendadas": {
    titulo: "Log de tarefas agendadas",
    programa: "admin-tarefas-agendadas",
    colunas: ["job", "inicio", "fim", "status", "mensagem"],
  },
} as const;
export type SecaoAdmin = keyof typeof secoesAdmin;
export function secaoAdmin(valor: string): valor is SecaoAdmin {
  return Object.hasOwn(secoesAdmin, valor);
}
