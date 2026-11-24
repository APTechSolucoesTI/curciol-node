export {
  salvarPessoa,
  adicionarPapelPessoa,
  type DadosPessoa,
} from "./pessoa.service.ts";
export { inativarPessoa } from "./inativacao.service.ts";
export {
  listarPessoas,
  detalharPessoa,
  lerPessoaNoPapel,
  opcoesPessoa,
  buscarHomonimo,
  pessoaJaTemPapel,
  verificarPessoaAtiva,
  filtroPapelPessoa,
} from "./leitura.service.ts";
export {
  consultarCepCadastro,
  consultarCnpjCadastro,
} from "./cadastro-externo.service.ts";
export {
  analisarTelefonePessoa,
  ConfirmacaoContato,
} from "./contato.service.ts";
export { ConfirmacaoRetiradaConsentimento } from "./consentimento.ts";
export {
  baixarArquivoPessoa,
  enviarArquivoPessoa,
} from "./arquivos.service.ts";
