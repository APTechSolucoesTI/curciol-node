"use client";

import {
  papeisPessoa,
  formatarDocumentoPessoa,
  schemaPessoa,
  type FormularioPessoaDados,
  type SecaoPessoa,
  type TipoArquivoPessoa,
} from "@curciol/shared/pessoas";
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  FormSection,
  Input,
  Label,
  LoadingState,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@curciol/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { ErroApi, requisitar } from "../../lib/api-cliente";
import { Campo, SelecaoMultipla } from "./campos";
import {
  apiPessoas,
  json,
  valoresPessoa,
  type OpcoesPessoa,
  type PessoaDetalhe,
  type RetornoPessoa,
} from "./dados";
import {
  ContatosPessoa,
  EnderecosPessoa,
  RepresentantesPessoa,
} from "./grades";
import { HistoricoApchat } from "../apchat/historico";
import { HistoricoApmail } from "../email/apmail";
import { EnviarAcessoPortal } from "./enviar-acesso-portal";
import Link from "next/link";

type Props = {
  secao: SecaoPessoa;
  aba: string;
  registro?: PessoaDetalhe;
  dadosIniciais?: Pick<FormularioPessoaDados, "nome" | "telefone">;
  opcoes: OpcoesPessoa;
  podeEditar: boolean;
  podeExcluir: boolean;
  podeCriar: boolean;
  podeCriarRepresentante?: boolean;
  podeEnviarArquivo?: boolean;
  podeVerTarefas?: boolean;
  podeEnviarAcessoPortal?: boolean;
  onMutacao: (ocupado: boolean) => void;
  onAbrir: (id: string) => void;
  onSalvo: (id: string, aba: string, aviso?: string, nome?: string) => void;
  onInativado: (texto: string) => void;
};
type Pergunta = {
  titulo: string;
  mensagem: string;
  confirmar: () => void;
  rotulo?: string;
  alternativa?: { rotulo: string; acao: () => void };
};
const camposContato = new Set(["telefone", "email", "contatos"]);
function tabCampo(campo: string) {
  const inicio = campo.split(".")[0];
  return inicio === "enderecos" || inicio === "representantes"
    ? inicio
    : camposContato.has(inicio) && inicio === "contatos"
      ? "contatos"
      : inicio === "usuarioId"
        ? "informacoes"
        : "dados";
}

