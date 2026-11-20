import { ErroNegocio } from "@curciol/shared/erros";
import type { Contexto } from "../contexto.ts";
import type { PapelPessoa } from "./vinculos.service.ts";

type Transacao = Parameters<Parameters<Contexto["db"]["transaction"]>[0]>[0];

export type LembretesPessoa = {
  contarPendentes(
    tx: Transacao,
    escritorioId: bigint,
    pessoaId: bigint,
  ): Promise<number>;
  cancelarPendentes(
    tx: Transacao,
    escritorioId: bigint,
    pessoaId: bigint,
    motivo: string,
  ): Promise<void>;
};

export class ConfirmacaoRetiradaConsentimento extends ErroNegocio {
  constructor(readonly quantidade: number) {
    super(
      "confirmar_retirada_consentimento",
      quantidade === 1
        ? "Há um lembrete agendado. Deseja cancelar o lembrete e tirar a autorização?"
        : "Há " +
            quantidade +
            " lembretes agendados. Deseja cancelar os lembretes e tirar a autorização?",
      409,
    );
  }
}

// PENDENCIA PEND-023: ligar as operações transacionais ao armazenamento dos lembretes quando o agendamento o criar.
export async function confirmarRetiradaConsentimento(
  tx: Transacao,
  escritorioId: bigint,
  pessoaId: bigint,
  papel: PapelPessoa | undefined,
  confirmado: boolean | undefined,
  lembretes?: LembretesPessoa,
) {
  if (!lembretes) return;
  const quantidade = await lembretes.contarPendentes(
    tx,
    escritorioId,
    pessoaId,
  );
  if (!quantidade) return;
  if (papel !== "cliente")
    throw new ErroNegocio(
      "retirar_consentimento_no_cliente",
      "Este cliente tem lembrete agendado. Para tirar a autorização, use o cadastro do cliente.",
      409,
    );
  if (!confirmado) throw new ConfirmacaoRetiradaConsentimento(quantidade);
  await lembretes.cancelarPendentes(
    tx,
    escritorioId,
    pessoaId,
    "Retirada da autorização pelo cliente",
  );
}
