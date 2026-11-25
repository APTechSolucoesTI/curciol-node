export type StatusErroNegocio =
  | 400
  | 401
  | 403
  | 404
  | 409
  | 410
  | 413
  | 422
  | 429
  | 502;

export class ErroNegocio extends Error {
  readonly codigo: string;
  readonly status: StatusErroNegocio;

  constructor(codigo: string, mensagem: string, status: StatusErroNegocio) {
    super(mensagem);
    this.name = "ErroNegocio";
    this.codigo = codigo;
    this.status = status;
  }
}