export function FormularioPessoa({
  secao,
  aba,
  registro,
  dadosIniciais,
  opcoes,
  podeEditar,
  podeExcluir,
  podeCriar,
  podeCriarRepresentante,
  podeEnviarArquivo,
  podeVerTarefas,
  podeEnviarAcessoPortal,
  onMutacao,
  onAbrir,
  onSalvo,
  onInativado,
}: Props) {
  const form = useForm<FormularioPessoaDados>({
    defaultValues: {
      ...valoresPessoa(secao, registro),
      ...(!registro ? dadosIniciais : undefined),
    },
  });
  const id = useId();
  const [tab, setTab] = useState(aba);
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState("");
  const [info, setInfo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pergunta, setPergunta] = useState<Pergunta>();
  const [arquivo, setArquivo] = useState<
    Partial<Record<TipoArquivoPessoa, File>>
  >({});
  const [novoRepresentante, setNovoRepresentante] = useState(false);
  const [representante, setRepresentante] = useState<{
    linha: number;
    id: string;
    nome: string;
  }>();
  const trava = useRef(false);
  const programa = papeisPessoa[secao];
  const url = apiPessoas(secao);
  const pessoaUrl = registro ? url + "/" + registro.id : url;
  const juridica = form.watch("tipo") === "PJ";
  const profissional = secao === "profissionais";
  const classificavel = secao === "clientes" || secao === "parte-contraria";
  const tipoProfissional = opcoes.tipos.find(
    (t) => t.id === form.watch("tipoProfissionalId"),
  );
  const abaRepresentante =
    secao === "clientes" || secao === "representantes-legais";

  function mostrarErro(falha: unknown, valores?: FormularioPessoaDados) {
    const texto =
      falha instanceof Error
        ? falha.message
        : "Não foi possível concluir a operação.";
    if (falha instanceof ErroApi && valores) {
      const detalhes = (falha.detalhes ?? {}) as {
        telefone?: string;
        dono?: { nome: string };
        nomeDigitado?: string;
      };
      if (falha.codigo === "confirmar_retirada_consentimento") {
        setPergunta({
          titulo: "Lembrete agendado",
          mensagem: texto,
          rotulo: "Tirar a autorização",
          confirmar: () =>
            void salvar({ ...valores, confirmarRetiradaConsentimento: true }),
          alternativa: {
            rotulo: "Manter a autorização",
            acao: () => form.setValue("aceitaReceberMensagensWhatsapp", true),
          },
        });
        return;
      }
      if (falha.codigo === "confirmar_troca_telefone") {
        setPergunta({
          titulo: "Troca de número",
          mensagem: texto,
          rotulo: "Confirmar a troca",
          confirmar: () =>
            void salvar({ ...valores, confirmarTrocaTelefone: true }),
        });
        return;
      }
      if (falha.codigo === "confirmar_email_principal") {
        setPergunta({
          titulo: "E-mail do contato principal",
          mensagem: texto,
          rotulo: "Levar para o novo principal",
          confirmar: () =>
            void salvar({ ...valores, escolhaEmailPrincipal: "levar" }),
          alternativa: {
            rotulo: "Manter no contato anterior",
            acao: () =>
              void salvar({ ...valores, escolhaEmailPrincipal: "manter" }),
          },
        });
        return;
      }
      if (
        falha.codigo === "confirmar_nome_contato" &&
        detalhes.dono &&
        detalhes.telefone
      ) {
        const atuais = valores;
        const telefone = detalhes.telefone;
        function confirmarNome(escolha: "usar_dono" | "manter") {
          void salvar({
            ...atuais,
            contatos: atuais.contatos?.map((c) =>
              (c.telefone ?? "").replace(/\D/g, "").endsWith(telefone)
                ? { ...c, confirmarNome: escolha }
                : c,
            ),
          });
        }
        setPergunta({
          titulo: "Nome do contato",
          mensagem: texto,
          rotulo: "Usar " + detalhes.dono.nome.slice(0, 35),
          confirmar: () => confirmarNome("usar_dono"),
          alternativa: {
            rotulo:
              "Manter " +
              (detalhes.nomeDigitado ?? "nome digitado").slice(0, 35),
            acao: () => confirmarNome("manter"),
          },
        });
        return;
      }
      for (const [nome, mensagens] of Object.entries(falha.campos ?? {}))
        if (nome !== "_")
          form.setError(nome as FieldPath<FormularioPessoaDados>, {
            message: mensagens[0],
          });
      const primeiro = Object.keys(falha.campos ?? {})[0];
      if (primeiro) setTab(tabCampo(primeiro));
    }
    setErro(texto);
  }

  async function salvar(valores: FormularioPessoaDados, associar?: string) {
    if (trava.current) return;
    trava.current = true;
    setOcupado(true);
    onMutacao(true);
    setErro("");
    setInfo("");
    form.clearErrors();
    try {
      const endereco = associar ? url + "/" + associar + "/papel" : pessoaUrl;
      const resultado = await requisitar<RetornoPessoa>(
        endereco,
        json(registro && !associar ? "PUT" : "POST", valores),
      );
      if (resultado.conflito) {
        if (resultado.jaTemPapel) {
          setPergunta({
            titulo: "Cadastro existente",
            mensagem:
              "Já existe um cadastro com a mesma identificação. Deseja abrir esse cadastro?",
            rotulo: "Abrir cadastro",
            confirmar: () => onAbrir(resultado.pessoaId),
          });
        } else if (resultado.conflito === "cpf" && podeCriar) {
          setPergunta({
            titulo: "Pessoa já cadastrada",
            mensagem:
              "A identificação pertence a outro cadastro. Deseja adicionar como " +
              programa.singular +
              "?",
            rotulo: "Adicionar como " + programa.singular,
            confirmar: () => void salvar(valores, resultado.pessoaId),
          });
        } else
          setErro("O registro profissional já está em uso em outro cadastro.");
        return;
      }
      let mensagem: string | undefined;
      try {
        for (const [tipo, item] of Object.entries(arquivo)) {
          const corpo = new FormData();
          corpo.set("arquivo", item);
          await requisitar(
            url + "/" + resultado.pessoaId + "/arquivo?tipo=" + tipo,
            { method: "POST", body: corpo },
          );
        }
        mensagem =
          [
            resultado.aviso ? "Há outro cadastro com este RG/CIN." : "",
            ...(resultado.avisosContato ?? []),
          ]
            .filter(Boolean)
            .join(" ") || undefined;
      } catch (erroArquivo) {
        mensagem =
          erroArquivo instanceof Error
            ? erroArquivo.message
            : "Não foi possível enviar o arquivo.";
      }
      onSalvo(
        resultado.pessoaId,
        tab,
        mensagem ? "Cadastro salvo. " + mensagem : undefined,
        valores.nome,
      );
    } catch (falha) {
      mostrarErro(falha, valores);
    } finally {
      trava.current = false;
      setOcupado(false);
      onMutacao(false);
    }
  }

  async function consultar(
    tipo: "cnpj" | "telefone" | "homonimo",
    valor: string,
  ) {
    if (!valor.trim() || buscando) return;
    setBuscando(tipo);
    setInfo("");
    try {
      const entrada = json("POST", { tipo, valor, id: registro?.id });
      if (tipo === "cnpj") {
        const dados = await requisitar<{
          nome: string;
          telefone: string | null;
          endereco: {
            cidadeId: string | null;
            cep: string | null;
            rua: string | null;
            bairro: string | null;
            numero: string | null;
            complemento: string | null;
            cidade: string;
            uf: string;
          };
        } | null>(url + "/consulta", entrada);
        if (!dados) {
          setInfo(
            "Não foi possível consultar o CNPJ. Preencha os dados manualmente.",
          );
          return;
        }
        if (form.getValues("cpfCnpj") !== valor) return;
        form.setValue("nome", dados.nome);
        if (dados.telefone) form.setValue("telefone", dados.telefone);
        const { cidadeId, cep, rua, bairro, numero, complemento } =
          dados.endereco;
        const atuais = form.getValues("enderecos") ?? [];
        if (cidadeId && cep && rua && bairro && numero) {
          form.setValue("enderecos", [
            ...atuais,
            {
              cidadeId,
              cep,
              rua,
              bairro,
              numero,
              complemento,
              principal: !atuais.length,
            },
          ]);
        }
        setInfo("Dados do CNPJ preenchidos.");
      } else if (tipo === "telefone") {
        const dados = await requisitar<{
          invalido: boolean;
          dono: { nome: string } | null;
        }>(url + "/consulta", entrada);
        if (form.getValues("telefone") !== valor) return;
        setInfo(
          dados.invalido
            ? "Telefone inválido. Confira o DDD e o número."
            : dados.dono
              ? "Este número é principal de " +
                dados.dono.nome +
                ". Ao salvar, ele ficará como contato secundário."
              : "",
        );
      } else {
        const pessoa = await requisitar<{
          id: string;
          nome: string;
          secaoAcessivel: SecaoPessoa | null;
        } | null>(url + "/consulta", entrada);
        if (form.getValues("nome") !== valor) return;
        if (pessoa?.secaoAcessivel) {
          const secaoDestino = pessoa.secaoAcessivel;
          setPergunta({
            titulo: "Nome já cadastrado",
            mensagem: "Existe um cadastro com o nome " + pessoa.nome + ".",
            confirmar: () => {
              if (secaoDestino === secao) onAbrir(pessoa.id);
              else
                window.location.assign(
                  "/pessoas/" +
                    secaoDestino +
                    "?id=" +
                    encodeURIComponent(pessoa.id),
                );
            },
            rotulo: "Abrir cadastro",
          });
        } else
          setInfo(
            pessoa
              ? "Existe um cadastro com este nome em outro papel."
              : "Nome não cadastrado.",
          );
      }
    } catch (falha) {
      mostrarErro(falha);
    } finally {
      setBuscando("");
    }
  }

  async function inativar() {
    if (!registro) return;
    try {
      const resultado = await requisitar<{
        inativada: boolean;
        usos: string[];
      }>(pessoaUrl, json("DELETE"));
      const prefixo = resultado.inativada
        ? "Cadastro inativado."
        : "Papel removido do cadastro.";
      onInativado(
        prefixo +
          (resultado.usos.length
            ? " Vínculos em " + resultado.usos.join(", ") + "."
            : ""),
      );
    } catch (falha) {
      mostrarErro(falha);
      throw falha;
    }
  }

  function arquivoCampo(
    tipo: TipoArquivoPessoa,
    label: string,
    existente?: boolean,
  ) {
    return (
      <div className="space-y-1">
        {podeEditar && podeEnviarArquivo && (
          <>
            <Label htmlFor={id + tipo}>{label}</Label>
            <Input
              id={id + tipo}
              type="file"
              accept={
                tipo === "foto"
                  ? "image/png,image/jpeg,image/gif"
                  : "image/png,image/jpeg"
              }
              onChange={(e) => {
                const item = e.currentTarget.files?.[0];
                setArquivo((v) => ({ ...v, [tipo]: item }));
              }}
            />
          </>
        )}
        {existente && (
          <a
            className="block text-sm text-primary underline"
            href={pessoaUrl + "/arquivo?tipo=" + tipo}
          >
            Baixar {label.toLowerCase()}
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form
        noValidate
        onSubmit={form.handleSubmit((valores) => {
          form.clearErrors();
          const validado = schemaPessoa.safeParse(valores);
          if (validado.success) return salvar(validado.data);
          for (const problema of validado.error.issues)
            form.setError(
              problema.path.join(".") as FieldPath<FormularioPessoaDados>,
              { message: problema.message },
            );
          setTab(tabCampo(validado.error.issues[0]?.path.join(".") ?? ""));
          setErro("Confira os campos destacados.");
        })}
        className="space-y-4 px-4 pb-4"
      >
        {erro && (
          <p
            role="alert"
            className="rounded-md border border-destructive bg-card p-3 text-sm text-destructive"
          >
            {erro}
          </p>
        )}
        {info && (
          <p role="status" className="text-sm text-muted-foreground">
            {info}
          </p>
        )}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto max-w-full flex-wrap justify-start">
            <TabsTrigger value="dados">Dados cadastrais</TabsTrigger>
            <TabsTrigger value="enderecos">Endereços</TabsTrigger>
            <TabsTrigger value="contatos">Contatos</TabsTrigger>
            {abaRepresentante && (
              <TabsTrigger value="representantes">
                {secao === "clientes"
                  ? "Representantes legais"
                  : "Linha do tempo"}
              </TabsTrigger>
            )}
            {profissional && (
              <TabsTrigger value="especialidades">Especialidades</TabsTrigger>
            )}
            {registro || profissional ? (
              <TabsTrigger value="informacoes">
                Informações de cadastro
              </TabsTrigger>
            ) : null}
            {secao === "clientes" && registro?.escritorioId && <TabsTrigger value="whatsapp">Histórico do WhatsApp</TabsTrigger>}
            {secao === "clientes" && registro?.escritorioId && <TabsTrigger value="atendimentos">Atendimentos</TabsTrigger>}
            {secao === "clientes" && registro && podeVerTarefas && <TabsTrigger value="tarefas">Tarefas</TabsTrigger>}
          </TabsList>
          <fieldset disabled={!podeEditar || ocupado} className="min-w-0">
            <TabsContent value="dados" className="space-y-4">
              <FormSection title="Identificação">
                <Campo
                  form={form}
                  name="tipo"
                  label="Tipo de pessoa"
                  opcoes={[
                    { id: "PF", nome: "Física" },
                    { id: "PJ", nome: "Jurídica" },
                  ]}
                />
                {registro && (
                  <div>
                    <span className="block text-sm font-medium">Código</span>
                    <span className="font-mono text-sm">{registro.id}</span>
                  </div>
                )}
                <div className="flex flex-col items-start gap-2 xl:flex-row xl:items-end">
                  <div className="w-full min-w-0 grow">
                    <Campo form={form} name="nome" label="Nome" requerido />
                  </div>
                  {podeEditar && !registro && (
                    <Button
                      variant="outline"
                      disabled={Boolean(buscando)}
                      onClick={() =>
                        void consultar("homonimo", form.getValues("nome"))
                      }
                    >
                      Verificar homônimo
                    </Button>
                  )}
                </div>
                <div className="flex items-end gap-2">
                  <div className="grow">
                    <Campo
                      form={form}
                      name="cpfCnpj"
                      label={juridica ? "CNPJ" : "CPF"}
                      aoSair={(valor) =>
                        form.setValue("cpfCnpj", formatarDocumentoPessoa(valor))
                      }
                    />
                  </div>
                  {podeEditar && juridica && (
                    <Button
                      variant="outline"
                      disabled={Boolean(buscando)}
                      onClick={() =>
                        void consultar("cnpj", form.getValues("cpfCnpj") ?? "")
                      }
                    >
                      {buscando === "cnpj" ? "Buscando…" : "Buscar CNPJ"}
                    </Button>
                  )}
                </div>
                <Campo
                  form={form}
                  name="rgIe"
                  label={juridica ? "Inscrição estadual" : "RG/CIN"}
                />
                {!juridica && (
                  <Campo
                    form={form}
                    name="orgaoEmissor"
                    label="Órgão emissor do RG/CIN"
                  />
                )}
                <Campo
                  form={form}
                  name="dtNascimentoAbertura"
                  type="date"
                  label={juridica ? "Data de abertura" : "Data de nascimento"}
                />
                {!profissional && (
                  <Campo
                    form={form}
                    name="dtFalecimento"
                    type="date"
                    label="Data de falecimento"
                  />
                )}
                {!juridica && (
                  <Campo
                    form={form}
                    name="nacionalidadeId"
                    label="Nacionalidade"
                    opcoes={opcoes.nacionalidades}
                  />
                )}
                <Campo
                  form={form}
                  name="sexoId"
                  label="Sexo"
                  opcoes={opcoes.sexos}
                />
                <Campo
                  form={form}
                  name="estadoCivilId"
                  label="Estado civil"
                  opcoes={opcoes.estadosCivis}
                />
                {arquivoCampo("foto", "Foto", registro?.temFoto)}
              </FormSection>
              <FormSection title="Comunicação">
                <Campo
                  form={form}
                  type="tel"
                  name="telefone"
                  label="Telefone principal"
                  aoSair={
                    podeEditar
                      ? (v) => void consultar("telefone", v)
                      : undefined
                  }
                />
                <Campo form={form} type="email" name="email" label="E-mail" />
                {(classificavel || secao === "representantes-legais") && (
                  <label className="flex min-h-11 gap-2 text-sm">
                    <input
                      type="checkbox"
                      {...form.register("aceitaReceberMensagensWhatsapp")}
                    />{" "}
                    Autoriza receber mensagens pelo WhatsApp e e-mail
                  </label>
                )}
              </FormSection>
              {classificavel && (
                <FormSection title="Dados profissionais">
                  <Campo form={form} name="profissao" label="Profissão" />
                  <Campo form={form} name="nit" label="NIT" />
                  <Campo form={form} name="ctps" label="CTPS" />
                  <Campo
                    form={form}
                    name="situacaoProfissionalId"
                    label="Situação profissional"
                    opcoes={opcoes.situacoes}
                  />
                  <Campo form={form} name="orgao" label="Órgão" />
                  <Campo form={form} name="unidade" label="Unidade" />
                  <SelecaoMultipla
                    form={form}
                    name="classificacoesIds"
                    label="Classificações"
                    opcoes={opcoes.classificacoes}
                  />
                </FormSection>
              )}
              {profissional && (
                <FormSection title="Registro profissional">
                  <Campo
                    form={form}
                    name="tipoProfissionalId"
                    label="Tipo de profissional"
                    opcoes={opcoes.tipos}
                    requerido
                  />
                  <Campo
                    form={form}
                    name="registroProfissional"
                    label="Registro profissional"
                    requerido={tipoProfissional?.exigeRegistro}
                  />
                  <Campo
                    form={form}
                    name="orgaoRegistroProfissional"
                    label="Órgão emissor do registro"
                    requerido={tipoProfissional?.exigeRegistro}
                  />
                  <Campo form={form} name="tratamento" label="Tratamento" />
                  <Campo
                    form={form}
                    name="corProfissional"
                    label="Cor na agenda"
                    type="color"
                  />
                  {arquivoCampo(
                    "assinatura",
                    "Assinatura para documentos",
                    registro?.temAssinatura,
                  )}
                </FormSection>
              )}
              <Campo
                form={form}
                name="observacao"
                label="Observação"
                multiline
              />
            </TabsContent>
            <TabsContent value="enderecos">
              <EnderecosPessoa
                form={form}
                registro={registro}
                url={url}
                editavel={podeEditar}
              />
            </TabsContent>
            <TabsContent value="contatos">
              <ContatosPessoa
                form={form}
                registro={registro}
                url={url}
                editavel={podeEditar}
              />
            </TabsContent>
            {secao === "clientes" && (
              <TabsContent value="representantes">
                <RepresentantesPessoa
                  form={form}
                  registro={registro}
                  url={url}
                  novo={
                    podeCriarRepresentante
                      ? () => setNovoRepresentante(true)
                      : undefined
                  }
                  acrescentado={representante}
                  editavel={podeEditar}
                />
              </TabsContent>
            )}
            {secao === "representantes-legais" && (
              <TabsContent value="representantes">
                {registro?.representantes.length ? (
                  <ul className="space-y-2">
                    {registro.representantes.map((v) => (
                      <li
                        key={v.nome + v.descricao}
                        className="rounded-md border border-border p-3 text-sm"
                      >
                        {v.nome} · {v.descricao}
                        {v.principal ? " · Principal" : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Nenhum vínculo de representação.
                  </p>
                )}
              </TabsContent>
            )}
            {profissional && (
              <TabsContent value="especialidades">
                <SelecaoMultipla
                  form={form}
                  name="especialidadesIds"
                  label="Especialidades"
                  opcoes={opcoes.especialidades}
                />
              </TabsContent>
            )}
            {(registro || profissional) && (
              <TabsContent value="informacoes">
                <FormSection title="Informações de cadastro">
                  {profissional && (
                    <Campo
                      form={form}
                      name="usuarioId"
                      label="Usuário do sistema"
                      opcoes={opcoes.usuarios}
                      requerido
                    />
                  )}
                  {registro && (
                    <dl className="space-y-1 text-sm">
                      <div>
                        <dt className="font-medium">Criado em</dt>
                        <dd>
                          {new Date(registro.criadoEm).toLocaleString("pt-BR")}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-medium">Atualizado em</dt>
                        <dd>
                          {registro.atualizadoEm
                            ? new Date(registro.atualizadoEm).toLocaleString(
                                "pt-BR",
                              )
                            : "—"}
                        </dd>
                      </div>
                    </dl>
                  )}
                </FormSection>
              </TabsContent>
            )}
          </fieldset>
          {secao === "clientes" && registro?.escritorioId && <TabsContent value="whatsapp">
            <HistoricoApchat key={registro.id} escritorioId={registro.escritorioId} clienteId={registro.id} />
          </TabsContent>}
          {secao === "clientes" && registro?.escritorioId && <TabsContent value="atendimentos">
            <HistoricoApmail key={registro.id} escritorioId={registro.escritorioId} clienteId={registro.id} />
          </TabsContent>}
          {secao === "clientes" && registro && podeVerTarefas && <TabsContent value="tarefas">
            <Button variant="outline" asChild><Link href={"/tarefas/lista?cliente=" + registro.id}>Ver tarefas do cliente</Link></Button>
          </TabsContent>}
        </Tabs>
        {(podeEditar || ((podeExcluir || podeEnviarAcessoPortal) && registro)) && (
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-border bg-card py-3">
            {secao === "clientes" && registro && podeEnviarAcessoPortal && (
              <EnviarAcessoPortal registro={registro} desabilitado={ocupado} />
            )}
            {podeExcluir && registro && (
              <ConfirmDialog
                title="Inativar cadastro?"
                description="Os vínculos históricos continuarão disponíveis."
                confirmLabel="Inativar"
                destructive
                onConfirm={inativar}
                trigger={
                  <Button variant="destructive" disabled={ocupado}>
                    Inativar
                  </Button>
                }
              />
            )}
            {podeEditar && (
              <Button type="submit" disabled={ocupado}>
                {ocupado ? "Salvando…" : "Salvar cadastro"}
              </Button>
            )}
          </div>
        )}
      </form>
      <Dialog
        open={Boolean(pergunta)}
        onOpenChange={(aberto) => !aberto && setPergunta(undefined)}
      >
        {pergunta && (
          <DialogContent>
            <DialogTitle>{pergunta.titulo}</DialogTitle>
            <DialogDescription>{pergunta.mensagem}</DialogDescription>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setPergunta(undefined);
                  pergunta.alternativa?.acao();
                }}
              >
                {pergunta.alternativa?.rotulo ?? "Cancelar"}
              </Button>
              <Button
                onClick={() => {
                  setPergunta(undefined);
                  pergunta.confirmar();
                }}
              >
                {pergunta.rotulo ?? "Confirmar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      <Sheet open={novoRepresentante} onOpenChange={setNovoRepresentante}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:w-[70vw] sm:max-w-4xl"
        >
          <SheetHeader>
            <SheetTitle>Cadastro de representante legal</SheetTitle>
            <SheetDescription>
              Vincular a pessoa ao cadastro do cliente
            </SheetDescription>
          </SheetHeader>
          {novoRepresentante && (
            <NovoRepresentante
              onSalvo={(codigo, nome) => {
                const atuais = form.getValues("representantes") ?? [];
                const livre = atuais.findIndex((v) => !v.representanteId);
                const linha = livre >= 0 ? livre : atuais.length;
                if (livre >= 0)
                  form.setValue(
                    `representantes.${livre}.representanteId`,
                    codigo,
                  );
                else
                  form.setValue("representantes", [
                    ...atuais,
                    {
                      representanteId: codigo,
                      descricao: "",
                      principal: !atuais.length,
                    },
                  ]);
                setRepresentante({
                  linha,
                  id: codigo,
                  nome: nome.trim().replace(/\s+/g, " ").toUpperCase(),
                });
                setNovoRepresentante(false);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function NovoRepresentante({
  onSalvo,
}: {
  onSalvo: (id: string, nome: string) => void;
}) {
  const [dados, setDados] = useState<OpcoesPessoa>();
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setErro(false);
    requisitar<OpcoesPessoa>(apiPessoas("representantes-legais") + "/opcoes", {
      signal: ctrl.signal,
    })
      .then((resultado) => {
        if (!ctrl.signal.aborted) setDados(resultado);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setErro(true);
      });
    return () => ctrl.abort();
  }, [tentativa]);
  if (!dados)
    return (
      <div className="px-4">
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar o formulário.
          </p>
        )}
        {!erro ? (
          <LoadingState />
        ) : (
          <Button variant="outline" onClick={() => setTentativa((v) => v + 1)}>
            Tentar novamente
          </Button>
        )}
      </div>
    );
  return (
    <FormularioPessoa
      secao="representantes-legais"
      aba="dados"
      opcoes={dados}
      podeEditar
      podeCriar={false}
      podeExcluir={false}
      onMutacao={() => {}}
      onAbrir={() => {}}
      onInativado={() => {}}
      onSalvo={(id, _, __, nome) => onSalvo(id, nome ?? id)}
    />
  );
}
