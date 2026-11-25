import type { ConferenciaApchat } from "@curciol/integrations/apchat";
import { ErroNegocio } from "@curciol/shared/erros";

const estadosAtivos = new Set([
  "enabled",
  "true",
  "t",
  "1",
  "yes",
  "sim",
  "on",
]);

export function opcaoApchatLigada(valor: unknown) {
  return estadosAtivos.has(
    String(valor ?? "")
      .trim()
      .toLowerCase(),
  );
}

export function idApchat(valor: unknown): number | null {
  if (typeof valor !== "number" && typeof valor !== "string") return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

function ids(valor: unknown): number[] {
  let dados: unknown = valor;
  if (typeof dados === "string") {
    try {
      dados = JSON.parse(dados);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(dados)) return [];
  return dados.flatMap((entrada: unknown) => {
    const numero = idApchat(
      entrada && typeof entrada === "object"
        ? "id" in entrada
          ? entrada.id
          : "userId" in entrada
            ? entrada.userId
            : null
        : entrada,
    );
    return numero == null ? [] : [numero];
  });
}

export function podeVerTicketApchat(
  eu: number,
  dados: ConferenciaApchat,
): boolean {
  const { ticket, acessos, config } = dados;
  if (!idApchat(eu) || !opcaoApchatLigada(acessos.existe)) return false;
  const opcao = (chave: string) => opcaoApchatLigada(config[chave]);
  const atendente = idApchat(ticket.userId);
  const fila = idApchat(ticket.queueId);
  const canal = idApchat(ticket.whatsappId);
  const canais = ids(acessos.canais);
  const filas = ids(acessos.filas);
  const dele = atendente === eu;
  const naFila = fila != null && filas.includes(fila);
  const noCanal = canal != null && canais.includes(canal);
  const convite =
    opcaoApchatLigada(ticket.shared) && ids(ticket.userIdArray).includes(eu);
  const grupo = opcaoApchatLigada(ticket.isGroup);
  const delegados = grupo ? ids(ticket.groupUserIdArray) : [];
  const delegado = delegados.includes(eu);
  if (
    opcao("NotViewTicketsChatBot") &&
    atendente == null &&
    fila == null &&
    idApchat(ticket.chatFlowId)
  )
    return false;

  const perfil = acessos.perfil?.toLowerCase();
  const supervisor = perfil === "super";
  if (
    perfil === "admin" ||
    perfil === "superadmin" ||
    (supervisor && opcao("supervisorAdmin")) ||
    opcaoApchatLigada(acessos.ver_todos)
  ) {
    if (
      supervisor &&
      opcao("supervisorChannelScoped") &&
      canais.length &&
      !noCanal
    )
      return false;
    if (supervisor && opcaoApchatLigada(acessos.configs.supervisorViewDept))
      return naFila || dele || convite || delegado;
    return true;
  }
  if (canais.length && !opcao("inboundByQueueOnly") && !noCanal) return false;
  if (grupo) {
    if (delegados.length) return delegado;
    if (
      opcao("NotViewAssignedTickets") &&
      atendente != null &&
      !dele &&
      !convite
    )
      return false;
    return opcao("showGroupsForAll") || naFila || dele;
  }
  const carteira = ids(dados.carteira).includes(eu);
  if (
    filas.length &&
    !naFila &&
    !(
      dele ||
      convite ||
      carteira ||
      (atendente == null && opcao("nullTickets"))
    )
  )
    return false;
  return (
    !opcao("NotViewAssignedTickets") ||
    atendente == null ||
    dele ||
    convite ||
    (ticket.status === "closed" && opcao("showClosedForAll"))
  );
}

export function urlTicketApchat(
  ticketId: number,
  urlTela = "https://app.apchat.com.br",
) {
  const base = new URL(urlTela);
  if (
    !idApchat(ticketId) ||
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new ErroNegocio(
      "apchat_link_invalido",
      "Endereço da tela ou ticket do APChat inválido.",
      422,
    );
  base.pathname = base.pathname.replace(/\/+$/u, "") + "/atendimento";
  base.searchParams.set("ticketId", String(ticketId));
  return base.href;
}

export function urlAppApchat(
  tipo: "ticket" | "usuario" | "equipe" | "inicio",
  identificador?: number,
) {
  if (tipo === "inicio") return "web+apchat://inicio";
  if (!idApchat(identificador))
    throw new ErroNegocio(
      "apchat_link_invalido",
      "Identificador do APChat inválido.",
      422,
    );
  return (
    "web+apchat://" +
    (tipo === "ticket" ? "ticket" : "chat/" + tipo) +
    "/" +
    identificador
  );
}
