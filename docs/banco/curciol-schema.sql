CREATE DATABASE curciol WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = libc LOCALE = 'en_US.utf8';

CREATE COLLATION public.pt_ci (provider = icu, deterministic = false, locale = 'und-u-kf-upper-ks-level1');

CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA public;

COMMENT ON EXTENSION dblink IS 'connect to other PostgreSQL databases from within a database';

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;

COMMENT ON EXTENSION unaccent IS 'text search dictionary that removes accents';

CREATE TABLE public.agenda (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    profissional_id integer NOT NULL,
    nome text NOT NULL,
    horario_inicial time without time zone DEFAULT '08:00:00'::time without time zone NOT NULL,
    horario_final time without time zone DEFAULT '18:00:00'::time without time zone NOT NULL,
    visualizacao_inicial character varying(30) DEFAULT 'agendaWeek'::character varying NOT NULL,
    horario_inicio_intervalo time without time zone,
    horario_fim_intervalo time without time zone,
    duracao integer DEFAULT 30 NOT NULL,
    dias text NOT NULL,
    procedimento_id integer,
    cor character varying(10),
    aceita_agendamento_online character(1) DEFAULT 'F'::bpchar,
    publica character(1) DEFAULT 'F'::bpchar,
    fl_permite_choque_horario character(1) DEFAULT 'T'::bpchar,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.agenda_excecao (
    id integer NOT NULL,
    agenda_id integer NOT NULL,
    dt_inicio timestamp without time zone NOT NULL,
    dt_final timestamp without time zone NOT NULL,
    observacao text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    CONSTRAINT ck_agenda_excecao_periodo CHECK ((dt_final > dt_inicio))
);

CREATE SEQUENCE public.agenda_excecao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agenda_excecao_id_seq OWNED BY public.agenda_excecao.id;

CREATE SEQUENCE public.agenda_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agenda_id_seq OWNED BY public.agenda.id;

CREATE TABLE public.agenda_profissional (
    id integer NOT NULL,
    profissional_id integer NOT NULL,
    agenda_id integer NOT NULL,
    fl_manipula_atendimento character(1) DEFAULT 'N'::bpchar NOT NULL
);

CREATE SEQUENCE public.agenda_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agenda_profissional_id_seq OWNED BY public.agenda_profissional.id;

CREATE TABLE public.agendamento (
    id integer NOT NULL,
    cliente_id integer NOT NULL,
    estado_agenda_id integer NOT NULL,
    agenda_id integer NOT NULL,
    especialidade_id integer,
    dt_inicial timestamp without time zone NOT NULL,
    dt_final timestamp without time zone NOT NULL,
    agendamento_original_id integer,
    observacao text,
    ativo character(1) DEFAULT 'T'::bpchar,
    ano_inicial text,
    mes_inicial text,
    ano_mes_inicial text,
    ano_final text,
    mes_final text,
    ano_mes_final text,
    online character(1) DEFAULT 'F'::bpchar,
    parceria_levantamento_id integer
);

COMMENT ON COLUMN public.agendamento.parceria_levantamento_id IS 'Parceria de repasse (so percentual fixo) usada no Gerar financeiro do agendamento';

CREATE TABLE public.agendamento_financeiro (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    conta_receber_id integer NOT NULL,
    lancamento_id integer NOT NULL,
    parceria_levantamento_id integer,
    valor numeric(15,2) NOT NULL,
    conta_caixa_id integer,
    quitado_ao_gerar character(1) DEFAULT 'N'::bpchar NOT NULL,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    criacao_user_id integer
);

COMMENT ON TABLE public.agendamento_financeiro IS 'Financeiro gerado pelo agendamento (Gerar financeiro); sai com o Desfazer financeiro';

CREATE SEQUENCE public.agendamento_financeiro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agendamento_financeiro_id_seq OWNED BY public.agendamento_financeiro.id;

CREATE SEQUENCE public.agendamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agendamento_id_seq OWNED BY public.agendamento.id;

CREATE TABLE public.agendamento_procedimento (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    procedimento_id integer NOT NULL,
    parceiro_id integer NOT NULL,
    quantidade double precision NOT NULL,
    valor double precision,
    valor_total double precision
);

CREATE SEQUENCE public.agendamento_procedimento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.agendamento_procedimento_id_seq OWNED BY public.agendamento_procedimento.id;

CREATE TABLE public.andamento (
    id integer NOT NULL,
    processo_id integer NOT NULL,
    tipo_andamento_id integer NOT NULL,
    data_andamento timestamp without time zone,
    titulo text NOT NULL,
    texto text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    publicacao_etapa_id integer,
    etapa_verificada character(1)
);

CREATE SEQUENCE public.andamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.andamento_id_seq OWNED BY public.andamento.id;

CREATE TABLE public.anexo (
    id integer NOT NULL,
    atendimento_id integer NOT NULL,
    arquivo text NOT NULL,
    observacao text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.anexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.anexo_id_seq OWNED BY public.anexo.id;

CREATE TABLE public.apchat_contato_ignorado (
    contato_id integer NOT NULL,
    numero character varying(20),
    nome character varying(255),
    usuario_id integer,
    criado_em timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.apchat_contato_log (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    origem character varying(30) NOT NULL,
    operacao character varying(20) NOT NULL,
    situacao character varying(20) NOT NULL,
    numero character varying(20),
    numero_anterior character varying(20),
    apchat_contato_id integer,
    http_status integer,
    mensagem text,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    usuario_id integer
);

CREATE SEQUENCE public.apchat_contato_log_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apchat_contato_log_id_seq OWNED BY public.apchat_contato_log.id;

CREATE TABLE public.apchat_fila (
    id integer NOT NULL,
    motivo character varying(20) NOT NULL,
    numero character varying(20) NOT NULL,
    pessoa_id integer,
    contato_antigo_id integer,
    numero_antigo character varying(20),
    tentativas integer DEFAULT 0 NOT NULL,
    proxima_tentativa timestamp without time zone DEFAULT now() NOT NULL,
    ultimo_erro text,
    criado_em timestamp without time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.pessoa (
    tipo_pessoa_id integer NOT NULL,
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    email character varying(255),
    telefone character varying(20),
    aceita_receber_mensagen_whatsapp character(1) DEFAULT 'F'::bpchar NOT NULL,
    system_users_id integer,
    dt_nascimento_abertura date,
    dt_falecimento date,
    cpf_cnpj character varying(14),
    rg_ie character varying(15),
    orgao_emissor character varying(20),
    sexo_id integer,
    nacionalidade_id integer,
    estado_civil_id integer,
    profissao text,
    nit character varying(255),
    ctps character varying(255),
    situacao_profissional_id integer,
    orgao character varying(255),
    unidade character varying(255),
    observacao text,
    assinatura text,
    tratamento text,
    tipo_profissional_id integer,
    orgao_registro_profissional character varying(30),
    registro_profissional character varying(255),
    usuario character varying(255),
    senha character varying(255),
    foto text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    chave_aasp character varying(255),
    nome_busca character varying(255),
    idapchat integer
);

COMMENT ON COLUMN public.pessoa.idapchat IS 'Id do contato no APChat (Contacts.id, tenant 21); usado pela trigger de sincronizacao APChat -> Curciol';

CREATE TABLE public.pessoa_contato (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    descricao character varying(255),
    telefone character varying(20),
    email character varying(255),
    principal character(1) DEFAULT 'N'::bpchar NOT NULL,
    nome character varying(255),
    representante_id integer,
    created_at timestamp without time zone DEFAULT now(),
    updated_at timestamp without time zone DEFAULT now(),
    idapchat integer,
    CONSTRAINT ck_pessoa_contato_principal CHECK ((principal = ANY (ARRAY['S'::bpchar, 'N'::bpchar])))
);

COMMENT ON COLUMN public.pessoa_contato.principal IS 'S = contato principal (telefone e e-mail = os dos Dados cadastrais); no maximo um por pessoa; o mesmo telefone so e principal de uma pessoa';

COMMENT ON COLUMN public.pessoa_contato.nome IS 'De quem e o contato (a propria pessoa, o representante legal ou quem estiver na descricao)';

COMMENT ON COLUMN public.pessoa_contato.representante_id IS 'Contato que veio do representante legal; sai quando ele e desvinculado';

COMMENT ON COLUMN public.pessoa_contato.idapchat IS 'Id do contato no APChat (Contacts.id, tenant 21), gravado quando o contato e exportado; vazio = nao exportado';

CREATE VIEW public.apchat_contato_view AS
 WITH contatos AS (
         SELECT c.pessoa_id,
            c.idapchat,
            c.principal,
            ('55'::text || x.d) AS numero
           FROM ((public.pessoa_contato c
             CROSS JOIN LATERAL ( SELECT ltrim(regexp_replace((COALESCE(c.telefone, ''::character varying))::text, '\D'::text, ''::text, 'g'::text), '0'::text) AS d0) z)
             CROSS JOIN LATERAL ( SELECT
                        CASE
                            WHEN ((length(z.d0) = ANY (ARRAY[12, 13])) AND ("left"(z.d0, 2) = '55'::text)) THEN substr(z.d0, 3)
                            ELSE z.d0
                        END AS d) x)
          WHERE ((length(x.d) = ANY (ARRAY[10, 11])) AND (x.d ~ '^[1-9]{2}'::text) AND ((length(x.d) = 10) OR (substr(x.d, 3, 1) = '9'::text)))
        ), resumo AS (
         SELECT contatos.pessoa_id,
            count(DISTINCT contatos.numero) AS numeros,
            count(DISTINCT contatos.numero) FILTER (WHERE (contatos.idapchat IS NOT NULL)) AS com_id,
            (array_agg(contatos.numero ORDER BY (contatos.principal = 'S'::bpchar) DESC, contatos.numero))[1] AS numero,
            (array_agg(contatos.idapchat ORDER BY (contatos.principal = 'S'::bpchar) DESC, contatos.numero))[1] AS idapchat,
            array_agg(DISTINCT contatos.numero) AS lista
           FROM contatos
          GROUP BY contatos.pessoa_id
        )
 SELECT p.id,
    p.nome,
    p.tipo_pessoa_id,
    p.cpf_cnpj,
    p.email,
    p.telefone,
    ult.data_criacao AS ultima_sincronizacao,
    ult.operacao AS ultima_operacao,
        CASE
            WHEN (r.numeros IS NULL) THEN 'IGNORADO'::text
            WHEN (r.com_id = r.numeros) THEN 'SUCESSO'::text
            WHEN (fila.erro IS NOT NULL) THEN 'ERRO'::text
            ELSE NULL::text
        END AS situacao,
        CASE
            WHEN ((r.numeros IS NULL) AND (NOT tt.tem_telefone)) THEN 'Telefone vazio.'::text
            WHEN (r.numeros IS NULL) THEN 'Telefone inválido.'::text
            WHEN (r.com_id = r.numeros) THEN COALESCE(ult.mensagem, 'Contatos ligados ao APChat.'::text)
            WHEN (fila.erro IS NOT NULL) THEN ('Na fila (refeito sozinho): '::text || fila.erro)
            WHEN (r.com_id > 0) THEN (((r.com_id || ' de '::text) || r.numeros) || ' números ligados ao APChat; falta enviar o resto.'::text)
            ELSE 'Ainda não enviado ao APChat.'::text
        END AS mensagem,
    r.numero AS numero_apchat,
    r.idapchat AS apchat_contato_id,
    (r.numeros IS NOT NULL) AS telefone_valido
   FROM ((((public.pessoa p
     LEFT JOIN resumo r ON ((r.pessoa_id = p.id)))
     CROSS JOIN LATERAL ( SELECT ((regexp_replace((COALESCE(p.telefone, ''::character varying))::text, '\D'::text, ''::text, 'g'::text) <> ''::text) OR (EXISTS ( SELECT 1
                   FROM public.pessoa_contato pc
                  WHERE ((pc.pessoa_id = p.id) AND (regexp_replace((COALESCE(pc.telefone, ''::character varying))::text, '\D'::text, ''::text, 'g'::text) <> ''::text))))) AS tem_telefone) tt)
     LEFT JOIN LATERAL ( SELECT COALESCE(f.ultimo_erro, ''::text) AS erro
           FROM public.apchat_fila f
          WHERE ((r.lista IS NOT NULL) AND ((f.pessoa_id = p.id) OR ((f.numero)::text = ANY (r.lista))))
          ORDER BY f.atualizado_em DESC
         LIMIT 1) fila ON (true))
     LEFT JOIN LATERAL ( SELECT l.id,
            l.pessoa_id,
            l.origem,
            l.operacao,
            l.situacao,
            l.numero,
            l.numero_anterior,
            l.apchat_contato_id,
            l.http_status,
            l.mensagem,
            l.data_criacao,
            l.usuario_id
           FROM public.apchat_contato_log l
          WHERE (l.pessoa_id = p.id)
          ORDER BY l.id DESC
         LIMIT 1) ult ON (true));

CREATE SEQUENCE public.apchat_fila_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apchat_fila_id_seq OWNED BY public.apchat_fila.id;

CREATE TABLE public.apchat_usuario (
    id integer NOT NULL,
    system_user_id integer NOT NULL,
    apchat_usuario_id integer,
    avisos character(1) DEFAULT 'S'::bpchar NOT NULL,
    mostrar_abertos character(1) DEFAULT 'N'::bpchar NOT NULL,
    atualizado_em timestamp without time zone DEFAULT now() NOT NULL,
    apchat_servidor character varying(255),
    CONSTRAINT apchat_usuario_avisos_check CHECK ((avisos = ANY (ARRAY['S'::bpchar, 'N'::bpchar]))),
    CONSTRAINT apchat_usuario_mostrar_abertos_check CHECK ((mostrar_abertos = ANY (ARRAY['S'::bpchar, 'N'::bpchar])))
);

COMMENT ON TABLE public.apchat_usuario IS 'Usuario da Curciol <-> atendente do APChat (tenant 21), avisos do balao e lista de tickets abertos (10/11/2026)';

COMMENT ON COLUMN public.apchat_usuario.apchat_servidor IS 'Servidor do APChat (host da URL da API) do atendente ligado ou do desligamento manual; NULL = antigo (vale para o atual)';

CREATE SEQUENCE public.apchat_usuario_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apchat_usuario_id_seq OWNED BY public.apchat_usuario.id;

CREATE TABLE public.apchat_webhook_evento (
    id bigint NOT NULL,
    recebido_em timestamp without time zone DEFAULT now() NOT NULL,
    ip text,
    metodo text,
    ticket_id bigint,
    de_mim boolean
);

COMMENT ON TABLE public.apchat_webhook_evento IS 'Eventos do webhook do APChat: so tipo, ticket, se a mensagem e nossa e hora (10/11/2026; 3 dias)';

CREATE SEQUENCE public.apchat_webhook_evento_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apchat_webhook_evento_id_seq OWNED BY public.apchat_webhook_evento.id;

CREATE TABLE public.api_error (
    id integer NOT NULL,
    classe character varying(255),
    metodo character varying(255),
    url character varying(500),
    dados character varying(3000),
    error_message character varying(3000)
);

CREATE SEQUENCE public.api_error_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.api_error_id_seq OWNED BY public.api_error.id;

CREATE TABLE public.apmail_conversa (
    id integer NOT NULL,
    thread_id uuid NOT NULL,
    assunto text,
    caixa_id uuid,
    caixa_nome text,
    caixa_email text,
    inicio_em timestamp without time zone,
    fim_em timestamp without time zone,
    responsavel_nome text,
    responsavel_email text,
    situacao character varying(30),
    qtd_mensagens integer DEFAULT 0 NOT NULL,
    atualizado_em timestamp without time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.apmail_conversa IS 'Conversa do APMail (threadId) importada para o historico do cliente (12/11/2026). Datas em America/Sao_Paulo';

CREATE TABLE public.apmail_conversa_email (
    conversa_id integer NOT NULL,
    email text NOT NULL
);

COMMENT ON TABLE public.apmail_conversa_email IS 'Enderecos (remetente, destinatarios, Cc; sem os das caixas) de cada conversa: liga a conversa ao cliente pelos e-mails dele';

CREATE SEQUENCE public.apmail_conversa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apmail_conversa_id_seq OWNED BY public.apmail_conversa.id;

CREATE TABLE public.apmail_mensagem (
    id integer NOT NULL,
    apmail_id uuid NOT NULL,
    conversa_id integer NOT NULL,
    direcao character varying(10) NOT NULL,
    assunto text,
    de_nome text,
    de_email text,
    para jsonb DEFAULT '[]'::jsonb NOT NULL,
    cc jsonb DEFAULT '[]'::jsonb NOT NULL,
    mensagem_em timestamp without time zone,
    enviado_por_nome text,
    enviado_por_email text,
    corpo_html text,
    corpo_texto text,
    qtd_anexos integer DEFAULT 0 NOT NULL,
    importado_em timestamp without time zone DEFAULT now() NOT NULL,
    qtd_imagens_corpo integer DEFAULT 0 NOT NULL,
    tem_convite boolean DEFAULT false NOT NULL
);

COMMENT ON TABLE public.apmail_mensagem IS 'E-mail (recebido ou enviado) de uma conversa do APMail (12/11/2026). corpo_html = sanitizedHtml do APMail; a tela limpa de novo';

CREATE SEQUENCE public.apmail_mensagem_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apmail_mensagem_id_seq OWNED BY public.apmail_mensagem.id;

CREATE TABLE public.apmail_sincronizacao (
    id integer NOT NULL,
    chave character varying(64) NOT NULL,
    cursor text,
    atualizado_em timestamp without time zone DEFAULT now() NOT NULL,
    ultima_rodada_em timestamp without time zone,
    ultimo_erro text,
    concluida_em timestamp without time zone
);

COMMENT ON TABLE public.apmail_sincronizacao IS 'Cursor da sincronizacao por token + usuario de integracao + direcao (12/11/2026)';

CREATE SEQUENCE public.apmail_sincronizacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apmail_sincronizacao_id_seq OWNED BY public.apmail_sincronizacao.id;

CREATE TABLE public.apmail_usuario (
    id integer NOT NULL,
    system_user_id integer NOT NULL,
    email text,
    avisos character(1) DEFAULT 'S'::bpchar NOT NULL,
    atualizado_em timestamp without time zone DEFAULT now() NOT NULL,
    situacao character(1),
    conferido_em timestamp without time zone,
    caixas jsonb,
    caixas_em timestamp without time zone,
    CONSTRAINT apmail_usuario_avisos_check CHECK ((avisos = ANY (ARRAY['S'::bpchar, 'N'::bpchar])))
);

COMMENT ON TABLE public.apmail_usuario IS 'Usuario da Curciol no APMail: e-mail (vazio = o do cadastro) e avisos do envelope (10/11/2026)';

CREATE SEQUENCE public.apmail_usuario_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.apmail_usuario_id_seq OWNED BY public.apmail_usuario.id;

CREATE TABLE public.area (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.area_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.area_id_seq OWNED BY public.area.id;

CREATE TABLE public.assunto (
    id integer NOT NULL,
    area_id integer NOT NULL,
    nome character varying(255) NOT NULL,
    descricao text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.assunto_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.assunto_id_seq OWNED BY public.assunto.id;

CREATE TABLE public.atendimento (
    id integer NOT NULL,
    agendamento_id integer,
    cliente_id integer NOT NULL,
    profissional_id integer NOT NULL,
    tipo_atendimento_id integer NOT NULL,
    informacoes character varying(500),
    dt_inicio timestamp without time zone,
    dt_final timestamp without time zone,
    valor_total double precision,
    ano_inicial text,
    mes_inicial text,
    ano_mes_inicial text,
    mes_final text,
    ano_final text,
    ano_mes_final text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.atendimento_contrato (
    id integer NOT NULL,
    atendimento_id integer NOT NULL,
    contrato_id integer NOT NULL
);

CREATE SEQUENCE public.atendimento_contrato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.atendimento_contrato_id_seq OWNED BY public.atendimento_contrato.id;

CREATE TABLE public.atendimento_historico (
    id integer NOT NULL,
    atendimento_id integer NOT NULL,
    historico text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.atendimento_historico_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.atendimento_historico_id_seq OWNED BY public.atendimento_historico.id;

CREATE SEQUENCE public.atendimento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.atendimento_id_seq OWNED BY public.atendimento.id;

CREATE TABLE public.atendimento_material (
    id integer NOT NULL,
    material_id integer NOT NULL,
    atendimento_id integer NOT NULL,
    quantidade double precision NOT NULL
);

CREATE SEQUENCE public.atendimento_material_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.atendimento_material_id_seq OWNED BY public.atendimento_material.id;

CREATE TABLE public.atendimento_procedimento (
    id integer NOT NULL,
    parceiro_id integer NOT NULL,
    atendimento_id integer NOT NULL,
    procedimento_id integer NOT NULL,
    quantidade double precision NOT NULL,
    valor double precision,
    valor_total double precision
);

CREATE SEQUENCE public.atendimento_procedimento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.atendimento_procedimento_id_seq OWNED BY public.atendimento_procedimento.id;

CREATE TABLE public.banco (
    id integer NOT NULL,
    codigo character varying(10) NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.banco_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.banco_id_seq OWNED BY public.banco.id;

CREATE TABLE public.beneficiario_credito (
    id integer NOT NULL,
    nome character varying(120) NOT NULL,
    regra character varying(30) NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    CONSTRAINT beneficiario_credito_regra_check CHECK (((regra)::text = ANY ((ARRAY['CLIENTE_E_HONORARIOS'::character varying, 'SOMENTE_HONORARIOS'::character varying, 'SOMENTE_CLIENTE'::character varying])::text[])))
);

CREATE SEQUENCE public.beneficiario_credito_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.beneficiario_credito_id_seq OWNED BY public.beneficiario_credito.id;

CREATE TABLE public.bkp_20261015_processo_autovinculo (
    id integer,
    processo_principal_id integer,
    processo_incidente_id integer
);

CREATE TABLE public.bkp_20261015_publicacao_principal (
    id integer,
    numero_processo_principal text
);

CREATE TABLE public.bloqueio (
    id integer NOT NULL,
    agenda_id integer NOT NULL,
    dt_inicio timestamp without time zone NOT NULL,
    dt_final timestamp without time zone NOT NULL,
    observacao text,
    horario_bloqueio_original integer,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.bloqueio_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.bloqueio_id_seq OWNED BY public.bloqueio.id;

CREATE TABLE public.categoria_conta (
    id integer NOT NULL,
    tipo_conta_id integer NOT NULL,
    nome text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.categoria_conta_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.categoria_conta_id_seq OWNED BY public.categoria_conta.id;

CREATE TABLE public.cep_cache (
    id integer NOT NULL,
    cep character varying(12) NOT NULL,
    codigo_ibge text,
    rua text,
    cidade text,
    bairro text,
    uf text,
    cidade_id integer
);

CREATE SEQUENCE public.cep_cache_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.cep_cache_id_seq OWNED BY public.cep_cache.id;

CREATE TABLE public.cidade (
    id integer NOT NULL,
    estado_id integer NOT NULL,
    nome text NOT NULL,
    codigo_ibge text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.cidade_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.cidade_id_seq OWNED BY public.cidade.id;

CREATE TABLE public.classificacoes (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.classificacoes_cliente (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    classificacoes_id integer NOT NULL
);

CREATE SEQUENCE public.classificacoes_cliente_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.classificacoes_cliente_id_seq OWNED BY public.classificacoes_cliente.id;

CREATE TABLE public.classificacoes_contraparte (
    id integer NOT NULL,
    contraparte_id integer,
    pessoa_id integer NOT NULL,
    classificacoes_contraparte_dados_id integer NOT NULL
);

CREATE TABLE public.classificacoes_contraparte_dados (
    id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    nome character varying(255)
);

CREATE SEQUENCE public.classificacoes_contraparte_dados_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.classificacoes_contraparte_dados_id_seq OWNED BY public.classificacoes_contraparte_dados.id;

CREATE SEQUENCE public.classificacoes_contraparte_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.classificacoes_contraparte_id_seq OWNED BY public.classificacoes_contraparte.id;

CREATE SEQUENCE public.classificacoes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.classificacoes_id_seq OWNED BY public.classificacoes.id;

CREATE TABLE public.contrato (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    numero character varying(30) NOT NULL,
    objeto text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    valor double precision,
    quantidade_parcelas integer,
    tipo_processo_id integer,
    area_id integer,
    assunto_id integer,
    envolvimento_id integer,
    contrato_status_id integer
);

CREATE TABLE public.contrato_pessoa (
    id integer NOT NULL,
    contrato_id integer NOT NULL,
    cliente_id integer NOT NULL,
    percentual double precision
);

CREATE TABLE public.contrato_processo (
    id integer NOT NULL,
    contrato_id integer NOT NULL,
    processo_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.processo (
    id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    tipo_processo_id integer NOT NULL,
    numero_cnj_numero text,
    numero_outro text,
    tribunal_id integer,
    foro_id integer,
    comarca_id integer,
    vara_id integer,
    orgao_id integer,
    data_distribuicao_protocolo date,
    valor_causa double precision,
    area_id integer,
    assunto_id integer,
    gratuidade_processual character(1) DEFAULT 'F'::bpchar,
    status_processual_id integer,
    responsavel_id integer,
    observacao text,
    envolvimento_id integer,
    exibir_cliente character(1),
    pre_processo character(1) DEFAULT 'N'::bpchar,
    descricao_pre_processo text,
    data_conversao timestamp without time zone,
    conversao_user_id integer
);

CREATE TABLE public.publicacao (
    id integer NOT NULL,
    numero_arquivo text,
    numero_publicacao text,
    titulo text,
    texto text,
    cabecalho text,
    rodape text,
    processo_id integer,
    numero_unico_processo text,
    numero_processo_principal text,
    jornal_id integer,
    data_tratamento timestamp without time zone,
    data_disponibilizacao date,
    termo_ref_data text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    prazo date,
    data_entrega date,
    confirma_prazo character(1) DEFAULT 'N'::bpchar,
    publicacao_etapa_id integer,
    etapa_verificada character(1)
);

CREATE TABLE public.tarefa (
    id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    titulo character varying(1000) NOT NULL,
    data_disponibilizacao timestamp without time zone,
    observacao text,
    tarefa_status_id integer NOT NULL,
    publicacao_id integer,
    usuario_destinatario_id integer NOT NULL,
    prazo_validacao date,
    prazo_entrega date NOT NULL,
    data_entrega timestamp without time zone,
    arquivado character(1) DEFAULT 'N'::bpchar,
    prazo_processual character(1) DEFAULT 'N'::bpchar,
    processo_id integer
);

CREATE TABLE public.tarefa_cliente (
    id integer NOT NULL,
    tarefa_id integer NOT NULL,
    cliente_id integer NOT NULL
);

CREATE VIEW public.cliente_tarefas AS
 SELECT 'Processo'::text AS origem,
    pessoa.id AS pessoa_id,
    tarefa.id AS tarefa_id,
    tarefa.tarefa_status_id,
    tarefa.usuario_destinatario_id,
    tarefa.titulo,
    tarefa.prazo_entrega,
    tarefa.data_entrega,
    processo.id AS complemento_id
   FROM public.tarefa,
    public.processo,
    public.contrato_processo,
    public.contrato,
    public.contrato_pessoa,
    public.pessoa
  WHERE ((tarefa.processo_id = processo.id) AND (processo.id = contrato_processo.processo_id) AND (contrato_processo.contrato_id = contrato.id) AND (contrato.id = contrato_pessoa.contrato_id) AND (contrato_pessoa.cliente_id = pessoa.id))
UNION ALL
 SELECT 'Publicação'::text AS origem,
    pessoa.id AS pessoa_id,
    tarefa.id AS tarefa_id,
    tarefa.tarefa_status_id,
    tarefa.usuario_destinatario_id,
    tarefa.titulo,
    tarefa.prazo_entrega,
    tarefa.data_entrega,
    publicacao.id AS complemento_id
   FROM public.tarefa,
    public.publicacao,
    public.processo,
    public.contrato_processo,
    public.contrato,
    public.contrato_pessoa,
    public.pessoa
  WHERE ((tarefa.publicacao_id = publicacao.id) AND (publicacao.processo_id = processo.id) AND (processo.id = contrato_processo.processo_id) AND (contrato_processo.contrato_id = contrato.id) AND (contrato.id = contrato_pessoa.contrato_id) AND (contrato_pessoa.cliente_id = pessoa.id))
UNION ALL
 SELECT 'Cliente'::text AS origem,
    pessoa.id AS pessoa_id,
    tarefa.id AS tarefa_id,
    tarefa.tarefa_status_id,
    tarefa.usuario_destinatario_id,
    tarefa.titulo,
    tarefa.prazo_entrega,
    tarefa.data_entrega,
    NULL::integer AS complemento_id
   FROM public.tarefa,
    public.tarefa_cliente,
    public.pessoa
  WHERE ((tarefa.id = tarefa_cliente.tarefa_id) AND (tarefa_cliente.cliente_id = pessoa.id));

CREATE TABLE public.clones (
    id integer NOT NULL,
    qtd integer
);

CREATE SEQUENCE public.clones_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.clones_id_seq OWNED BY public.clones.id;

CREATE TABLE public.comarca (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.comarca_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.comarca_id_seq OWNED BY public.comarca.id;

CREATE TABLE public.compromisso (
    id integer NOT NULL,
    agenda_id integer NOT NULL,
    tipo_compromisso_id integer NOT NULL,
    dt_inicio timestamp without time zone NOT NULL,
    dt_final timestamp without time zone NOT NULL,
    observacao text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.compromisso_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.compromisso_id_seq OWNED BY public.compromisso.id;

CREATE TABLE public.config_busca_a_partir (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    add_dias integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.config_busca_a_partir_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.config_busca_a_partir_id_seq OWNED BY public.config_busca_a_partir.id;

CREATE TABLE public.config_busca_prazo (
    id integer NOT NULL,
    titulo character varying(255) NOT NULL,
    prazo integer NOT NULL,
    tipo_prazo_id integer NOT NULL,
    config_busca_a_partir_id integer NOT NULL,
    pont integer DEFAULT 0,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.config_busca_prazo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.config_busca_prazo_id_seq OWNED BY public.config_busca_prazo.id;

CREATE TABLE public.config_busca_prazo_texto (
    id integer NOT NULL,
    config_busca_prazo_id integer NOT NULL,
    texto text
);

CREATE SEQUENCE public.config_busca_prazo_texto_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.config_busca_prazo_texto_id_seq OWNED BY public.config_busca_prazo_texto.id;

CREATE TABLE public.conta (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    categoria_conta_id integer NOT NULL,
    tipo_conta_id integer NOT NULL,
    escritorio_id integer NOT NULL,
    tipo_documento_financeiro_id integer NOT NULL,
    atendimento_id integer,
    contrato_id integer,
    profissional_id integer,
    numero_documento character varying(255),
    data_emissao date NOT NULL,
    total_parcelas integer DEFAULT 1 NOT NULL,
    quitada character(1) DEFAULT 'N'::bpchar NOT NULL,
    descricao text NOT NULL,
    conta_origem_id integer,
    total_conta double precision NOT NULL,
    mes text,
    ano text,
    ano_mes text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    processo_id integer,
    proximo_vencimento_lancamento date,
    tipo_lancamento character varying(1),
    requisicao_pagamento_id integer,
    conta_caixa_id integer,
    agendamento_id integer
);

COMMENT ON COLUMN public.conta.agendamento_id IS 'Conta gerada pelo financeiro do agendamento (a receber e os repasses dela)';

CREATE TABLE public.conta_caixa (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    tipo_conta_caixa_id integer NOT NULL,
    dt_inicial timestamp without time zone NOT NULL,
    saldo_inicial double precision NOT NULL,
    saldo_instantaneo double precision,
    saldo_nao_compensado double precision,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    cor_nao_compensado character varying(7) DEFAULT '#FF0000'::character varying,
    cor_compensado character varying(7) DEFAULT '#00FF00'::character varying,
    banco_id integer,
    codigo_agencia character varying(10),
    codigo_conta character varying(30),
    descricao_agencia character varying(255),
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.conta_caixa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.conta_caixa_id_seq OWNED BY public.conta_caixa.id;

CREATE SEQUENCE public.conta_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.conta_id_seq OWNED BY public.conta.id;

CREATE TABLE public.conta_profissional (
    id integer NOT NULL,
    conta_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    percentual double precision,
    valor double precision,
    ordem integer
);

CREATE SEQUENCE public.conta_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.conta_profissional_id_seq OWNED BY public.conta_profissional.id;

CREATE TABLE public.contraparte (
    id integer NOT NULL,
    processo_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.contraparte_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contraparte_id_seq OWNED BY public.contraparte.id;

CREATE TABLE public.contrato_config (
    id integer NOT NULL,
    clausula_pagamento integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.contrato_config_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_config_id_seq OWNED BY public.contrato_config.id;

CREATE TABLE public.contrato_documento (
    id integer NOT NULL,
    contrato_id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    dt_preenchimento timestamp without time zone NOT NULL,
    autenticador text,
    dt_validade timestamp without time zone,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    filename text
);

CREATE SEQUENCE public.contrato_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_documento_id_seq OWNED BY public.contrato_documento.id;

CREATE SEQUENCE public.contrato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_id_seq OWNED BY public.contrato.id;

CREATE TABLE public.contrato_pagamento_evento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.contrato_pagamento_evento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_pagamento_evento_id_seq OWNED BY public.contrato_pagamento_evento.id;

CREATE TABLE public.contrato_pagamento_indexador (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.contrato_pagamento_indexador_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_pagamento_indexador_id_seq OWNED BY public.contrato_pagamento_indexador.id;

CREATE TABLE public.contrato_pagamento_opcao (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    recebe_valor character(1) DEFAULT 'N'::bpchar NOT NULL,
    recebe_data character(1) DEFAULT 'N'::bpchar NOT NULL,
    recebe_evento character(1) DEFAULT 'N'::bpchar NOT NULL,
    recebe_indexador character(1) DEFAULT 'N'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    descricao1 text NOT NULL,
    descricaon text NOT NULL
);

CREATE SEQUENCE public.contrato_pagamento_opcao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_pagamento_opcao_id_seq OWNED BY public.contrato_pagamento_opcao.id;

CREATE TABLE public.contrato_pagamento_parcela (
    contrato_id integer NOT NULL,
    id integer NOT NULL,
    contrato_opcao_pagamento_id integer NOT NULL,
    valor double precision,
    data_pagamento date,
    contrato_evento_id integer,
    complemento_indexador character varying(255),
    contrato_indexador_id integer,
    descritivo text,
    numero_parcelas integer,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    unidade_indexador_id integer,
    saldo double precision,
    status_contrato_pagamento_id integer
);

CREATE SEQUENCE public.contrato_pagamento_parcela_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_pagamento_parcela_id_seq OWNED BY public.contrato_pagamento_parcela.id;

CREATE SEQUENCE public.contrato_pessoa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_pessoa_id_seq OWNED BY public.contrato_pessoa.id;

CREATE SEQUENCE public.contrato_processo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_processo_id_seq OWNED BY public.contrato_processo.id;

CREATE TABLE public.contrato_repasse (
    id integer NOT NULL,
    contrato_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    percentual double precision
);

CREATE SEQUENCE public.contrato_repasse_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_repasse_id_seq OWNED BY public.contrato_repasse.id;

CREATE TABLE public.contrato_representante (
    id integer NOT NULL,
    contrato_id integer NOT NULL,
    representante_id integer NOT NULL
);

CREATE SEQUENCE public.contrato_representante_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_representante_id_seq OWNED BY public.contrato_representante.id;

CREATE TABLE public.contrato_status (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    cor character varying(10)
);

CREATE SEQUENCE public.contrato_status_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contrato_status_id_seq OWNED BY public.contrato_status.id;

CREATE TABLE public.convidado (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    agenda_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.convidado_compromisso (
    id integer NOT NULL,
    compromisso_id integer NOT NULL,
    agenda_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.convidado_compromisso_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.convidado_compromisso_id_seq OWNED BY public.convidado_compromisso.id;

CREATE SEQUENCE public.convidado_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.convidado_id_seq OWNED BY public.convidado.id;

CREATE TABLE public.documento (
    id integer NOT NULL,
    atendimento_id integer NOT NULL,
    modelo_documento_id integer,
    procedimento_id integer,
    dt_preenchimento timestamp without time zone NOT NULL,
    autenticador text,
    dt_validade date,
    medico_assistente text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    filename text,
    observacao text
);

CREATE TABLE public.documento_base_contrato (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    area_id integer
);

CREATE SEQUENCE public.documento_base_contrato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.documento_base_contrato_id_seq OWNED BY public.documento_base_contrato.id;

CREATE SEQUENCE public.documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.documento_id_seq OWNED BY public.documento.id;

CREATE TABLE public.email_anexo (
    id integer NOT NULL,
    nome_original character varying(255) NOT NULL,
    caminho character varying(500) NOT NULL,
    tamanho integer NOT NULL,
    criado_em timestamp without time zone DEFAULT now() NOT NULL,
    system_user_id integer
);

CREATE SEQUENCE public.email_anexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.email_anexo_id_seq OWNED BY public.email_anexo.id;

CREATE TABLE public.email_assinatura (
    id integer NOT NULL,
    nome_original character varying(255) NOT NULL,
    tipo character varying(10) NOT NULL,
    html text NOT NULL,
    criado_em timestamp without time zone DEFAULT now() NOT NULL,
    system_user_id integer,
    CONSTRAINT email_assinatura_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['IMAGEM'::character varying, 'HTML'::character varying])::text[])))
);

CREATE SEQUENCE public.email_assinatura_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.email_assinatura_id_seq OWNED BY public.email_assinatura.id;

CREATE TABLE public.email_config (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    port text,
    username text,
    password text,
    host text,
    from_email text,
    from_name text,
    smtp_auth character(1) DEFAULT 'T::bpchar'::bpchar,
    assinatura_id integer
);

CREATE SEQUENCE public.email_config_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.email_config_id_seq OWNED BY public.email_config.id;

CREATE TABLE public.envolvimento (
    id integer NOT NULL,
    tipo_processo_id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.envolvimento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.envolvimento_id_seq OWNED BY public.envolvimento.id;

CREATE TABLE public.escritorio (
    id integer NOT NULL,
    system_unit_id integer NOT NULL,
    cidade_id integer NOT NULL,
    nome text NOT NULL,
    cnpj text NOT NULL,
    telefone text NOT NULL,
    email text NOT NULL,
    endereco text NOT NULL,
    bairro text NOT NULL,
    cep text NOT NULL,
    numero text,
    complemento text,
    logo_documento text,
    url_sistema text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    token_apchat text,
    url_apchat text,
    url_tela_apchat text,
    webhook_apchat_chave text,
    webhook_apchat_ips text,
    url_apmail text,
    token_apmail text,
    apchat_abrir_app character(1) DEFAULT 'N'::bpchar NOT NULL,
    apmail_abrir_app character(1) DEFAULT 'N'::bpchar NOT NULL,
    apmail_email_integracao character varying(255),
    CONSTRAINT ck_escritorio_apchat_abrir_app CHECK ((apchat_abrir_app = ANY (ARRAY['S'::bpchar, 'N'::bpchar]))),
    CONSTRAINT ck_escritorio_apmail_abrir_app CHECK ((apmail_abrir_app = ANY (ARRAY['S'::bpchar, 'N'::bpchar])))
);

COMMENT ON COLUMN public.escritorio.url_tela_apchat IS 'Endereco da tela do APChat (vazio = https://app.apchat.com.br)';

COMMENT ON COLUMN public.escritorio.webhook_apchat_chave IS 'Chave secreta do endereco do webhook do APChat (apchat-webhook.php?chave=...)';

COMMENT ON COLUMN public.escritorio.webhook_apchat_ips IS 'IPs que podem chamar o webhook do APChat (vazio = qualquer IP com a chave)';

COMMENT ON COLUMN public.escritorio.url_apmail IS 'Endereco do APMail (vazio = https://app.apmail.com.br)';

COMMENT ON COLUMN public.escritorio.token_apmail IS 'Token da API de notificacoes do APMail (Painel Administrativo > Integracoes > Tokens de API)';

COMMENT ON COLUMN public.escritorio.apchat_abrir_app IS 'S = links da Curciol abrem o APChat so no app instalado (web+apchat)';

COMMENT ON COLUMN public.escritorio.apmail_abrir_app IS 'S = links da Curciol abrem o APMail so no app instalado (web+apmail)';

COMMENT ON COLUMN public.escritorio.apmail_email_integracao IS 'Usuario do APMail que enxerga todas as caixas (historico dos clientes). Vazio = o do primeiro Admin ligado';

CREATE SEQUENCE public.escritorio_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.escritorio_id_seq OWNED BY public.escritorio.id;

CREATE TABLE public.escritorio_parceiro (
    id integer NOT NULL,
    parceiro_id integer NOT NULL,
    escritorio_id integer NOT NULL
);

CREATE SEQUENCE public.escritorio_parceiro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.escritorio_parceiro_id_seq OWNED BY public.escritorio_parceiro.id;

CREATE TABLE public.especialidade (
    id integer NOT NULL,
    descricao text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.especialidade_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.especialidade_id_seq OWNED BY public.especialidade.id;

CREATE TABLE public.estado (
    id integer NOT NULL,
    nome text NOT NULL,
    sigla character(2) NOT NULL,
    codigo_ibge text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.estado_agenda (
    id integer NOT NULL,
    nome text NOT NULL,
    estado_inicial character(1) DEFAULT 'N'::bpchar NOT NULL,
    estado_final character(1) DEFAULT 'N'::bpchar NOT NULL,
    cor character varying(10) NOT NULL,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.estado_agenda_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.estado_agenda_id_seq OWNED BY public.estado_agenda.id;

CREATE TABLE public.estado_agendamento (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    estado_agenda_id integer NOT NULL,
    system_users_id integer,
    atribuido_em timestamp without time zone NOT NULL,
    observacao text,
    evento character varying(30)
);

CREATE SEQUENCE public.estado_agendamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.estado_agendamento_id_seq OWNED BY public.estado_agendamento.id;

CREATE TABLE public.estado_civil (
    id integer NOT NULL,
    nome character varying(30) NOT NULL
);

CREATE SEQUENCE public.estado_civil_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.estado_civil_id_seq OWNED BY public.estado_civil.id;

CREATE SEQUENCE public.estado_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.estado_id_seq OWNED BY public.estado.id;

CREATE TABLE public.etapa_palavras_chaves (
    id integer NOT NULL,
    publicacao_etapa_id integer NOT NULL,
    palavra_chave text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.etapa_palavras_chaves_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.etapa_palavras_chaves_id_seq OWNED BY public.etapa_palavras_chaves.id;

CREATE TABLE public.extrato (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    conta_caixa_id integer NOT NULL,
    lancamento_id integer,
    categoria_conta_id integer,
    tipo_extrato_id integer NOT NULL,
    transferencia_conta_caixa_id integer,
    extrato_vinculado integer,
    entrada_valor double precision,
    saida_valor double precision,
    data_lancamento date,
    data_previsao_compensacao date,
    compensado character(1) DEFAULT 'N'::bpchar NOT NULL,
    data_compensacao date,
    historico character varying(3000),
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    mes text,
    ano text,
    ano_mes text,
    lote_pagamento_id integer
);

CREATE SEQUENCE public.extrato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.extrato_id_seq OWNED BY public.extrato.id;

CREATE TABLE public.financeiro_configuracao (
    id integer NOT NULL,
    pct_nf_padrao numeric(12,8) DEFAULT 16 NOT NULL,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    repasse_dias_vencimento integer DEFAULT 0 NOT NULL,
    repasse_categoria_conta_id integer,
    repasse_tipo_documento_id integer,
    repasse_vencimento_tipo character varying(20) DEFAULT 'ULTIMO_DIA_MES'::character varying NOT NULL,
    CONSTRAINT financeiro_configuracao_pct_nf_padrao_check CHECK (((pct_nf_padrao >= (0)::numeric) AND (pct_nf_padrao <= (100)::numeric)))
);

CREATE SEQUENCE public.financeiro_configuracao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.financeiro_configuracao_id_seq OWNED BY public.financeiro_configuracao.id;

CREATE TABLE public.fluxo_caixa_analitico (
    id integer NOT NULL,
    dia date NOT NULL,
    tipo character(1) NOT NULL,
    numero character varying(255) NOT NULL,
    historico character varying(255) NOT NULL,
    entrada double precision,
    saida double precision,
    saldo double precision DEFAULT 0 NOT NULL
);

CREATE SEQUENCE public.fluxo_caixa_analitico_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.fluxo_caixa_analitico_id_seq OWNED BY public.fluxo_caixa_analitico.id;

CREATE TABLE public.fluxo_caixa_sintetico (
    id integer NOT NULL,
    dia date NOT NULL,
    tipo character(1),
    numero character varying(255),
    historico character varying(255),
    entrada double precision,
    saida double precision,
    saldo double precision DEFAULT 0 NOT NULL
);

CREATE SEQUENCE public.fluxo_caixa_sintetico_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.fluxo_caixa_sintetico_id_seq OWNED BY public.fluxo_caixa_sintetico.id;

CREATE TABLE public.formulario (
    id integer NOT NULL,
    nome text NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    ordem integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.formulario_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.formulario_id_seq OWNED BY public.formulario.id;

CREATE TABLE public.foro (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.foro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.foro_id_seq OWNED BY public.foro.id;

CREATE TABLE public.grupo (
    id integer NOT NULL,
    nome text NOT NULL,
    cor character varying(10) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.grupo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.grupo_id_seq OWNED BY public.grupo.id;

CREATE TABLE public.jornal (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.jornal_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.jornal_id_seq OWNED BY public.jornal.id;

CREATE TABLE public.lancamento (
    id integer NOT NULL,
    conta_id integer NOT NULL,
    tipo_pagamento_id integer NOT NULL,
    parcela integer DEFAULT 1,
    dt_vencimento date NOT NULL,
    valor double precision NOT NULL,
    dt_pagamento date,
    ano_pagamento text,
    mes_pagamento text,
    ano_mes_pagamento text,
    ano_vencimento text,
    mes_vencimento text,
    ano_mes_vencimento text,
    cheque_numero character varying(100),
    cheque_banco_id integer,
    extrato_id integer,
    cancelado character(1) DEFAULT 'N'::bpchar,
    motivo_cancelamento character varying(300),
    contrato_parcela_id integer,
    saldo double precision,
    acrescimo double precision,
    desconto double precision,
    valor_total double precision,
    anterior_publicacao boolean DEFAULT false NOT NULL,
    recebido_sem_repasse numeric(14,2)
);

CREATE SEQUENCE public.lancamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.lancamento_id_seq OWNED BY public.lancamento.id;

CREATE TABLE public.lancamento_profissional (
    id integer NOT NULL,
    lancamento_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    percentual double precision,
    valor double precision
);

CREATE TABLE public.lancamento_profissional_ajuste (
    id integer NOT NULL,
    lancamento_profissional_id integer NOT NULL,
    tipo character(1),
    valor double precision,
    descricao character varying(255)
);

CREATE SEQUENCE public.lancamento_profissional_ajuste_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.lancamento_profissional_ajuste_id_seq OWNED BY public.lancamento_profissional_ajuste.id;

CREATE SEQUENCE public.lancamento_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.lancamento_profissional_id_seq OWNED BY public.lancamento_profissional.id;

CREATE TABLE public.levantamento_conta_cliente (
    id integer NOT NULL,
    levantamento_financeiro_id integer NOT NULL,
    conta_pagar_id integer NOT NULL,
    lancamento_pagar_id integer,
    conta_receber_id integer NOT NULL,
    lancamento_receber_id integer,
    extrato_recebimento_id integer,
    valor numeric(14,2) NOT NULL,
    valor_recebido numeric(14,2),
    data_recebimento date,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    criacao_user_id integer
);

CREATE SEQUENCE public.levantamento_conta_cliente_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.levantamento_conta_cliente_id_seq OWNED BY public.levantamento_conta_cliente.id;

CREATE TABLE public.levantamento_financeiro (
    id integer NOT NULL,
    requisicao_pagamento_etapa3_id integer NOT NULL,
    requisicao_pagamento_id integer NOT NULL,
    requisicao_pagamento_cliente_id integer NOT NULL,
    contrato_id integer,
    processo_id integer,
    beneficiario_credito_id integer NOT NULL,
    parceria_levantamento_id integer,
    regra character varying(30) NOT NULL,
    bruto_depositado numeric(14,2) NOT NULL,
    valor_mle numeric(14,2) NOT NULL,
    descontos numeric(14,2) NOT NULL,
    pct_honorarios numeric(12,8),
    pct_nf numeric(12,8) NOT NULL,
    data_levantamento date NOT NULL,
    valor_levantado numeric(14,2) NOT NULL,
    data_distribuicao date,
    fracao_a numeric(12,8),
    fracao_p numeric(12,8),
    fator_d numeric(12,8),
    u numeric(14,4),
    v numeric(14,4),
    w numeric(14,4),
    z numeric(14,2) NOT NULL,
    aa numeric(14,2) NOT NULL,
    ac numeric(14,2) NOT NULL,
    ad numeric(14,2) NOT NULL,
    conta_receber_id integer,
    conta_pagar_id integer,
    extrato_id integer,
    conta_caixa_id integer,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    criacao_user_id integer,
    desconto_previdenciario numeric(14,2),
    desconto_assistencial numeric(14,2),
    desconto_irrf numeric(14,2),
    cliente_vencimento date,
    cliente_categoria_conta_id integer,
    cliente_tipo_documento_id integer,
    cliente_tipo_pagamento_id integer
);

CREATE SEQUENCE public.levantamento_financeiro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.levantamento_financeiro_id_seq OWNED BY public.levantamento_financeiro.id;

CREATE TABLE public.levantamento_financeiro_repasse (
    id integer NOT NULL,
    levantamento_financeiro_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    percentual numeric(12,8) NOT NULL,
    valor numeric(14,2) NOT NULL,
    ajuste_centavos numeric(14,2) DEFAULT 0 NOT NULL,
    ordem integer
);

CREATE SEQUENCE public.levantamento_financeiro_repasse_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.levantamento_financeiro_repasse_id_seq OWNED BY public.levantamento_financeiro_repasse.id;

CREATE TABLE public.log_crontab (
    system_unit_id integer NOT NULL,
    id integer NOT NULL,
    classe text NOT NULL,
    metodo text,
    data_hora timestamp without time zone,
    status integer,
    mensagem text,
    observacao text
);

CREATE SEQUENCE public.log_crontab_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.log_crontab_id_seq OWNED BY public.log_crontab.id;

CREATE TABLE public.lote_pagamento (
    id integer NOT NULL,
    pessoa_id integer,
    data_pagamento date NOT NULL,
    conta_caixa_id integer,
    tipo_pagamento_id integer,
    quantidade integer NOT NULL,
    total numeric(14,2) NOT NULL,
    historico text,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    criacao_user_id integer,
    acao character varying(10) DEFAULT 'quitar'::character varying NOT NULL,
    tipo_conta_id integer,
    compensado character(1),
    desfeito_em timestamp without time zone,
    desfeito_user_id integer,
    CONSTRAINT ck_lote_pagamento_acao CHECK (((acao)::text = ANY ((ARRAY['quitar'::character varying, 'compensar'::character varying])::text[])))
);

CREATE SEQUENCE public.lote_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.lote_pagamento_id_seq OWNED BY public.lote_pagamento.id;

CREATE TABLE public.lote_pagamento_item (
    id integer NOT NULL,
    lote_pagamento_id integer NOT NULL,
    lancamento_id integer NOT NULL,
    extrato_id integer NOT NULL,
    valor numeric(14,2) NOT NULL
);

CREATE SEQUENCE public.lote_pagamento_item_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.lote_pagamento_item_id_seq OWNED BY public.lote_pagamento_item.id;

CREATE TABLE public.material (
    id integer NOT NULL,
    unidade_medida_id integer NOT NULL,
    nome text NOT NULL,
    estoque_minimo double precision,
    dt_vencimento date,
    estoque_atualizado double precision,
    lote text,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL
);

CREATE SEQUENCE public.material_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.material_id_seq OWNED BY public.material.id;

CREATE TABLE public.mensagem (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    template_escritorio_id integer,
    system_user_id integer NOT NULL,
    titulo text,
    template text,
    enviado_em timestamp without time zone,
    tipo_mensagem text,
    destino text,
    retorno text,
    resposta character varying(20),
    resposta_texto text,
    respondido_em timestamp without time zone,
    resposta_obs text,
    assinatura_id integer,
    entrega character(1),
    entrega_em timestamp without time zone,
    apchat_mensagem_id text,
    apchat_ticket_id bigint,
    CONSTRAINT mensagem_entrega_check CHECK ((entrega = ANY (ARRAY['A'::bpchar, 'E'::bpchar, 'N'::bpchar])))
);

CREATE TABLE public.mensagem_acao (
    id integer NOT NULL,
    mensagem_id integer NOT NULL,
    url text,
    label text
);

CREATE SEQUENCE public.mensagem_acao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mensagem_acao_id_seq OWNED BY public.mensagem_acao.id;

CREATE TABLE public.mensagem_agendada (
    id integer NOT NULL,
    agendamento_id integer NOT NULL,
    template_escritorio_id integer,
    mensagem_id integer,
    system_user_id integer,
    tipo_mensagem character varying(20) NOT NULL,
    destino character varying(200) NOT NULL,
    titulo text,
    texto text NOT NULL,
    enviar_em timestamp without time zone NOT NULL,
    situacao character varying(20) DEFAULT 'PENDENTE'::character varying NOT NULL,
    tentativas integer DEFAULT 0 NOT NULL,
    motivo text,
    processado_em timestamp without time zone,
    criado_em timestamp without time zone DEFAULT now() NOT NULL,
    assinatura_id integer
);

CREATE TABLE public.mensagem_agendada_anexo (
    id integer NOT NULL,
    mensagem_agendada_id integer NOT NULL,
    email_anexo_id integer NOT NULL
);

CREATE SEQUENCE public.mensagem_agendada_anexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mensagem_agendada_anexo_id_seq OWNED BY public.mensagem_agendada_anexo.id;

CREATE SEQUENCE public.mensagem_agendada_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mensagem_agendada_id_seq OWNED BY public.mensagem_agendada.id;

CREATE TABLE public.mensagem_anexo (
    id integer NOT NULL,
    mensagem_id integer NOT NULL,
    email_anexo_id integer NOT NULL
);

CREATE SEQUENCE public.mensagem_anexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mensagem_anexo_id_seq OWNED BY public.mensagem_anexo.id;

CREATE SEQUENCE public.mensagem_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.mensagem_id_seq OWNED BY public.mensagem.id;

CREATE TABLE public.modelo_doc_aplicacao (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    tipo_aplicacao_id integer NOT NULL
);

CREATE SEQUENCE public.modelo_doc_aplicacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_doc_aplicacao_id_seq OWNED BY public.modelo_doc_aplicacao.id;

CREATE TABLE public.modelo_doc_tipo_aplicacao (
    id integer NOT NULL,
    nome character varying(255) NOT NULL
);

CREATE SEQUENCE public.modelo_doc_tipo_aplicacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_doc_tipo_aplicacao_id_seq OWNED BY public.modelo_doc_tipo_aplicacao.id;

CREATE TABLE public.modelo_documento (
    id integer NOT NULL,
    nome text NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    tipo_modelo_documento_id integer NOT NULL,
    clausula_pagamento integer
);

CREATE SEQUENCE public.modelo_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_documento_id_seq OWNED BY public.modelo_documento.id;

CREATE TABLE public.modelo_documento_misto (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    filename character varying(255),
    objeto character(1) DEFAULT 'N'::bpchar,
    informacoes_pagamento character(1) DEFAULT 'N'::bpchar,
    pf_cpf character(1) DEFAULT 'N'::bpchar,
    pf_rg character(1) DEFAULT 'N'::bpchar,
    pf_data_nascimento character(1) DEFAULT 'N'::bpchar,
    pf_nacionalidade character(1) DEFAULT 'N'::bpchar,
    pf_estado_civil character(1) DEFAULT 'N'::bpchar,
    pf_profissao character(1) DEFAULT 'N'::bpchar,
    pf_endereco character(1) DEFAULT 'N'::bpchar,
    pj_cnpj character(1) DEFAULT 'N'::bpchar,
    pj_data_abertura character(1) DEFAULT 'N'::bpchar,
    pj_endereco character(1) DEFAULT 'N'::bpchar,
    pj_rep_cpf character(1) DEFAULT 'N'::bpchar,
    pj_rep_rg character(1) DEFAULT 'N'::bpchar,
    pj_rep_data_nascimento character(1) DEFAULT 'N'::bpchar,
    pj_rep_nacionalidade character(1) DEFAULT 'N'::bpchar,
    pj_rep_estado_civil character(1) DEFAULT 'N'::bpchar,
    pj_rep_profissao character(1) DEFAULT 'N'::bpchar,
    pj_rep_endereco character(1) DEFAULT 'N'::bpchar
);

CREATE SEQUENCE public.modelo_documento_misto_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_documento_misto_id_seq OWNED BY public.modelo_documento_misto.id;

CREATE TABLE public.modelo_documento_pf (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    filename text NOT NULL,
    objeto character(1) DEFAULT 'N'::bpchar,
    informacoes_pagamento character(1) DEFAULT 'N'::bpchar,
    nacionalidade character(1) DEFAULT 'N'::bpchar,
    estado_civil character(1) DEFAULT 'N'::bpchar,
    profissao character(1) DEFAULT 'N'::bpchar,
    rg character(1) DEFAULT 'N'::bpchar,
    cpf character(1) DEFAULT 'N'::bpchar,
    endereco character(1) DEFAULT 'N'::bpchar,
    data_nascimento character(1)
);

CREATE SEQUENCE public.modelo_documento_pf_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_documento_pf_id_seq OWNED BY public.modelo_documento_pf.id;

CREATE TABLE public.modelo_documento_pfrep (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    filename text NOT NULL,
    objeto character(1) DEFAULT 'N'::bpchar,
    informacoes_pagamento character(1) DEFAULT 'N'::bpchar,
    nacionalidade character(1) DEFAULT 'N'::bpchar,
    estado_civil character(1) DEFAULT 'N'::bpchar,
    profissao character(1) DEFAULT 'N'::bpchar,
    rg character(1) DEFAULT 'N'::bpchar,
    cpf character(1) DEFAULT 'N'::bpchar,
    endereco character(1) DEFAULT 'N'::bpchar,
    nacionalidade_rep character(1) DEFAULT 'N'::bpchar,
    estado_civil_rep character(1) DEFAULT 'N'::bpchar,
    profissao_rep character(1) DEFAULT 'N'::bpchar,
    rg_rep character(1) DEFAULT 'N'::bpchar,
    cpf_rep character(1) DEFAULT 'N'::bpchar,
    endereco_rep character(1) DEFAULT 'N'::bpchar,
    data_nascimento character(1),
    data_nascimento_rep character(1)
);

CREATE SEQUENCE public.modelo_documento_pfrep_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_documento_pfrep_id_seq OWNED BY public.modelo_documento_pfrep.id;

CREATE TABLE public.modelo_documento_pj (
    id integer NOT NULL,
    modelo_documento_id integer NOT NULL,
    filename text NOT NULL,
    objeto character(1) DEFAULT 'N'::bpchar,
    informacoes_pagamento character(1) DEFAULT 'N'::bpchar,
    cnpj character(1) DEFAULT 'N'::bpchar,
    endereco character(1) DEFAULT 'N'::bpchar,
    nacionalidade_rep character(1) DEFAULT 'N'::bpchar,
    estado_civil_rep character(1) DEFAULT 'N'::bpchar,
    profissao_rep character(1) DEFAULT 'N'::bpchar,
    rg_rep character(1) DEFAULT 'N'::bpchar,
    cpf_rep character(1) DEFAULT 'N'::bpchar,
    endereco_rep character(1),
    data_abertura character(1),
    data_nascimento_rep character(1)
);

CREATE SEQUENCE public.modelo_documento_pj_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.modelo_documento_pj_id_seq OWNED BY public.modelo_documento_pj.id;

CREATE TABLE public.movimentacao (
    id integer NOT NULL,
    material_id integer NOT NULL,
    system_user_id integer NOT NULL,
    dt_movimentacao text,
    quantidade double precision
);

CREATE SEQUENCE public.movimentacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.movimentacao_id_seq OWNED BY public.movimentacao.id;

CREATE TABLE public.nacionalidade (
    id integer NOT NULL,
    nome character varying(30) NOT NULL
);

CREATE SEQUENCE public.nacionalidade_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.nacionalidade_id_seq OWNED BY public.nacionalidade.id;

CREATE TABLE public.orgao (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.orgao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.orgao_id_seq OWNED BY public.orgao.id;

CREATE TABLE public.padrao_atend_modelo_doc (
    id integer NOT NULL,
    tipo_padrao_doc_atendimento_id integer NOT NULL,
    modelo_documento_id integer NOT NULL
);

CREATE TABLE public.padrao_atendimento_documento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.padrao_atendimento_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.padrao_atendimento_documento_id_seq OWNED BY public.padrao_atendimento_documento.id;

CREATE SEQUENCE public.padrao_atendimento_tipo_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.padrao_atendimento_tipo_documento_id_seq OWNED BY public.padrao_atend_modelo_doc.id;

CREATE TABLE public.parceiro (
    id integer NOT NULL,
    nome text NOT NULL,
    percentual double precision,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    pessoa_id integer
);

CREATE SEQUENCE public.parceiro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.parceiro_id_seq OWNED BY public.parceiro.id;

CREATE TABLE public.parceria_levantamento (
    id integer NOT NULL,
    nome character varying(120) NOT NULL,
    tipo character varying(10) NOT NULL,
    marco1 date,
    marco2 date,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    CONSTRAINT parceria_levantamento_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['FIXA'::character varying, 'TEMPORAL'::character varying])::text[])))
);

CREATE SEQUENCE public.parceria_levantamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.parceria_levantamento_id_seq OWNED BY public.parceria_levantamento.id;

CREATE TABLE public.parceria_levantamento_participante (
    id integer NOT NULL,
    parceria_levantamento_id integer NOT NULL,
    pessoa_id integer NOT NULL,
    nivel character varying(10) NOT NULL,
    percentual numeric(12,8),
    percentual_antes numeric(12,8),
    percentual_depois numeric(12,8),
    recebe_diferenca character(1) DEFAULT 'N'::bpchar NOT NULL,
    ordem integer DEFAULT 0 NOT NULL,
    percentual_entre numeric(12,8),
    CONSTRAINT parceria_levantamento_participante_nivel_check CHECK (((nivel)::text = ANY ((ARRAY['FIXO'::character varying, 'MARCO1'::character varying, 'MARCO2'::character varying, 'MARCO12'::character varying])::text[])))
);

CREATE SEQUENCE public.parceria_levantamento_participante_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.parceria_levantamento_participante_id_seq OWNED BY public.parceria_levantamento_participante.id;

CREATE SEQUENCE public.pessoa_contato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_contato_id_seq OWNED BY public.pessoa_contato.id;

CREATE TABLE public.pessoa_endereco (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    cidade_id integer NOT NULL,
    cep character varying(10) NOT NULL,
    rua character varying(500) NOT NULL,
    bairro character varying(500) NOT NULL,
    numero character varying(100) NOT NULL,
    complemento character varying(500),
    principal character(1) DEFAULT 'F'::bpchar
);

CREATE SEQUENCE public.pessoa_endereco_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_endereco_id_seq OWNED BY public.pessoa_endereco.id;

CREATE TABLE public.pessoa_especialidade (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    especialidade_id integer NOT NULL
);

CREATE SEQUENCE public.pessoa_especialidade_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_especialidade_id_seq OWNED BY public.pessoa_especialidade.id;

CREATE TABLE public.pessoa_grupo (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    grupo_id integer NOT NULL,
    cor character varying(10) DEFAULT '#ffffff'::character varying
);

CREATE SEQUENCE public.pessoa_grupo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_grupo_id_seq OWNED BY public.pessoa_grupo.id;

CREATE SEQUENCE public.pessoa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_id_seq OWNED BY public.pessoa.id;

CREATE TABLE public.pessoa_representantes_legais (
    id integer NOT NULL,
    pessoa_juridica_id integer NOT NULL,
    representante_id integer NOT NULL,
    descricao character varying(255) NOT NULL,
    created_at timestamp without time zone,
    principal character(1)
);

CREATE SEQUENCE public.pessoa_representantes_legais_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.pessoa_representantes_legais_id_seq OWNED BY public.pessoa_representantes_legais.id;

CREATE TABLE public.preferencia_sistema (
    id integer NOT NULL,
    system_users_id integer NOT NULL,
    zoom integer DEFAULT 100 NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    menu_fixado integer
);

CREATE SEQUENCE public.preferencia_sistema_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.preferencia_sistema_id_seq OWNED BY public.preferencia_sistema.id;

CREATE TABLE public.procedimento (
    id integer NOT NULL,
    nome text NOT NULL,
    cor character varying(10) NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.procedimento_preco (
    id integer NOT NULL,
    procedimento_id integer NOT NULL,
    parceiro_id integer NOT NULL,
    valor double precision NOT NULL
);

CREATE SEQUENCE public.procedimento_preco_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.procedimento_preco_id_seq OWNED BY public.procedimento_preco.id;

CREATE SEQUENCE public.processo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.processo_id_seq OWNED BY public.processo.id;

CREATE TABLE public.processo_publicacoes (
    id integer NOT NULL,
    processo_id integer NOT NULL,
    publicacao_id integer,
    publicacao_etapa_id integer NOT NULL,
    date_log timestamp without time zone,
    complemento text,
    andamento_id integer
);

CREATE SEQUENCE public.processo_publicacoes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.processo_publicacoes_id_seq OWNED BY public.processo_publicacoes.id;

CREATE TABLE public.publicacao_etapa (
    id integer NOT NULL,
    etapa_nome text,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    ordem_prioridade integer,
    descricao text,
    cor text,
    extrajudicial character(1),
    judicial character(1),
    detalhamento text,
    padrao_pre_processo character(1) DEFAULT 'N'::bpchar
);

CREATE TABLE public.tipo_processo (
    id integer NOT NULL,
    nome character varying(255) NOT NULL
);

CREATE VIEW public.processo_view AS
 SELECT p.id,
    tp.nome AS tipo_processo,
    p.numero_cnj_numero AS numero,
    pe.nome AS cliente,
    a.nome AS area,
    ass.nome AS assunto,
    rep.nome AS representante,
    pe.id AS pessoa_id,
    p.exibir_cliente,
    pp_ult.publicacao_etapa_id AS ultima_etapa_id,
    etapa_pp.etapa_nome AS ultima_etapa,
    p.pre_processo,
    p.descricao_pre_processo,
    p.data_conversao
   FROM (((((((((public.processo p
     JOIN public.contrato_processo cp ON ((cp.processo_id = p.id)))
     JOIN public.contrato_pessoa cpe ON ((cpe.contrato_id = cp.contrato_id)))
     JOIN public.pessoa pe ON ((pe.id = cpe.cliente_id)))
     JOIN public.tipo_processo tp ON ((tp.id = p.tipo_processo_id)))
     LEFT JOIN public.area a ON ((a.id = p.area_id)))
     LEFT JOIN public.assunto ass ON ((ass.id = p.assunto_id)))
     LEFT JOIN public.pessoa rep ON ((rep.id = p.responsavel_id)))
     LEFT JOIN ( SELECT DISTINCT ON (mov.processo_id) mov.processo_id,
            mov.publicacao_etapa_id,
            mov.publicacao_id,
            mov.andamento_id,
            mov.id,
            mov.data_ultima_movimentacao
           FROM ( SELECT pp.processo_id,
                    pp.publicacao_etapa_id,
                    pp.publicacao_id,
                    pp.andamento_id,
                    pp.id,
                    (pub.data_disponibilizacao)::timestamp without time zone AS data_ultima_movimentacao
                   FROM (public.processo_publicacoes pp
                     JOIN public.publicacao pub ON ((pub.id = pp.publicacao_id)))
                  WHERE ((pp.publicacao_etapa_id <> ALL (ARRAY[1, 10])) AND (pub.etapa_verificada = 'S'::bpchar))
                UNION ALL
                 SELECT pp.processo_id,
                    pp.publicacao_etapa_id,
                    pp.publicacao_id,
                    pp.andamento_id,
                    pp.id,
                    andm.data_andamento AS data_ultima_movimentacao
                   FROM (public.processo_publicacoes pp
                     JOIN public.andamento andm ON ((andm.id = pp.andamento_id)))
                  WHERE ((pp.publicacao_etapa_id <> ALL (ARRAY[1, 10])) AND (andm.etapa_verificada = 'S'::bpchar))) mov
          ORDER BY mov.processo_id, mov.data_ultima_movimentacao DESC NULLS LAST, mov.id DESC) pp_ult ON ((pp_ult.processo_id = p.id)))
     LEFT JOIN public.publicacao_etapa etapa_pp ON ((etapa_pp.id = pp_ult.publicacao_etapa_id)))
  ORDER BY pp_ult.data_ultima_movimentacao DESC NULLS LAST, p.id DESC;

CREATE TABLE public.processo_vinculo (
    id integer NOT NULL,
    processo_principal_id integer,
    processo_incidente_id integer
);

CREATE SEQUENCE public.processo_vinculo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.processo_vinculo_id_seq OWNED BY public.processo_vinculo.id;

CREATE SEQUENCE public.publicacao_etapa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.publicacao_etapa_id_seq OWNED BY public.publicacao_etapa.id;

CREATE SEQUENCE public.publicacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.publicacao_id_seq OWNED BY public.publicacao.id;

CREATE TABLE public.publicacao_movimentacao (
    id integer NOT NULL,
    publicacao_id integer NOT NULL,
    descricao text NOT NULL,
    processo_id integer,
    tarefa_id integer,
    data_criacao timestamp without time zone,
    criacao_user_id integer
);

CREATE SEQUENCE public.publicacao_movimentacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.publicacao_movimentacao_id_seq OWNED BY public.publicacao_movimentacao.id;

CREATE TABLE public.publicacao_profissional (
    id integer NOT NULL,
    publicacao_id integer NOT NULL,
    profissional_id integer NOT NULL,
    codigo_relacionamento text
);

CREATE SEQUENCE public.publicacao_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.publicacao_profissional_id_seq OWNED BY public.publicacao_profissional.id;

CREATE TABLE public.publicacao_sugestao_prazo (
    id integer NOT NULL,
    publicacao_id integer NOT NULL,
    config_busca_prazo_id integer NOT NULL,
    resultado_busca text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.publicacao_sugestao_prazo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.publicacao_sugestao_prazo_id_seq OWNED BY public.publicacao_sugestao_prazo.id;

CREATE TABLE public.questao (
    id integer NOT NULL,
    formulario_id integer NOT NULL,
    nome text NOT NULL,
    tipo_campo text NOT NULL,
    fl_obrigatorio character(1) DEFAULT 'N'::bpchar NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    opcoes text
);

CREATE SEQUENCE public.questao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.questao_id_seq OWNED BY public.questao.id;

CREATE TABLE public.repasse_colaborador (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    conta_pagar_id integer NOT NULL,
    lancamento_pagar_id integer NOT NULL,
    conta_receber_id integer NOT NULL,
    lancamento_receber_id integer NOT NULL,
    extrato_recebimento_id integer,
    levantamento_financeiro_id integer,
    percentual numeric(12,8),
    valor_recebido numeric(14,2) NOT NULL,
    valor numeric(14,2) NOT NULL,
    data_recebimento date NOT NULL,
    data_criacao timestamp without time zone DEFAULT now() NOT NULL,
    criacao_user_id integer,
    CONSTRAINT repasse_colaborador_valor_check CHECK ((valor > (0)::numeric))
);

CREATE SEQUENCE public.repasse_colaborador_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.repasse_colaborador_id_seq OWNED BY public.repasse_colaborador.id;

CREATE TABLE public.requisicao_pagamento (
    id integer NOT NULL,
    processo_id integer NOT NULL,
    tipos_requisicao_pagamento_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.requisicao_pagamento_cliente (
    id integer NOT NULL,
    pessoa_id integer NOT NULL,
    entidade_devedora_id integer NOT NULL,
    requisicao_pagamento_id integer NOT NULL,
    valor double precision,
    obs text,
    data_base date,
    data_criacao date,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    data_requerimento timestamp without time zone,
    status_requisicao_pagamento_id integer NOT NULL,
    conta_indicada_mle character varying(255),
    status_antes_quitado_id integer
);

CREATE SEQUENCE public.requisicao_pagamento_cliente_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.requisicao_pagamento_cliente_id_seq OWNED BY public.requisicao_pagamento_cliente.id;

CREATE TABLE public.requisicao_pagamento_etapa2 (
    id integer NOT NULL,
    requisicao_pagamento_cliente_id integer NOT NULL,
    processo_filho_id integer NOT NULL,
    data_deferimento_expedicao_requisitorio date,
    protocolo_depre_entidade_devedora date,
    numero_depre_entidade_devedora character varying(100),
    numero_ordem character varying(100)
);

CREATE SEQUENCE public.requisicao_pagamento_etapa2_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.requisicao_pagamento_etapa2_id_seq OWNED BY public.requisicao_pagamento_etapa2.id;

CREATE TABLE public.requisicao_pagamento_etapa3 (
    id integer NOT NULL,
    requisicao_pagamento_cliente_id integer NOT NULL,
    processo_filho_id integer NOT NULL,
    data_deposito date,
    valor_bruto_depositado double precision,
    valor_mle double precision,
    conta_indicada_mle character varying(255),
    data_pedido_mle date,
    data_deferimento_mle date,
    numero_ciclo integer,
    saldo_bruto double precision,
    data_base_saldo date,
    possui_saldo character(1),
    desconto_previdenciario numeric(14,2),
    desconto_assistencial numeric(14,2),
    desconto_irrf numeric(14,2)
);

CREATE SEQUENCE public.requisicao_pagamento_etapa3_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.requisicao_pagamento_etapa3_id_seq OWNED BY public.requisicao_pagamento_etapa3.id;

CREATE SEQUENCE public.requisicao_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.requisicao_pagamento_id_seq OWNED BY public.requisicao_pagamento.id;

CREATE TABLE public.tipos_requisicao_pagamento (
    id integer NOT NULL,
    nome character varying(50),
    descricao character varying(100),
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE VIEW public.requisicao_pagamento_listagem AS
 SELECT rp.id AS requisicao_pagamento_id,
    rpc.id AS requisicao_pagamento_cliente_id,
    rpc.pessoa_id,
    COALESCE(p.numero_cnj_numero, p.numero_outro) AS numero_processo,
    trp.id AS tipo_requisicao,
    pe.nome AS cliente,
    rpc.status_requisicao_pagamento_id AS status,
    rpc.data_requerimento,
    e2.data_deferimento_expedicao_requisitorio,
    e3.data_pedido_mle,
    e3.data_deferimento_mle
   FROM ((((((public.requisicao_pagamento rp
     LEFT JOIN public.processo p ON ((p.id = rp.processo_id)))
     LEFT JOIN public.tipos_requisicao_pagamento trp ON ((trp.id = rp.tipos_requisicao_pagamento_id)))
     LEFT JOIN public.requisicao_pagamento_cliente rpc ON ((rpc.requisicao_pagamento_id = rp.id)))
     LEFT JOIN public.pessoa pe ON ((pe.id = rpc.pessoa_id)))
     LEFT JOIN ( SELECT requisicao_pagamento_etapa2.requisicao_pagamento_cliente_id,
            max(requisicao_pagamento_etapa2.data_deferimento_expedicao_requisitorio) AS data_deferimento_expedicao_requisitorio
           FROM public.requisicao_pagamento_etapa2
          GROUP BY requisicao_pagamento_etapa2.requisicao_pagamento_cliente_id) e2 ON ((e2.requisicao_pagamento_cliente_id = rpc.id)))
     LEFT JOIN ( SELECT requisicao_pagamento_etapa3.requisicao_pagamento_cliente_id,
            max(requisicao_pagamento_etapa3.data_pedido_mle) AS data_pedido_mle,
            max(requisicao_pagamento_etapa3.data_deferimento_mle) AS data_deferimento_mle
           FROM public.requisicao_pagamento_etapa3
          GROUP BY requisicao_pagamento_etapa3.requisicao_pagamento_cliente_id) e3 ON ((e3.requisicao_pagamento_cliente_id = rpc.id)))
  ORDER BY rp.id DESC, pe.nome;

CREATE TABLE public.resposta (
    id integer NOT NULL,
    resposta_formulario_id integer NOT NULL,
    questao_id integer NOT NULL,
    resposta text
);

CREATE TABLE public.resposta_formulario (
    id integer NOT NULL,
    formulario_id integer NOT NULL,
    atendimento_id integer NOT NULL,
    dt_resposta date,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.resposta_formulario_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.resposta_formulario_id_seq OWNED BY public.resposta_formulario.id;

CREATE SEQUENCE public.resposta_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.resposta_id_seq OWNED BY public.resposta.id;

CREATE TABLE public.sexo (
    id integer NOT NULL,
    nome character varying(30) NOT NULL
);

CREATE SEQUENCE public.sexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.sexo_id_seq OWNED BY public.sexo.id;

CREATE TABLE public.situacao_profissional (
    id integer NOT NULL,
    nome character varying(255) NOT NULL
);

CREATE SEQUENCE public.situacao_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.situacao_profissional_id_seq OWNED BY public.situacao_profissional.id;

CREATE TABLE public.status_contrato_pagamento (
    id integer NOT NULL,
    nome character varying(40)
);

CREATE SEQUENCE public.status_contrato_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.status_contrato_pagamento_id_seq OWNED BY public.status_contrato_pagamento.id;

CREATE TABLE public.status_processual (
    id integer NOT NULL,
    tipo_processo_id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.status_processual_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.status_processual_id_seq OWNED BY public.status_processual.id;

CREATE TABLE public.status_requisicao_pagamento (
    id integer NOT NULL,
    nome character varying(50),
    cor character varying(50),
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.status_requisicao_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.status_requisicao_pagamento_id_seq OWNED BY public.status_requisicao_pagamento.id;

CREATE TABLE public.tarefa_status (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    kanban integer NOT NULL,
    cor character varying(10) NOT NULL,
    inicio character(1),
    fim character(1)
);

CREATE SEQUENCE public.status_tarefa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.status_tarefa_id_seq OWNED BY public.tarefa_status.id;

CREATE TABLE public.system_group (
    id integer NOT NULL,
    name text NOT NULL,
    uuid character varying(36)
);

CREATE TABLE public.system_group_program (
    id integer NOT NULL,
    system_group_id integer NOT NULL,
    system_program_id integer NOT NULL,
    actions text
);

CREATE TABLE public.system_preference (
    id character varying(255) NOT NULL,
    preference text
);

CREATE TABLE public.system_program (
    id integer NOT NULL,
    name text NOT NULL,
    controller text NOT NULL,
    actions text
);

CREATE TABLE public.system_unit (
    id integer NOT NULL,
    name text NOT NULL,
    connection_name text
);

CREATE TABLE public.system_user_group (
    id integer NOT NULL,
    system_user_id integer NOT NULL,
    system_group_id integer NOT NULL
);

CREATE TABLE public.system_user_program (
    id integer NOT NULL,
    system_user_id integer NOT NULL,
    system_program_id integer NOT NULL
);

CREATE TABLE public.system_user_unit (
    id integer NOT NULL,
    system_user_id integer NOT NULL,
    system_unit_id integer NOT NULL
);

CREATE TABLE public.system_users (
    id integer NOT NULL,
    name text NOT NULL,
    login text NOT NULL,
    password text NOT NULL,
    email text,
    frontpage_id integer,
    system_unit_id integer,
    active character(1),
    accepted_term_policy character(1),
    accepted_term_policy_at text,
    two_factor_enabled character(1) DEFAULT 'N'::bpchar,
    two_factor_type character varying(100),
    two_factor_secret character varying(255)
);

CREATE SEQUENCE public.tarefa_cliente_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_cliente_id_seq OWNED BY public.tarefa_cliente.id;

CREATE TABLE public.tarefa_comentario (
    id integer NOT NULL,
    tarefa_id integer NOT NULL,
    texto text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tarefa_comentario_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_comentario_id_seq OWNED BY public.tarefa_comentario.id;

CREATE TABLE public.tarefa_configuracao (
    id integer NOT NULL,
    status_inicial_id integer NOT NULL,
    status_final_id integer NOT NULL,
    tem_dtvalidacao character(1) DEFAULT 'N'::bpchar,
    dtvalidacao_obrigatoria character(1) DEFAULT 'N'::bpchar,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    status_cancelado_id integer NOT NULL
);

CREATE SEQUENCE public.tarefa_configuracao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_configuracao_id_seq OWNED BY public.tarefa_configuracao.id;

CREATE TABLE public.tarefa_horas_trabalhadas (
    id integer NOT NULL,
    tarefa_id integer NOT NULL,
    data_inicio timestamp without time zone NOT NULL,
    data_fim timestamp without time zone,
    observacao text,
    data_criacao timestamp without time zone,
    criacao_user_id integer
);

CREATE SEQUENCE public.tarefa_horas_trabalhadas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_horas_trabalhadas_id_seq OWNED BY public.tarefa_horas_trabalhadas.id;

CREATE SEQUENCE public.tarefa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_id_seq OWNED BY public.tarefa.id;

CREATE TABLE public.tarefa_movimentacao (
    id integer NOT NULL,
    tarefa_id integer NOT NULL,
    data_movimentacao timestamp without time zone NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    descricao text
);

CREATE SEQUENCE public.tarefa_movimentacao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_movimentacao_id_seq OWNED BY public.tarefa_movimentacao.id;

CREATE TABLE public.tarefa_usuario_master (
    id integer NOT NULL,
    tarefa_configuracao_id integer NOT NULL,
    usuario_master_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tarefa_usuario_master_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_usuario_master_id_seq OWNED BY public.tarefa_usuario_master.id;

CREATE TABLE public.tarefa_vinculo (
    id integer NOT NULL,
    tarefa_id integer NOT NULL,
    subtarefa_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tarefa_vinculo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tarefa_vinculo_id_seq OWNED BY public.tarefa_vinculo.id;

CREATE TABLE public.template_acao (
    id integer NOT NULL,
    template_escritorio_id integer NOT NULL,
    url text,
    label text
);

CREATE SEQUENCE public.template_acao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.template_acao_id_seq OWNED BY public.template_acao.id;

CREATE TABLE public.template_escritorio (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    chave text NOT NULL,
    descricao text NOT NULL,
    habilitado character(1) DEFAULT 'T'::bpchar NOT NULL,
    template text,
    titulo text,
    tipo_template text,
    readonly character(1) DEFAULT 'F'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    categoria character varying(20),
    respostas_confirmar text,
    respostas_cancelar text,
    ignorar_maiusculas character(1) DEFAULT 'T'::bpchar NOT NULL,
    template_confirmado_id integer,
    template_cancelado_id integer,
    assinatura_modo character varying(10) DEFAULT 'PADRAO'::character varying NOT NULL,
    assinatura_id integer,
    botao_confirmar_texto character varying(60) DEFAULT 'Confirmar presença'::character varying,
    botao_confirmar_cor character varying(7) DEFAULT '#2e7d32'::character varying,
    botao_cancelar_texto character varying(60) DEFAULT 'Cancelar agendamento'::character varying,
    botao_cancelar_cor character varying(7) DEFAULT '#c62828'::character varying,
    origem character varying(10) DEFAULT 'CURCIOL'::character varying NOT NULL,
    meta_nome character varying(512),
    meta_idioma character varying(20),
    meta_id character varying(64),
    meta_waba_id character varying(64),
    meta_status character varying(30),
    meta_categoria character varying(30),
    meta_formato character varying(20),
    meta_componentes text,
    meta_sincronizado_em timestamp without time zone,
    observacao text,
    rodape character varying(60),
    botoes text,
    CONSTRAINT template_escritorio_assinatura_modo_check CHECK (((assinatura_modo)::text = ANY ((ARRAY['PADRAO'::character varying, 'OUTRA'::character varying, 'NENHUMA'::character varying])::text[]))),
    CONSTRAINT template_escritorio_origem_chk CHECK (((origem)::text = ANY ((ARRAY['CURCIOL'::character varying, 'META'::character varying])::text[])))
);

COMMENT ON COLUMN public.template_escritorio.descricao IS 'Nome do template (lista, combos e envios)';

COMMENT ON COLUMN public.template_escritorio.origem IS 'CURCIOL = criado na Curciol (qualquer canal); META = importado da Meta (texto aprovado, so canal oficial)';

COMMENT ON COLUMN public.template_escritorio.meta_nome IS 'Nome do template na Meta (envio por /templateBody)';

COMMENT ON COLUMN public.template_escritorio.meta_waba_id IS 'Conta WhatsApp Business (WABA) de onde o template veio';

COMMENT ON COLUMN public.template_escritorio.meta_status IS 'Situacao na Meta na ultima importacao: APPROVED, PENDING, REJECTED, PAUSED, DISABLED... ou REMOVIDO (sumiu da Meta)';

COMMENT ON COLUMN public.template_escritorio.meta_formato IS 'NAMED (variaveis por nome) ou POSITIONAL ({{1}}, {{2}}...)';

COMMENT ON COLUMN public.template_escritorio.meta_componentes IS 'Componentes do template na Meta (JSON: HEADER, BODY, FOOTER, BUTTONS)';

COMMENT ON COLUMN public.template_escritorio.observacao IS 'Descricao livre do template (descritivo)';

COMMENT ON COLUMN public.template_escritorio.rodape IS 'WhatsApp: rodape da mensagem (Curciol: em italico no fim do texto; Meta: o FOOTER aprovado)';

COMMENT ON COLUMN public.template_escritorio.botoes IS 'WhatsApp: botoes de resposta, um por linha, ate 2 com ate 20 caracteres (Curciol: /sendButtonWABA, so canal oficial)';

CREATE TABLE public.template_escritorio_anexo (
    id integer NOT NULL,
    template_escritorio_id integer NOT NULL,
    email_anexo_id integer NOT NULL,
    ordem integer DEFAULT 0 NOT NULL
);

CREATE SEQUENCE public.template_escritorio_anexo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.template_escritorio_anexo_id_seq OWNED BY public.template_escritorio_anexo.id;

CREATE SEQUENCE public.template_escritorio_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.template_escritorio_id_seq OWNED BY public.template_escritorio.id;

CREATE TABLE public.tipo_andamento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_andamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_andamento_id_seq OWNED BY public.tipo_andamento.id;

CREATE TABLE public.tipo_atendimento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL
);

CREATE SEQUENCE public.tipo_atendimento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_atendimento_id_seq OWNED BY public.tipo_atendimento.id;

CREATE TABLE public.tipo_compromisso (
    id integer NOT NULL,
    nome text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_compromisso_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_compromisso_id_seq OWNED BY public.tipo_compromisso.id;

CREATE TABLE public.tipo_conta (
    id integer NOT NULL,
    nome text NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE TABLE public.tipo_conta_caixa (
    id integer NOT NULL,
    nome character varying(255) NOT NULL
);

CREATE SEQUENCE public.tipo_conta_caixa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_conta_caixa_id_seq OWNED BY public.tipo_conta_caixa.id;

CREATE SEQUENCE public.tipo_conta_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_conta_id_seq OWNED BY public.tipo_conta.id;

CREATE TABLE public.tipo_doc_financeiro_padrao (
    id integer NOT NULL,
    nome character varying(30) NOT NULL
);

CREATE SEQUENCE public.tipo_doc_financeiro_padrao_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_doc_financeiro_padrao_id_seq OWNED BY public.tipo_doc_financeiro_padrao.id;

CREATE TABLE public.tipo_documento_financeiro (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    tipo_conta_id integer NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer,
    codigo character varying(4) DEFAULT 'Man'::character varying NOT NULL,
    gera_codigo character(1) DEFAULT 'N'::bpchar NOT NULL,
    padrao_id integer NOT NULL
);

CREATE SEQUENCE public.tipo_documento_financeiro_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_documento_financeiro_id_seq OWNED BY public.tipo_documento_financeiro.id;

CREATE TABLE public.tipo_extrato (
    id integer NOT NULL,
    nome character varying(50) NOT NULL
);

CREATE SEQUENCE public.tipo_extrato_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_extrato_id_seq OWNED BY public.tipo_extrato.id;

CREATE TABLE public.tipo_modelo_documento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_modelo_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_modelo_documento_id_seq OWNED BY public.tipo_modelo_documento.id;

CREATE TABLE public.tipo_pagamento (
    id integer NOT NULL,
    nome text NOT NULL,
    ativo character(1) DEFAULT 'S'::bpchar NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_pagamento_id_seq OWNED BY public.tipo_pagamento.id;

CREATE TABLE public.tipo_pessoa (
    id integer NOT NULL,
    nome character varying(20) NOT NULL,
    sigla character(2)
);

CREATE SEQUENCE public.tipo_pessoa_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_pessoa_id_seq OWNED BY public.tipo_pessoa.id;

CREATE TABLE public.tipo_prazo (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_prazo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_prazo_id_seq OWNED BY public.tipo_prazo.id;

CREATE SEQUENCE public.tipo_processo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_processo_id_seq OWNED BY public.tipo_processo.id;

CREATE TABLE public.tipo_profissional (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tipo_profissional_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipo_profissional_id_seq OWNED BY public.tipo_profissional.id;

CREATE SEQUENCE public.tipos_requisicao_pagamento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tipos_requisicao_pagamento_id_seq OWNED BY public.tipos_requisicao_pagamento.id;

CREATE TABLE public.tmp_documento (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    filename text
);

CREATE SEQUENCE public.tmp_documento_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tmp_documento_id_seq OWNED BY public.tmp_documento.id;

CREATE TABLE public.tribunal (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.tribunal_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.tribunal_id_seq OWNED BY public.tribunal.id;

CREATE TABLE public.unidade_indexador (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    extenso text,
    simbolo character varying(10),
    criacao_user_id integer,
    data_criacao timestamp without time zone,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.unidade_indexador_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.unidade_indexador_id_seq OWNED BY public.unidade_indexador.id;

CREATE TABLE public.unidade_medida (
    id integer NOT NULL,
    nome text NOT NULL,
    sigla text NOT NULL
);

CREATE SEQUENCE public.unidade_medida_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.unidade_medida_id_seq OWNED BY public.unidade_medida.id;

CREATE TABLE public.vara (
    id integer NOT NULL,
    nome character varying(255) NOT NULL,
    data_criacao timestamp without time zone,
    criacao_user_id integer,
    data_modificacao timestamp without time zone,
    modificacao_user_id integer
);

CREATE SEQUENCE public.vara_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.vara_id_seq OWNED BY public.vara.id;

CREATE TABLE public.video (
    id integer NOT NULL,
    nome character varying(255),
    url text,
    tag_iframe text
);

CREATE SEQUENCE public.video_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.video_id_seq OWNED BY public.video.id;

CREATE VIEW public.view_andamentos AS
 SELECT 'Publicação'::text AS origem,
    publicacao.id,
    publicacao.titulo,
    publicacao.texto,
    publicacao.processo_id AS keyprocesso_id,
    publicacao.jornal_id AS jornal_tipo_id,
    publicacao.data_disponibilizacao AS dt,
    jornal.id AS key_jornal_tipo,
    jornal.nome AS jornal_tipo,
    processo.id AS processo_id,
    processo.numero_cnj_numero AS numero,
    tipo_processo.id AS tipo_processo_id,
    tipo_processo.nome AS tipo_processo_nome,
    publicacao.publicacao_etapa_id,
    publicacao.etapa_verificada
   FROM public.publicacao,
    public.processo,
    public.tipo_processo,
    public.jornal
  WHERE ((publicacao.processo_id = processo.id) AND (processo.tipo_processo_id = tipo_processo.id) AND (publicacao.jornal_id = jornal.id))
UNION ALL
 SELECT 'Andamento'::text AS origem,
    andamento.id,
    andamento.titulo,
    andamento.texto,
    andamento.processo_id AS keyprocesso_id,
    andamento.tipo_andamento_id AS jornal_tipo_id,
    andamento.data_andamento AS dt,
    tipo_andamento.id AS key_jornal_tipo,
    tipo_andamento.nome AS jornal_tipo,
    processo.id AS processo_id,
    processo.numero_cnj_numero AS numero,
    tipo_processo.id AS tipo_processo_id,
    tipo_processo.nome AS tipo_processo_nome,
    andamento.publicacao_etapa_id,
    andamento.etapa_verificada
   FROM public.andamento,
    public.processo,
    public.tipo_processo,
    public.tipo_andamento
  WHERE ((andamento.processo_id = processo.id) AND (processo.tipo_processo_id = tipo_processo.id) AND (andamento.tipo_andamento_id = tipo_andamento.id));

CREATE VIEW public.view_publicacao AS
 SELECT publicacao.id,
    publicacao.numero_arquivo,
    publicacao.numero_publicacao,
    publicacao.titulo,
    publicacao.texto,
    publicacao.cabecalho,
    publicacao.rodape,
    publicacao.numero_unico_processo,
    publicacao.numero_processo_principal,
    publicacao.data_tratamento,
    publicacao.data_disponibilizacao,
    publicacao.termo_ref_data,
    publicacao.prazo,
    publicacao.confirma_prazo,
    publicacao.data_entrega,
    processo.id AS processo_id,
    processo.numero_cnj_numero,
    processo.numero_outro,
    processo.data_distribuicao_protocolo,
    processo.valor_causa,
    processo.gratuidade_processual,
    processo.observacao,
    pessoa.nome AS responsavel,
    tipo_processo.nome AS tipo_processo,
    jornal.nome AS jornal,
    tribunal.nome AS tribunal,
    vara.nome AS vara,
    foro.nome AS foro,
    comarca.nome AS comarca,
    orgao.nome AS orgao,
    envolvimento.nome AS envolvimento,
    area.nome AS area,
    assunto.nome AS assunto,
    status_processual.nome AS status,
    publicacao_etapa.etapa_nome AS etapa,
    publicacao.etapa_verificada
   FROM ((((((((((((((public.publicacao
     LEFT JOIN public.processo ON ((publicacao.processo_id = processo.id)))
     LEFT JOIN public.jornal ON ((publicacao.jornal_id = jornal.id)))
     LEFT JOIN public.envolvimento ON ((processo.envolvimento_id = envolvimento.id)))
     LEFT JOIN public.tribunal ON ((processo.tribunal_id = tribunal.id)))
     LEFT JOIN public.foro ON ((processo.foro_id = foro.id)))
     LEFT JOIN public.comarca ON ((processo.comarca_id = comarca.id)))
     LEFT JOIN public.assunto ON ((processo.assunto_id = assunto.id)))
     LEFT JOIN public.area ON ((processo.area_id = area.id)))
     LEFT JOIN public.pessoa ON ((processo.responsavel_id = pessoa.id)))
     LEFT JOIN public.status_processual ON ((processo.status_processual_id = status_processual.id)))
     LEFT JOIN public.vara ON ((processo.vara_id = vara.id)))
     LEFT JOIN public.orgao ON ((processo.orgao_id = orgao.id)))
     LEFT JOIN public.tipo_processo ON ((processo.tipo_processo_id = tipo_processo.id)))
     LEFT JOIN public.publicacao_etapa ON ((publicacao.publicacao_etapa_id = publicacao_etapa.id)));

CREATE TABLE public.whatsapp_config (
    id integer NOT NULL,
    escritorio_id integer NOT NULL,
    phone text,
    status text,
    api_token text,
    api_key text
);

CREATE SEQUENCE public.whatsapp_config_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.whatsapp_config_id_seq OWNED BY public.whatsapp_config.id;

ALTER TABLE ONLY public.agenda ALTER COLUMN id SET DEFAULT nextval('public.agenda_id_seq'::regclass);

ALTER TABLE public.agenda ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agenda_excecao ALTER COLUMN id SET DEFAULT nextval('public.agenda_excecao_id_seq'::regclass);

ALTER TABLE public.agenda_excecao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agenda_profissional ALTER COLUMN id SET DEFAULT nextval('public.agenda_profissional_id_seq'::regclass);

ALTER TABLE public.agenda_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agendamento ALTER COLUMN id SET DEFAULT nextval('public.agendamento_id_seq'::regclass);

ALTER TABLE public.agendamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agendamento_financeiro ALTER COLUMN id SET DEFAULT nextval('public.agendamento_financeiro_id_seq'::regclass);

ALTER TABLE public.agendamento_financeiro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agendamento_procedimento ALTER COLUMN id SET DEFAULT nextval('public.agendamento_procedimento_id_seq'::regclass);

ALTER TABLE public.agendamento_procedimento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.andamento ALTER COLUMN id SET DEFAULT nextval('public.andamento_id_seq'::regclass);

ALTER TABLE public.andamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.anexo ALTER COLUMN id SET DEFAULT nextval('public.anexo_id_seq'::regclass);

ALTER TABLE public.anexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apchat_contato_log ALTER COLUMN id SET DEFAULT nextval('public.apchat_contato_log_id_seq'::regclass);

ALTER TABLE public.apchat_contato_log ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apchat_fila ALTER COLUMN id SET DEFAULT nextval('public.apchat_fila_id_seq'::regclass);

ALTER TABLE public.apchat_fila ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apchat_usuario ALTER COLUMN id SET DEFAULT nextval('public.apchat_usuario_id_seq'::regclass);

ALTER TABLE public.apchat_usuario ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apchat_webhook_evento ALTER COLUMN id SET DEFAULT nextval('public.apchat_webhook_evento_id_seq'::regclass);

ALTER TABLE public.apchat_webhook_evento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.api_error ALTER COLUMN id SET DEFAULT nextval('public.api_error_id_seq'::regclass);

ALTER TABLE public.api_error ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apmail_conversa ALTER COLUMN id SET DEFAULT nextval('public.apmail_conversa_id_seq'::regclass);

ALTER TABLE public.apmail_conversa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apmail_mensagem ALTER COLUMN id SET DEFAULT nextval('public.apmail_mensagem_id_seq'::regclass);

ALTER TABLE public.apmail_mensagem ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apmail_sincronizacao ALTER COLUMN id SET DEFAULT nextval('public.apmail_sincronizacao_id_seq'::regclass);

ALTER TABLE public.apmail_sincronizacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.apmail_usuario ALTER COLUMN id SET DEFAULT nextval('public.apmail_usuario_id_seq'::regclass);

ALTER TABLE public.apmail_usuario ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.area ALTER COLUMN id SET DEFAULT nextval('public.area_id_seq'::regclass);

ALTER TABLE public.area ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.assunto ALTER COLUMN id SET DEFAULT nextval('public.assunto_id_seq'::regclass);

ALTER TABLE public.assunto ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.atendimento ALTER COLUMN id SET DEFAULT nextval('public.atendimento_id_seq'::regclass);

ALTER TABLE public.atendimento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.atendimento_contrato ALTER COLUMN id SET DEFAULT nextval('public.atendimento_contrato_id_seq'::regclass);

ALTER TABLE public.atendimento_contrato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.atendimento_historico ALTER COLUMN id SET DEFAULT nextval('public.atendimento_historico_id_seq'::regclass);

ALTER TABLE public.atendimento_historico ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.atendimento_material ALTER COLUMN id SET DEFAULT nextval('public.atendimento_material_id_seq'::regclass);

ALTER TABLE public.atendimento_material ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.atendimento_procedimento ALTER COLUMN id SET DEFAULT nextval('public.atendimento_procedimento_id_seq'::regclass);

ALTER TABLE public.atendimento_procedimento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.banco ALTER COLUMN id SET DEFAULT nextval('public.banco_id_seq'::regclass);

ALTER TABLE public.banco ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.beneficiario_credito ALTER COLUMN id SET DEFAULT nextval('public.beneficiario_credito_id_seq'::regclass);

ALTER TABLE public.beneficiario_credito ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.bloqueio ALTER COLUMN id SET DEFAULT nextval('public.bloqueio_id_seq'::regclass);

ALTER TABLE public.bloqueio ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.categoria_conta ALTER COLUMN id SET DEFAULT nextval('public.categoria_conta_id_seq'::regclass);

ALTER TABLE public.categoria_conta ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.cep_cache ALTER COLUMN id SET DEFAULT nextval('public.cep_cache_id_seq'::regclass);

ALTER TABLE public.cep_cache ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.cidade ALTER COLUMN id SET DEFAULT nextval('public.cidade_id_seq'::regclass);

ALTER TABLE public.cidade ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.classificacoes ALTER COLUMN id SET DEFAULT nextval('public.classificacoes_id_seq'::regclass);

ALTER TABLE public.classificacoes ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.classificacoes_cliente ALTER COLUMN id SET DEFAULT nextval('public.classificacoes_cliente_id_seq'::regclass);

ALTER TABLE public.classificacoes_cliente ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.classificacoes_contraparte ALTER COLUMN id SET DEFAULT nextval('public.classificacoes_contraparte_id_seq'::regclass);

ALTER TABLE public.classificacoes_contraparte ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.classificacoes_contraparte_dados ALTER COLUMN id SET DEFAULT nextval('public.classificacoes_contraparte_dados_id_seq'::regclass);

ALTER TABLE public.classificacoes_contraparte_dados ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.clones ALTER COLUMN id SET DEFAULT nextval('public.clones_id_seq'::regclass);

ALTER TABLE public.clones ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.comarca ALTER COLUMN id SET DEFAULT nextval('public.comarca_id_seq'::regclass);

ALTER TABLE public.comarca ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.compromisso ALTER COLUMN id SET DEFAULT nextval('public.compromisso_id_seq'::regclass);

ALTER TABLE public.compromisso ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.config_busca_a_partir ALTER COLUMN id SET DEFAULT nextval('public.config_busca_a_partir_id_seq'::regclass);

ALTER TABLE public.config_busca_a_partir ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.config_busca_prazo ALTER COLUMN id SET DEFAULT nextval('public.config_busca_prazo_id_seq'::regclass);

ALTER TABLE public.config_busca_prazo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.config_busca_prazo_texto ALTER COLUMN id SET DEFAULT nextval('public.config_busca_prazo_texto_id_seq'::regclass);

ALTER TABLE public.config_busca_prazo_texto ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.conta ALTER COLUMN id SET DEFAULT nextval('public.conta_id_seq'::regclass);

ALTER TABLE public.conta ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.conta_caixa ALTER COLUMN id SET DEFAULT nextval('public.conta_caixa_id_seq'::regclass);

ALTER TABLE public.conta_caixa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.conta_profissional ALTER COLUMN id SET DEFAULT nextval('public.conta_profissional_id_seq'::regclass);

ALTER TABLE public.conta_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contraparte ALTER COLUMN id SET DEFAULT nextval('public.contraparte_id_seq'::regclass);

ALTER TABLE public.contraparte ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato ALTER COLUMN id SET DEFAULT nextval('public.contrato_id_seq'::regclass);

ALTER TABLE public.contrato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_config ALTER COLUMN id SET DEFAULT nextval('public.contrato_config_id_seq'::regclass);

ALTER TABLE public.contrato_config ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_documento ALTER COLUMN id SET DEFAULT nextval('public.contrato_documento_id_seq'::regclass);

ALTER TABLE public.contrato_documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_pagamento_evento ALTER COLUMN id SET DEFAULT nextval('public.contrato_pagamento_evento_id_seq'::regclass);

ALTER TABLE public.contrato_pagamento_evento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_pagamento_indexador ALTER COLUMN id SET DEFAULT nextval('public.contrato_pagamento_indexador_id_seq'::regclass);

ALTER TABLE public.contrato_pagamento_indexador ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_pagamento_opcao ALTER COLUMN id SET DEFAULT nextval('public.contrato_pagamento_opcao_id_seq'::regclass);

ALTER TABLE public.contrato_pagamento_opcao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_pagamento_parcela ALTER COLUMN id SET DEFAULT nextval('public.contrato_pagamento_parcela_id_seq'::regclass);

ALTER TABLE public.contrato_pagamento_parcela ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_pessoa ALTER COLUMN id SET DEFAULT nextval('public.contrato_pessoa_id_seq'::regclass);

ALTER TABLE public.contrato_pessoa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_processo ALTER COLUMN id SET DEFAULT nextval('public.contrato_processo_id_seq'::regclass);

ALTER TABLE public.contrato_processo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_repasse ALTER COLUMN id SET DEFAULT nextval('public.contrato_repasse_id_seq'::regclass);

ALTER TABLE public.contrato_repasse ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_representante ALTER COLUMN id SET DEFAULT nextval('public.contrato_representante_id_seq'::regclass);

ALTER TABLE public.contrato_representante ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.contrato_status ALTER COLUMN id SET DEFAULT nextval('public.contrato_status_id_seq'::regclass);

ALTER TABLE public.contrato_status ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.convidado ALTER COLUMN id SET DEFAULT nextval('public.convidado_id_seq'::regclass);

ALTER TABLE public.convidado ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.convidado_compromisso ALTER COLUMN id SET DEFAULT nextval('public.convidado_compromisso_id_seq'::regclass);

ALTER TABLE public.convidado_compromisso ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.documento ALTER COLUMN id SET DEFAULT nextval('public.documento_id_seq'::regclass);

ALTER TABLE public.documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.documento_base_contrato ALTER COLUMN id SET DEFAULT nextval('public.documento_base_contrato_id_seq'::regclass);

ALTER TABLE public.documento_base_contrato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.email_anexo ALTER COLUMN id SET DEFAULT nextval('public.email_anexo_id_seq'::regclass);

ALTER TABLE public.email_anexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.email_assinatura ALTER COLUMN id SET DEFAULT nextval('public.email_assinatura_id_seq'::regclass);

ALTER TABLE public.email_assinatura ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.email_config ALTER COLUMN id SET DEFAULT nextval('public.email_config_id_seq'::regclass);

ALTER TABLE public.email_config ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.envolvimento ALTER COLUMN id SET DEFAULT nextval('public.envolvimento_id_seq'::regclass);

ALTER TABLE public.envolvimento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.escritorio ALTER COLUMN id SET DEFAULT nextval('public.escritorio_id_seq'::regclass);

ALTER TABLE public.escritorio ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.escritorio_parceiro ALTER COLUMN id SET DEFAULT nextval('public.escritorio_parceiro_id_seq'::regclass);

ALTER TABLE public.escritorio_parceiro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.especialidade ALTER COLUMN id SET DEFAULT nextval('public.especialidade_id_seq'::regclass);

ALTER TABLE public.especialidade ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.estado ALTER COLUMN id SET DEFAULT nextval('public.estado_id_seq'::regclass);

ALTER TABLE public.estado ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.estado_agenda ALTER COLUMN id SET DEFAULT nextval('public.estado_agenda_id_seq'::regclass);

ALTER TABLE public.estado_agenda ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.estado_agendamento ALTER COLUMN id SET DEFAULT nextval('public.estado_agendamento_id_seq'::regclass);

ALTER TABLE public.estado_agendamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.estado_civil ALTER COLUMN id SET DEFAULT nextval('public.estado_civil_id_seq'::regclass);

ALTER TABLE public.estado_civil ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.etapa_palavras_chaves ALTER COLUMN id SET DEFAULT nextval('public.etapa_palavras_chaves_id_seq'::regclass);

ALTER TABLE public.etapa_palavras_chaves ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.extrato ALTER COLUMN id SET DEFAULT nextval('public.extrato_id_seq'::regclass);

ALTER TABLE public.extrato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.financeiro_configuracao ALTER COLUMN id SET DEFAULT nextval('public.financeiro_configuracao_id_seq'::regclass);

ALTER TABLE public.financeiro_configuracao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.fluxo_caixa_analitico ALTER COLUMN id SET DEFAULT nextval('public.fluxo_caixa_analitico_id_seq'::regclass);

ALTER TABLE public.fluxo_caixa_analitico ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.fluxo_caixa_sintetico ALTER COLUMN id SET DEFAULT nextval('public.fluxo_caixa_sintetico_id_seq'::regclass);

ALTER TABLE public.fluxo_caixa_sintetico ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.formulario ALTER COLUMN id SET DEFAULT nextval('public.formulario_id_seq'::regclass);

ALTER TABLE public.formulario ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.foro ALTER COLUMN id SET DEFAULT nextval('public.foro_id_seq'::regclass);

ALTER TABLE public.foro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.grupo ALTER COLUMN id SET DEFAULT nextval('public.grupo_id_seq'::regclass);

ALTER TABLE public.grupo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.jornal ALTER COLUMN id SET DEFAULT nextval('public.jornal_id_seq'::regclass);

ALTER TABLE public.jornal ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.lancamento ALTER COLUMN id SET DEFAULT nextval('public.lancamento_id_seq'::regclass);

ALTER TABLE public.lancamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.lancamento_profissional ALTER COLUMN id SET DEFAULT nextval('public.lancamento_profissional_id_seq'::regclass);

ALTER TABLE public.lancamento_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.lancamento_profissional_ajuste ALTER COLUMN id SET DEFAULT nextval('public.lancamento_profissional_ajuste_id_seq'::regclass);

ALTER TABLE public.lancamento_profissional_ajuste ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.levantamento_conta_cliente ALTER COLUMN id SET DEFAULT nextval('public.levantamento_conta_cliente_id_seq'::regclass);

ALTER TABLE public.levantamento_conta_cliente ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.levantamento_financeiro ALTER COLUMN id SET DEFAULT nextval('public.levantamento_financeiro_id_seq'::regclass);

ALTER TABLE public.levantamento_financeiro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.levantamento_financeiro_repasse ALTER COLUMN id SET DEFAULT nextval('public.levantamento_financeiro_repasse_id_seq'::regclass);

ALTER TABLE public.levantamento_financeiro_repasse ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.log_crontab ALTER COLUMN id SET DEFAULT nextval('public.log_crontab_id_seq'::regclass);

ALTER TABLE public.log_crontab ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.lote_pagamento ALTER COLUMN id SET DEFAULT nextval('public.lote_pagamento_id_seq'::regclass);

ALTER TABLE public.lote_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.lote_pagamento_item ALTER COLUMN id SET DEFAULT nextval('public.lote_pagamento_item_id_seq'::regclass);

ALTER TABLE public.lote_pagamento_item ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.material ALTER COLUMN id SET DEFAULT nextval('public.material_id_seq'::regclass);

ALTER TABLE public.material ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.mensagem ALTER COLUMN id SET DEFAULT nextval('public.mensagem_id_seq'::regclass);

ALTER TABLE public.mensagem ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.mensagem_acao ALTER COLUMN id SET DEFAULT nextval('public.mensagem_acao_id_seq'::regclass);

ALTER TABLE public.mensagem_acao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.mensagem_agendada ALTER COLUMN id SET DEFAULT nextval('public.mensagem_agendada_id_seq'::regclass);

ALTER TABLE public.mensagem_agendada ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.mensagem_agendada_anexo ALTER COLUMN id SET DEFAULT nextval('public.mensagem_agendada_anexo_id_seq'::regclass);

ALTER TABLE public.mensagem_agendada_anexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.mensagem_anexo ALTER COLUMN id SET DEFAULT nextval('public.mensagem_anexo_id_seq'::regclass);

ALTER TABLE public.mensagem_anexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_doc_aplicacao ALTER COLUMN id SET DEFAULT nextval('public.modelo_doc_aplicacao_id_seq'::regclass);

ALTER TABLE public.modelo_doc_aplicacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_doc_tipo_aplicacao ALTER COLUMN id SET DEFAULT nextval('public.modelo_doc_tipo_aplicacao_id_seq'::regclass);

ALTER TABLE public.modelo_doc_tipo_aplicacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_documento ALTER COLUMN id SET DEFAULT nextval('public.modelo_documento_id_seq'::regclass);

ALTER TABLE public.modelo_documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_documento_misto ALTER COLUMN id SET DEFAULT nextval('public.modelo_documento_misto_id_seq'::regclass);

ALTER TABLE public.modelo_documento_misto ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_documento_pf ALTER COLUMN id SET DEFAULT nextval('public.modelo_documento_pf_id_seq'::regclass);

ALTER TABLE public.modelo_documento_pf ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_documento_pfrep ALTER COLUMN id SET DEFAULT nextval('public.modelo_documento_pfrep_id_seq'::regclass);

ALTER TABLE public.modelo_documento_pfrep ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.modelo_documento_pj ALTER COLUMN id SET DEFAULT nextval('public.modelo_documento_pj_id_seq'::regclass);

ALTER TABLE public.modelo_documento_pj ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.movimentacao ALTER COLUMN id SET DEFAULT nextval('public.movimentacao_id_seq'::regclass);

ALTER TABLE public.movimentacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.nacionalidade ALTER COLUMN id SET DEFAULT nextval('public.nacionalidade_id_seq'::regclass);

ALTER TABLE public.nacionalidade ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.orgao ALTER COLUMN id SET DEFAULT nextval('public.orgao_id_seq'::regclass);

ALTER TABLE public.orgao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.padrao_atend_modelo_doc ALTER COLUMN id SET DEFAULT nextval('public.padrao_atendimento_tipo_documento_id_seq'::regclass);

ALTER TABLE public.padrao_atend_modelo_doc ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.padrao_atendimento_documento ALTER COLUMN id SET DEFAULT nextval('public.padrao_atendimento_documento_id_seq'::regclass);

ALTER TABLE public.padrao_atendimento_documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.parceiro ALTER COLUMN id SET DEFAULT nextval('public.parceiro_id_seq'::regclass);

ALTER TABLE public.parceiro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.parceria_levantamento ALTER COLUMN id SET DEFAULT nextval('public.parceria_levantamento_id_seq'::regclass);

ALTER TABLE public.parceria_levantamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.parceria_levantamento_participante ALTER COLUMN id SET DEFAULT nextval('public.parceria_levantamento_participante_id_seq'::regclass);

ALTER TABLE public.parceria_levantamento_participante ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa ALTER COLUMN id SET DEFAULT nextval('public.pessoa_id_seq'::regclass);

ALTER TABLE public.pessoa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa_contato ALTER COLUMN id SET DEFAULT nextval('public.pessoa_contato_id_seq'::regclass);

ALTER TABLE public.pessoa_contato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa_endereco ALTER COLUMN id SET DEFAULT nextval('public.pessoa_endereco_id_seq'::regclass);

ALTER TABLE public.pessoa_endereco ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa_especialidade ALTER COLUMN id SET DEFAULT nextval('public.pessoa_especialidade_id_seq'::regclass);

ALTER TABLE public.pessoa_especialidade ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa_grupo ALTER COLUMN id SET DEFAULT nextval('public.pessoa_grupo_id_seq'::regclass);

ALTER TABLE public.pessoa_grupo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.pessoa_representantes_legais ALTER COLUMN id SET DEFAULT nextval('public.pessoa_representantes_legais_id_seq'::regclass);

ALTER TABLE public.pessoa_representantes_legais ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.preferencia_sistema ALTER COLUMN id SET DEFAULT nextval('public.preferencia_sistema_id_seq'::regclass);

ALTER TABLE public.preferencia_sistema ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.procedimento_preco ALTER COLUMN id SET DEFAULT nextval('public.procedimento_preco_id_seq'::regclass);

ALTER TABLE public.procedimento_preco ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.processo ALTER COLUMN id SET DEFAULT nextval('public.processo_id_seq'::regclass);

ALTER TABLE public.processo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.processo_publicacoes ALTER COLUMN id SET DEFAULT nextval('public.processo_publicacoes_id_seq'::regclass);

ALTER TABLE public.processo_publicacoes ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.processo_vinculo ALTER COLUMN id SET DEFAULT nextval('public.processo_vinculo_id_seq'::regclass);

ALTER TABLE public.processo_vinculo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.publicacao ALTER COLUMN id SET DEFAULT nextval('public.publicacao_id_seq'::regclass);

ALTER TABLE public.publicacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.publicacao_etapa ALTER COLUMN id SET DEFAULT nextval('public.publicacao_etapa_id_seq'::regclass);

ALTER TABLE public.publicacao_etapa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.publicacao_movimentacao ALTER COLUMN id SET DEFAULT nextval('public.publicacao_movimentacao_id_seq'::regclass);

ALTER TABLE public.publicacao_movimentacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.publicacao_profissional ALTER COLUMN id SET DEFAULT nextval('public.publicacao_profissional_id_seq'::regclass);

ALTER TABLE public.publicacao_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.publicacao_sugestao_prazo ALTER COLUMN id SET DEFAULT nextval('public.publicacao_sugestao_prazo_id_seq'::regclass);

ALTER TABLE public.publicacao_sugestao_prazo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.questao ALTER COLUMN id SET DEFAULT nextval('public.questao_id_seq'::regclass);

ALTER TABLE public.questao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.repasse_colaborador ALTER COLUMN id SET DEFAULT nextval('public.repasse_colaborador_id_seq'::regclass);

ALTER TABLE public.repasse_colaborador ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.requisicao_pagamento ALTER COLUMN id SET DEFAULT nextval('public.requisicao_pagamento_id_seq'::regclass);

ALTER TABLE public.requisicao_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.requisicao_pagamento_cliente ALTER COLUMN id SET DEFAULT nextval('public.requisicao_pagamento_cliente_id_seq'::regclass);

ALTER TABLE public.requisicao_pagamento_cliente ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.requisicao_pagamento_etapa2 ALTER COLUMN id SET DEFAULT nextval('public.requisicao_pagamento_etapa2_id_seq'::regclass);

ALTER TABLE public.requisicao_pagamento_etapa2 ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.requisicao_pagamento_etapa3 ALTER COLUMN id SET DEFAULT nextval('public.requisicao_pagamento_etapa3_id_seq'::regclass);

ALTER TABLE public.requisicao_pagamento_etapa3 ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.resposta ALTER COLUMN id SET DEFAULT nextval('public.resposta_id_seq'::regclass);

ALTER TABLE public.resposta ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.resposta_formulario ALTER COLUMN id SET DEFAULT nextval('public.resposta_formulario_id_seq'::regclass);

ALTER TABLE public.resposta_formulario ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.sexo ALTER COLUMN id SET DEFAULT nextval('public.sexo_id_seq'::regclass);

ALTER TABLE public.sexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.situacao_profissional ALTER COLUMN id SET DEFAULT nextval('public.situacao_profissional_id_seq'::regclass);

ALTER TABLE public.situacao_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.status_contrato_pagamento ALTER COLUMN id SET DEFAULT nextval('public.status_contrato_pagamento_id_seq'::regclass);

ALTER TABLE public.status_contrato_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.status_processual ALTER COLUMN id SET DEFAULT nextval('public.status_processual_id_seq'::regclass);

ALTER TABLE public.status_processual ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.status_requisicao_pagamento ALTER COLUMN id SET DEFAULT nextval('public.status_requisicao_pagamento_id_seq'::regclass);

ALTER TABLE public.status_requisicao_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa ALTER COLUMN id SET DEFAULT nextval('public.tarefa_id_seq'::regclass);

ALTER TABLE public.tarefa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_cliente ALTER COLUMN id SET DEFAULT nextval('public.tarefa_cliente_id_seq'::regclass);

ALTER TABLE public.tarefa_cliente ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_comentario ALTER COLUMN id SET DEFAULT nextval('public.tarefa_comentario_id_seq'::regclass);

ALTER TABLE public.tarefa_comentario ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_configuracao ALTER COLUMN id SET DEFAULT nextval('public.tarefa_configuracao_id_seq'::regclass);

ALTER TABLE public.tarefa_configuracao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_horas_trabalhadas ALTER COLUMN id SET DEFAULT nextval('public.tarefa_horas_trabalhadas_id_seq'::regclass);

ALTER TABLE public.tarefa_horas_trabalhadas ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_movimentacao ALTER COLUMN id SET DEFAULT nextval('public.tarefa_movimentacao_id_seq'::regclass);

ALTER TABLE public.tarefa_movimentacao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_status ALTER COLUMN id SET DEFAULT nextval('public.status_tarefa_id_seq'::regclass);

ALTER TABLE public.tarefa_status ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_usuario_master ALTER COLUMN id SET DEFAULT nextval('public.tarefa_usuario_master_id_seq'::regclass);

ALTER TABLE public.tarefa_usuario_master ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tarefa_vinculo ALTER COLUMN id SET DEFAULT nextval('public.tarefa_vinculo_id_seq'::regclass);

ALTER TABLE public.tarefa_vinculo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.template_acao ALTER COLUMN id SET DEFAULT nextval('public.template_acao_id_seq'::regclass);

ALTER TABLE public.template_acao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.template_escritorio ALTER COLUMN id SET DEFAULT nextval('public.template_escritorio_id_seq'::regclass);

ALTER TABLE public.template_escritorio ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.template_escritorio_anexo ALTER COLUMN id SET DEFAULT nextval('public.template_escritorio_anexo_id_seq'::regclass);

ALTER TABLE public.template_escritorio_anexo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_andamento ALTER COLUMN id SET DEFAULT nextval('public.tipo_andamento_id_seq'::regclass);

ALTER TABLE public.tipo_andamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_atendimento ALTER COLUMN id SET DEFAULT nextval('public.tipo_atendimento_id_seq'::regclass);

ALTER TABLE public.tipo_atendimento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_compromisso ALTER COLUMN id SET DEFAULT nextval('public.tipo_compromisso_id_seq'::regclass);

ALTER TABLE public.tipo_compromisso ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_conta ALTER COLUMN id SET DEFAULT nextval('public.tipo_conta_id_seq'::regclass);

ALTER TABLE public.tipo_conta ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_conta_caixa ALTER COLUMN id SET DEFAULT nextval('public.tipo_conta_caixa_id_seq'::regclass);

ALTER TABLE public.tipo_conta_caixa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_doc_financeiro_padrao ALTER COLUMN id SET DEFAULT nextval('public.tipo_doc_financeiro_padrao_id_seq'::regclass);

ALTER TABLE public.tipo_doc_financeiro_padrao ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_documento_financeiro ALTER COLUMN id SET DEFAULT nextval('public.tipo_documento_financeiro_id_seq'::regclass);

ALTER TABLE public.tipo_documento_financeiro ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_extrato ALTER COLUMN id SET DEFAULT nextval('public.tipo_extrato_id_seq'::regclass);

ALTER TABLE public.tipo_extrato ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_modelo_documento ALTER COLUMN id SET DEFAULT nextval('public.tipo_modelo_documento_id_seq'::regclass);

ALTER TABLE public.tipo_modelo_documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_pagamento ALTER COLUMN id SET DEFAULT nextval('public.tipo_pagamento_id_seq'::regclass);

ALTER TABLE public.tipo_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_pessoa ALTER COLUMN id SET DEFAULT nextval('public.tipo_pessoa_id_seq'::regclass);

ALTER TABLE public.tipo_pessoa ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_prazo ALTER COLUMN id SET DEFAULT nextval('public.tipo_prazo_id_seq'::regclass);

ALTER TABLE public.tipo_prazo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_processo ALTER COLUMN id SET DEFAULT nextval('public.tipo_processo_id_seq'::regclass);

ALTER TABLE public.tipo_processo ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipo_profissional ALTER COLUMN id SET DEFAULT nextval('public.tipo_profissional_id_seq'::regclass);

ALTER TABLE public.tipo_profissional ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tipos_requisicao_pagamento ALTER COLUMN id SET DEFAULT nextval('public.tipos_requisicao_pagamento_id_seq'::regclass);

ALTER TABLE public.tipos_requisicao_pagamento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tmp_documento ALTER COLUMN id SET DEFAULT nextval('public.tmp_documento_id_seq'::regclass);

ALTER TABLE public.tmp_documento ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.tribunal ALTER COLUMN id SET DEFAULT nextval('public.tribunal_id_seq'::regclass);

ALTER TABLE public.tribunal ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.unidade_indexador ALTER COLUMN id SET DEFAULT nextval('public.unidade_indexador_id_seq'::regclass);

ALTER TABLE public.unidade_indexador ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.unidade_medida ALTER COLUMN id SET DEFAULT nextval('public.unidade_medida_id_seq'::regclass);

ALTER TABLE public.unidade_medida ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.vara ALTER COLUMN id SET DEFAULT nextval('public.vara_id_seq'::regclass);

ALTER TABLE public.vara ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.video ALTER COLUMN id SET DEFAULT nextval('public.video_id_seq'::regclass);

ALTER TABLE public.video ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.whatsapp_config ALTER COLUMN id SET DEFAULT nextval('public.whatsapp_config_id_seq'::regclass);

ALTER TABLE public.whatsapp_config ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.agenda_excecao
    ADD CONSTRAINT agenda_excecao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agenda_excecao DROP CONSTRAINT agenda_excecao_pkey;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT agenda_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT agenda_pkey;

ALTER TABLE ONLY public.agenda_profissional
    ADD CONSTRAINT agenda_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agenda_profissional DROP CONSTRAINT agenda_profissional_pkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_pkey;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT agendamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT agendamento_pkey;

ALTER TABLE ONLY public.agendamento_procedimento
    ADD CONSTRAINT agendamento_procedimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.agendamento_procedimento DROP CONSTRAINT agendamento_procedimento_pkey;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT andamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT andamento_pkey;

ALTER TABLE ONLY public.anexo
    ADD CONSTRAINT anexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.anexo DROP CONSTRAINT anexo_pkey;

ALTER TABLE ONLY public.apchat_contato_ignorado
    ADD CONSTRAINT apchat_contato_ignorado_pkey PRIMARY KEY (contato_id);

ALTER TABLE ONLY public.apchat_contato_ignorado DROP CONSTRAINT apchat_contato_ignorado_pkey;

ALTER TABLE ONLY public.apchat_contato_log
    ADD CONSTRAINT apchat_contato_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apchat_contato_log DROP CONSTRAINT apchat_contato_log_pkey;

ALTER TABLE ONLY public.apchat_fila
    ADD CONSTRAINT apchat_fila_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apchat_fila DROP CONSTRAINT apchat_fila_pkey;

ALTER TABLE ONLY public.apchat_usuario
    ADD CONSTRAINT apchat_usuario_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apchat_usuario DROP CONSTRAINT apchat_usuario_pkey;

ALTER TABLE ONLY public.apchat_usuario
    ADD CONSTRAINT apchat_usuario_system_user_id_key UNIQUE (system_user_id);

ALTER TABLE ONLY public.apchat_usuario DROP CONSTRAINT apchat_usuario_system_user_id_key;

ALTER TABLE ONLY public.apchat_webhook_evento
    ADD CONSTRAINT apchat_webhook_evento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apchat_webhook_evento DROP CONSTRAINT apchat_webhook_evento_pkey;

ALTER TABLE ONLY public.api_error
    ADD CONSTRAINT api_error_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.api_error DROP CONSTRAINT api_error_pkey;

ALTER TABLE ONLY public.apmail_conversa_email
    ADD CONSTRAINT apmail_conversa_email_conversa_id_email_key UNIQUE (conversa_id, email);

ALTER TABLE ONLY public.apmail_conversa_email DROP CONSTRAINT apmail_conversa_email_conversa_id_email_key;

ALTER TABLE ONLY public.apmail_conversa
    ADD CONSTRAINT apmail_conversa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apmail_conversa DROP CONSTRAINT apmail_conversa_pkey;

ALTER TABLE ONLY public.apmail_conversa
    ADD CONSTRAINT apmail_conversa_thread_id_key UNIQUE (thread_id);

ALTER TABLE ONLY public.apmail_conversa DROP CONSTRAINT apmail_conversa_thread_id_key;

ALTER TABLE ONLY public.apmail_mensagem
    ADD CONSTRAINT apmail_mensagem_apmail_id_key UNIQUE (apmail_id);

ALTER TABLE ONLY public.apmail_mensagem DROP CONSTRAINT apmail_mensagem_apmail_id_key;

ALTER TABLE ONLY public.apmail_mensagem
    ADD CONSTRAINT apmail_mensagem_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apmail_mensagem DROP CONSTRAINT apmail_mensagem_pkey;

ALTER TABLE ONLY public.apmail_sincronizacao
    ADD CONSTRAINT apmail_sincronizacao_chave_key UNIQUE (chave);

ALTER TABLE ONLY public.apmail_sincronizacao DROP CONSTRAINT apmail_sincronizacao_chave_key;

ALTER TABLE ONLY public.apmail_sincronizacao
    ADD CONSTRAINT apmail_sincronizacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apmail_sincronizacao DROP CONSTRAINT apmail_sincronizacao_pkey;

ALTER TABLE ONLY public.apmail_usuario
    ADD CONSTRAINT apmail_usuario_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.apmail_usuario DROP CONSTRAINT apmail_usuario_pkey;

ALTER TABLE ONLY public.apmail_usuario
    ADD CONSTRAINT apmail_usuario_system_user_id_key UNIQUE (system_user_id);

ALTER TABLE ONLY public.apmail_usuario DROP CONSTRAINT apmail_usuario_system_user_id_key;

ALTER TABLE ONLY public.area
    ADD CONSTRAINT area_processo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.area DROP CONSTRAINT area_processo_pkey;

ALTER TABLE ONLY public.assunto
    ADD CONSTRAINT assunto_processo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.assunto DROP CONSTRAINT assunto_processo_pkey;

ALTER TABLE ONLY public.atendimento_contrato
    ADD CONSTRAINT atendimento_contrato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.atendimento_contrato DROP CONSTRAINT atendimento_contrato_pkey;

ALTER TABLE ONLY public.atendimento_historico
    ADD CONSTRAINT atendimento_historico_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.atendimento_historico DROP CONSTRAINT atendimento_historico_pkey;

ALTER TABLE ONLY public.atendimento_material
    ADD CONSTRAINT atendimento_material_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.atendimento_material DROP CONSTRAINT atendimento_material_pkey;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT atendimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT atendimento_pkey;

ALTER TABLE ONLY public.atendimento_procedimento
    ADD CONSTRAINT atendimento_procedimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.atendimento_procedimento DROP CONSTRAINT atendimento_procedimento_pkey;

ALTER TABLE ONLY public.banco
    ADD CONSTRAINT banco_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.banco DROP CONSTRAINT banco_pkey;

ALTER TABLE ONLY public.beneficiario_credito
    ADD CONSTRAINT beneficiario_credito_nome_key UNIQUE (nome);

ALTER TABLE ONLY public.beneficiario_credito DROP CONSTRAINT beneficiario_credito_nome_key;

ALTER TABLE ONLY public.beneficiario_credito
    ADD CONSTRAINT beneficiario_credito_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.beneficiario_credito DROP CONSTRAINT beneficiario_credito_pkey;

ALTER TABLE ONLY public.bloqueio
    ADD CONSTRAINT bloqueio_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.bloqueio DROP CONSTRAINT bloqueio_pkey;

ALTER TABLE ONLY public.categoria_conta
    ADD CONSTRAINT categoria_conta_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categoria_conta DROP CONSTRAINT categoria_conta_pkey;

ALTER TABLE ONLY public.cep_cache
    ADD CONSTRAINT cep_cache_cep_key UNIQUE (cep);

ALTER TABLE ONLY public.cep_cache DROP CONSTRAINT cep_cache_cep_key;

ALTER TABLE ONLY public.cep_cache
    ADD CONSTRAINT cep_cache_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cep_cache DROP CONSTRAINT cep_cache_pkey;

ALTER TABLE ONLY public.cidade
    ADD CONSTRAINT cidade_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cidade DROP CONSTRAINT cidade_pkey;

ALTER TABLE ONLY public.classificacoes_cliente
    ADD CONSTRAINT classificacoes_cliente_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.classificacoes_cliente DROP CONSTRAINT classificacoes_cliente_pkey;

ALTER TABLE ONLY public.classificacoes_contraparte_dados
    ADD CONSTRAINT classificacoes_contraparte_dados_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.classificacoes_contraparte_dados DROP CONSTRAINT classificacoes_contraparte_dados_pkey;

ALTER TABLE ONLY public.classificacoes_contraparte
    ADD CONSTRAINT classificacoes_contraparte_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.classificacoes_contraparte DROP CONSTRAINT classificacoes_contraparte_pkey;

ALTER TABLE ONLY public.classificacoes
    ADD CONSTRAINT classificacoes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.classificacoes DROP CONSTRAINT classificacoes_pkey;

ALTER TABLE ONLY public.clones
    ADD CONSTRAINT clones_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.clones DROP CONSTRAINT clones_pkey;

ALTER TABLE ONLY public.comarca
    ADD CONSTRAINT comarca_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.comarca DROP CONSTRAINT comarca_pkey;

ALTER TABLE ONLY public.compromisso
    ADD CONSTRAINT compromisso_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.compromisso DROP CONSTRAINT compromisso_pkey;

ALTER TABLE ONLY public.config_busca_a_partir
    ADD CONSTRAINT config_busca_a_partir_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.config_busca_a_partir DROP CONSTRAINT config_busca_a_partir_pkey;

ALTER TABLE ONLY public.config_busca_prazo
    ADD CONSTRAINT config_busca_prazo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.config_busca_prazo DROP CONSTRAINT config_busca_prazo_pkey;

ALTER TABLE ONLY public.config_busca_prazo_texto
    ADD CONSTRAINT config_busca_prazo_texto_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.config_busca_prazo_texto DROP CONSTRAINT config_busca_prazo_texto_pkey;

ALTER TABLE ONLY public.conta_caixa
    ADD CONSTRAINT conta_caixa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.conta_caixa DROP CONSTRAINT conta_caixa_pkey;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT conta_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT conta_pkey;

ALTER TABLE ONLY public.conta_profissional
    ADD CONSTRAINT conta_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.conta_profissional DROP CONSTRAINT conta_profissional_pkey;

ALTER TABLE ONLY public.contraparte
    ADD CONSTRAINT contraparte_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contraparte DROP CONSTRAINT contraparte_pkey;

ALTER TABLE ONLY public.contrato_config
    ADD CONSTRAINT contrato_config_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_config DROP CONSTRAINT contrato_config_pkey;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT contrato_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT contrato_documento_pkey;

ALTER TABLE ONLY public.contrato_pagamento_evento
    ADD CONSTRAINT contrato_pagamento_evento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_pagamento_evento DROP CONSTRAINT contrato_pagamento_evento_pkey;

ALTER TABLE ONLY public.contrato_pagamento_indexador
    ADD CONSTRAINT contrato_pagamento_indexador_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_pagamento_indexador DROP CONSTRAINT contrato_pagamento_indexador_pkey;

ALTER TABLE ONLY public.contrato_pagamento_opcao
    ADD CONSTRAINT contrato_pagamento_opcao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_pagamento_opcao DROP CONSTRAINT contrato_pagamento_opcao_pkey;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT contrato_pagamento_parcela_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT contrato_pagamento_parcela_pkey;

ALTER TABLE ONLY public.contrato_pessoa
    ADD CONSTRAINT contrato_pessoa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_pessoa DROP CONSTRAINT contrato_pessoa_pkey;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT contrato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT contrato_pkey;

ALTER TABLE ONLY public.contrato_processo
    ADD CONSTRAINT contrato_processo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_processo DROP CONSTRAINT contrato_processo_pkey;

ALTER TABLE ONLY public.contrato_repasse
    ADD CONSTRAINT contrato_repasse_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_repasse DROP CONSTRAINT contrato_repasse_pkey;

ALTER TABLE ONLY public.contrato_representante
    ADD CONSTRAINT contrato_representante_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_representante DROP CONSTRAINT contrato_representante_pkey;

ALTER TABLE ONLY public.contrato_status
    ADD CONSTRAINT contrato_status_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contrato_status DROP CONSTRAINT contrato_status_pkey;

ALTER TABLE ONLY public.convidado_compromisso
    ADD CONSTRAINT convidado_compromisso_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.convidado_compromisso DROP CONSTRAINT convidado_compromisso_pkey;

ALTER TABLE ONLY public.convidado
    ADD CONSTRAINT convidado_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.convidado DROP CONSTRAINT convidado_pkey;

ALTER TABLE ONLY public.documento_base_contrato
    ADD CONSTRAINT documento_base_contrato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.documento_base_contrato DROP CONSTRAINT documento_base_contrato_pkey;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT documento_pkey;

ALTER TABLE ONLY public.email_anexo
    ADD CONSTRAINT email_anexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.email_anexo DROP CONSTRAINT email_anexo_pkey;

ALTER TABLE ONLY public.email_assinatura
    ADD CONSTRAINT email_assinatura_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.email_assinatura DROP CONSTRAINT email_assinatura_pkey;

ALTER TABLE ONLY public.email_config
    ADD CONSTRAINT email_config_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.email_config DROP CONSTRAINT email_config_pkey;

ALTER TABLE ONLY public.envolvimento
    ADD CONSTRAINT envolvimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.envolvimento DROP CONSTRAINT envolvimento_pkey;

ALTER TABLE ONLY public.escritorio_parceiro
    ADD CONSTRAINT escritorio_parceiro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.escritorio_parceiro DROP CONSTRAINT escritorio_parceiro_pkey;

ALTER TABLE ONLY public.escritorio
    ADD CONSTRAINT escritorio_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.escritorio DROP CONSTRAINT escritorio_pkey;

ALTER TABLE ONLY public.especialidade
    ADD CONSTRAINT especialidade_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.especialidade DROP CONSTRAINT especialidade_pkey;

ALTER TABLE ONLY public.estado_agenda
    ADD CONSTRAINT estado_agenda_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.estado_agenda DROP CONSTRAINT estado_agenda_pkey;

ALTER TABLE ONLY public.estado_agendamento
    ADD CONSTRAINT estado_agendamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.estado_agendamento DROP CONSTRAINT estado_agendamento_pkey;

ALTER TABLE ONLY public.estado_civil
    ADD CONSTRAINT estado_civil_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.estado_civil DROP CONSTRAINT estado_civil_pkey;

ALTER TABLE ONLY public.estado
    ADD CONSTRAINT estado_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.estado DROP CONSTRAINT estado_pkey;

ALTER TABLE ONLY public.etapa_palavras_chaves
    ADD CONSTRAINT etapa_palavras_chaves_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.etapa_palavras_chaves DROP CONSTRAINT etapa_palavras_chaves_pkey;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT extrato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT extrato_pkey;

ALTER TABLE ONLY public.financeiro_configuracao
    ADD CONSTRAINT financeiro_configuracao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.financeiro_configuracao DROP CONSTRAINT financeiro_configuracao_pkey;

ALTER TABLE ONLY public.fluxo_caixa_analitico
    ADD CONSTRAINT fluxo_caixa_analitico_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fluxo_caixa_analitico DROP CONSTRAINT fluxo_caixa_analitico_pkey;

ALTER TABLE ONLY public.fluxo_caixa_sintetico
    ADD CONSTRAINT fluxo_caixa_sintetico_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fluxo_caixa_sintetico DROP CONSTRAINT fluxo_caixa_sintetico_pkey;

ALTER TABLE ONLY public.formulario
    ADD CONSTRAINT formulario_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.formulario DROP CONSTRAINT formulario_pkey;

ALTER TABLE ONLY public.foro
    ADD CONSTRAINT foro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.foro DROP CONSTRAINT foro_pkey;

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT grupo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.grupo DROP CONSTRAINT grupo_pkey;

ALTER TABLE ONLY public.jornal
    ADD CONSTRAINT jornal_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.jornal DROP CONSTRAINT jornal_pkey;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT lancamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT lancamento_pkey;

ALTER TABLE ONLY public.lancamento_profissional_ajuste
    ADD CONSTRAINT lancamento_profissional_ajuste_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lancamento_profissional_ajuste DROP CONSTRAINT lancamento_profissional_ajuste_pkey;

ALTER TABLE ONLY public.lancamento_profissional
    ADD CONSTRAINT lancamento_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lancamento_profissional DROP CONSTRAINT lancamento_profissional_pkey;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_pkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_pkey;

ALTER TABLE ONLY public.levantamento_financeiro_repasse
    ADD CONSTRAINT levantamento_financeiro_repasse_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.levantamento_financeiro_repasse DROP CONSTRAINT levantamento_financeiro_repasse_pkey;

ALTER TABLE ONLY public.log_crontab
    ADD CONSTRAINT log_crontab_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.log_crontab DROP CONSTRAINT log_crontab_pkey;

ALTER TABLE ONLY public.lote_pagamento_item
    ADD CONSTRAINT lote_pagamento_item_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lote_pagamento_item DROP CONSTRAINT lote_pagamento_item_pkey;

ALTER TABLE ONLY public.lote_pagamento
    ADD CONSTRAINT lote_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.lote_pagamento DROP CONSTRAINT lote_pagamento_pkey;

ALTER TABLE ONLY public.material
    ADD CONSTRAINT material_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.material DROP CONSTRAINT material_pkey;

ALTER TABLE ONLY public.mensagem_acao
    ADD CONSTRAINT mensagem_acao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mensagem_acao DROP CONSTRAINT mensagem_acao_pkey;

ALTER TABLE ONLY public.mensagem_agendada_anexo
    ADD CONSTRAINT mensagem_agendada_anexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mensagem_agendada_anexo DROP CONSTRAINT mensagem_agendada_anexo_pkey;

ALTER TABLE ONLY public.mensagem_agendada
    ADD CONSTRAINT mensagem_agendada_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mensagem_agendada DROP CONSTRAINT mensagem_agendada_pkey;

ALTER TABLE ONLY public.mensagem_anexo
    ADD CONSTRAINT mensagem_anexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mensagem_anexo DROP CONSTRAINT mensagem_anexo_pkey;

ALTER TABLE ONLY public.mensagem
    ADD CONSTRAINT mensagem_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mensagem DROP CONSTRAINT mensagem_pkey;

ALTER TABLE ONLY public.modelo_documento_misto
    ADD CONSTRAINT modelo_documento_misto_modelo_documento_id_key UNIQUE (modelo_documento_id);

ALTER TABLE ONLY public.modelo_documento_misto DROP CONSTRAINT modelo_documento_misto_modelo_documento_id_key;

ALTER TABLE ONLY public.modelo_documento_misto
    ADD CONSTRAINT modelo_documento_misto_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_documento_misto DROP CONSTRAINT modelo_documento_misto_pkey;

ALTER TABLE ONLY public.modelo_documento_pf
    ADD CONSTRAINT modelo_documento_pf_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_documento_pf DROP CONSTRAINT modelo_documento_pf_pkey;

ALTER TABLE ONLY public.modelo_documento_pfrep
    ADD CONSTRAINT modelo_documento_pfrep_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_documento_pfrep DROP CONSTRAINT modelo_documento_pfrep_pkey;

ALTER TABLE ONLY public.modelo_documento_pj
    ADD CONSTRAINT modelo_documento_pj_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_documento_pj DROP CONSTRAINT modelo_documento_pj_pkey;

ALTER TABLE ONLY public.movimentacao
    ADD CONSTRAINT movimentacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.movimentacao DROP CONSTRAINT movimentacao_pkey;

ALTER TABLE ONLY public.nacionalidade
    ADD CONSTRAINT nacionalidade_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.nacionalidade DROP CONSTRAINT nacionalidade_pkey;

ALTER TABLE ONLY public.orgao
    ADD CONSTRAINT orgao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.orgao DROP CONSTRAINT orgao_pkey;

ALTER TABLE ONLY public.padrao_atendimento_documento
    ADD CONSTRAINT padrao_atendimento_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.padrao_atendimento_documento DROP CONSTRAINT padrao_atendimento_documento_pkey;

ALTER TABLE ONLY public.padrao_atend_modelo_doc
    ADD CONSTRAINT padrao_atendimento_tipo_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.padrao_atend_modelo_doc DROP CONSTRAINT padrao_atendimento_tipo_documento_pkey;

ALTER TABLE ONLY public.parceiro
    ADD CONSTRAINT parceiro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.parceiro DROP CONSTRAINT parceiro_pkey;

ALTER TABLE ONLY public.parceria_levantamento
    ADD CONSTRAINT parceria_levantamento_nome_key UNIQUE (nome);

ALTER TABLE ONLY public.parceria_levantamento DROP CONSTRAINT parceria_levantamento_nome_key;

ALTER TABLE ONLY public.parceria_levantamento_participante
    ADD CONSTRAINT parceria_levantamento_partici_parceria_levantamento_id_pess_key UNIQUE (parceria_levantamento_id, pessoa_id);

ALTER TABLE ONLY public.parceria_levantamento_participante DROP CONSTRAINT parceria_levantamento_partici_parceria_levantamento_id_pess_key;

ALTER TABLE ONLY public.parceria_levantamento_participante
    ADD CONSTRAINT parceria_levantamento_participante_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.parceria_levantamento_participante DROP CONSTRAINT parceria_levantamento_participante_pkey;

ALTER TABLE ONLY public.parceria_levantamento
    ADD CONSTRAINT parceria_levantamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.parceria_levantamento DROP CONSTRAINT parceria_levantamento_pkey;

ALTER TABLE ONLY public.pessoa_contato
    ADD CONSTRAINT pessoa_contato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa_contato DROP CONSTRAINT pessoa_contato_pkey;

ALTER TABLE ONLY public.pessoa_endereco
    ADD CONSTRAINT pessoa_endereco_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa_endereco DROP CONSTRAINT pessoa_endereco_pkey;

ALTER TABLE ONLY public.pessoa_especialidade
    ADD CONSTRAINT pessoa_especialidade_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa_especialidade DROP CONSTRAINT pessoa_especialidade_pkey;

ALTER TABLE ONLY public.pessoa_grupo
    ADD CONSTRAINT pessoa_grupo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa_grupo DROP CONSTRAINT pessoa_grupo_pkey;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT pessoa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT pessoa_pkey;

ALTER TABLE ONLY public.pessoa_representantes_legais
    ADD CONSTRAINT pessoa_representantes_legais_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pessoa_representantes_legais DROP CONSTRAINT pessoa_representantes_legais_pkey;

ALTER TABLE ONLY public.preferencia_sistema
    ADD CONSTRAINT preferencia_sistema_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.preferencia_sistema DROP CONSTRAINT preferencia_sistema_pkey;

ALTER TABLE ONLY public.procedimento
    ADD CONSTRAINT procedimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.procedimento DROP CONSTRAINT procedimento_pkey;

ALTER TABLE ONLY public.procedimento_preco
    ADD CONSTRAINT procedimento_preco_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.procedimento_preco DROP CONSTRAINT procedimento_preco_pkey;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT processo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT processo_pkey;

ALTER TABLE ONLY public.processo_publicacoes
    ADD CONSTRAINT processo_publicacoes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.processo_publicacoes DROP CONSTRAINT processo_publicacoes_pkey;

ALTER TABLE ONLY public.processo_vinculo
    ADD CONSTRAINT processo_vinculo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.processo_vinculo DROP CONSTRAINT processo_vinculo_pkey;

ALTER TABLE ONLY public.publicacao_etapa
    ADD CONSTRAINT publicacao_etapa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.publicacao_etapa DROP CONSTRAINT publicacao_etapa_pkey;

ALTER TABLE ONLY public.publicacao_movimentacao
    ADD CONSTRAINT publicacao_movimentacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.publicacao_movimentacao DROP CONSTRAINT publicacao_movimentacao_pkey;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT publicacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT publicacao_pkey;

ALTER TABLE ONLY public.publicacao_profissional
    ADD CONSTRAINT publicacao_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.publicacao_profissional DROP CONSTRAINT publicacao_profissional_pkey;

ALTER TABLE ONLY public.publicacao_sugestao_prazo
    ADD CONSTRAINT publicacao_sugestao_prazo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.publicacao_sugestao_prazo DROP CONSTRAINT publicacao_sugestao_prazo_pkey;

ALTER TABLE ONLY public.questao
    ADD CONSTRAINT questao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.questao DROP CONSTRAINT questao_pkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_pkey;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT requisicao_pagamento_cliente_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT requisicao_pagamento_cliente_pkey;

ALTER TABLE ONLY public.requisicao_pagamento_etapa2
    ADD CONSTRAINT requisicao_pagamento_etapa2_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa2 DROP CONSTRAINT requisicao_pagamento_etapa2_pkey;

ALTER TABLE ONLY public.requisicao_pagamento_etapa3
    ADD CONSTRAINT requisicao_pagamento_etapa3_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa3 DROP CONSTRAINT requisicao_pagamento_etapa3_pkey;

ALTER TABLE ONLY public.requisicao_pagamento
    ADD CONSTRAINT requisicao_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.requisicao_pagamento DROP CONSTRAINT requisicao_pagamento_pkey;

ALTER TABLE ONLY public.resposta_formulario
    ADD CONSTRAINT resposta_formulario_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.resposta_formulario DROP CONSTRAINT resposta_formulario_pkey;

ALTER TABLE ONLY public.resposta
    ADD CONSTRAINT resposta_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.resposta DROP CONSTRAINT resposta_pkey;

ALTER TABLE ONLY public.sexo
    ADD CONSTRAINT sexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sexo DROP CONSTRAINT sexo_pkey;

ALTER TABLE ONLY public.situacao_profissional
    ADD CONSTRAINT situacao_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.situacao_profissional DROP CONSTRAINT situacao_profissional_pkey;

ALTER TABLE ONLY public.status_contrato_pagamento
    ADD CONSTRAINT status_contrato_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.status_contrato_pagamento DROP CONSTRAINT status_contrato_pagamento_pkey;

ALTER TABLE ONLY public.status_processual
    ADD CONSTRAINT status_processual_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.status_processual DROP CONSTRAINT status_processual_pkey;

ALTER TABLE ONLY public.status_requisicao_pagamento
    ADD CONSTRAINT status_requisicao_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.status_requisicao_pagamento DROP CONSTRAINT status_requisicao_pagamento_pkey;

ALTER TABLE ONLY public.tarefa_status
    ADD CONSTRAINT status_tarefa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_status DROP CONSTRAINT status_tarefa_pkey;

ALTER TABLE ONLY public.tarefa_vinculo
    ADD CONSTRAINT subtarefa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_vinculo DROP CONSTRAINT subtarefa_pkey;

ALTER TABLE ONLY public.system_group
    ADD CONSTRAINT system_group_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_group DROP CONSTRAINT system_group_pkey;

ALTER TABLE ONLY public.system_group_program
    ADD CONSTRAINT system_group_program_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_group_program DROP CONSTRAINT system_group_program_pkey;

ALTER TABLE ONLY public.system_preference
    ADD CONSTRAINT system_preference_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_preference DROP CONSTRAINT system_preference_pkey;

ALTER TABLE ONLY public.system_program
    ADD CONSTRAINT system_program_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_program DROP CONSTRAINT system_program_pkey;

ALTER TABLE ONLY public.system_unit
    ADD CONSTRAINT system_unit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_unit DROP CONSTRAINT system_unit_pkey;

ALTER TABLE ONLY public.system_user_group
    ADD CONSTRAINT system_user_group_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_user_group DROP CONSTRAINT system_user_group_pkey;

ALTER TABLE ONLY public.system_user_program
    ADD CONSTRAINT system_user_program_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_user_program DROP CONSTRAINT system_user_program_pkey;

ALTER TABLE ONLY public.system_user_unit
    ADD CONSTRAINT system_user_unit_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_user_unit DROP CONSTRAINT system_user_unit_pkey;

ALTER TABLE ONLY public.system_users
    ADD CONSTRAINT system_users_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_users DROP CONSTRAINT system_users_pkey;

ALTER TABLE ONLY public.tarefa_cliente
    ADD CONSTRAINT tarefa_cliente_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_cliente DROP CONSTRAINT tarefa_cliente_pkey;

ALTER TABLE ONLY public.tarefa_comentario
    ADD CONSTRAINT tarefa_comentario_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_comentario DROP CONSTRAINT tarefa_comentario_pkey;

ALTER TABLE ONLY public.tarefa_configuracao
    ADD CONSTRAINT tarefa_configuracao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_configuracao DROP CONSTRAINT tarefa_configuracao_pkey;

ALTER TABLE ONLY public.tarefa_horas_trabalhadas
    ADD CONSTRAINT tarefa_horas_trabalhadas_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_horas_trabalhadas DROP CONSTRAINT tarefa_horas_trabalhadas_pkey;

ALTER TABLE ONLY public.tarefa_movimentacao
    ADD CONSTRAINT tarefa_movimentacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_movimentacao DROP CONSTRAINT tarefa_movimentacao_pkey;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT tarefa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT tarefa_pkey;

ALTER TABLE ONLY public.tarefa_usuario_master
    ADD CONSTRAINT tarefa_usuario_master_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tarefa_usuario_master DROP CONSTRAINT tarefa_usuario_master_pkey;

ALTER TABLE ONLY public.template_acao
    ADD CONSTRAINT template_acao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.template_acao DROP CONSTRAINT template_acao_pkey;

ALTER TABLE ONLY public.template_escritorio_anexo
    ADD CONSTRAINT template_escritorio_anexo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.template_escritorio_anexo DROP CONSTRAINT template_escritorio_anexo_pkey;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT template_escritorio_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT template_escritorio_pkey;

ALTER TABLE ONLY public.tipo_andamento
    ADD CONSTRAINT tipo_andamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_andamento DROP CONSTRAINT tipo_andamento_pkey;

ALTER TABLE ONLY public.tipo_atendimento
    ADD CONSTRAINT tipo_atendimento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_atendimento DROP CONSTRAINT tipo_atendimento_pkey;

ALTER TABLE ONLY public.tipo_compromisso
    ADD CONSTRAINT tipo_compromisso_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_compromisso DROP CONSTRAINT tipo_compromisso_pkey;

ALTER TABLE ONLY public.tipo_conta_caixa
    ADD CONSTRAINT tipo_conta_caixa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_conta_caixa DROP CONSTRAINT tipo_conta_caixa_pkey;

ALTER TABLE ONLY public.tipo_conta
    ADD CONSTRAINT tipo_conta_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_conta DROP CONSTRAINT tipo_conta_pkey;

ALTER TABLE ONLY public.modelo_doc_aplicacao
    ADD CONSTRAINT tipo_doc_aplicacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_doc_aplicacao DROP CONSTRAINT tipo_doc_aplicacao_pkey;

ALTER TABLE ONLY public.tipo_doc_financeiro_padrao
    ADD CONSTRAINT tipo_doc_financeiro_padrao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_doc_financeiro_padrao DROP CONSTRAINT tipo_doc_financeiro_padrao_pkey;

ALTER TABLE ONLY public.modelo_doc_tipo_aplicacao
    ADD CONSTRAINT tipo_doc_tipo_aplicacao_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_doc_tipo_aplicacao DROP CONSTRAINT tipo_doc_tipo_aplicacao_pkey;

ALTER TABLE ONLY public.tipo_documento_financeiro
    ADD CONSTRAINT tipo_documento_financeiro_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_documento_financeiro DROP CONSTRAINT tipo_documento_financeiro_pkey;

ALTER TABLE ONLY public.modelo_documento
    ADD CONSTRAINT tipo_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.modelo_documento DROP CONSTRAINT tipo_documento_pkey;

ALTER TABLE ONLY public.tipo_extrato
    ADD CONSTRAINT tipo_extrato_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_extrato DROP CONSTRAINT tipo_extrato_pkey;

ALTER TABLE ONLY public.tipo_modelo_documento
    ADD CONSTRAINT tipo_modelo_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_modelo_documento DROP CONSTRAINT tipo_modelo_documento_pkey;

ALTER TABLE ONLY public.tipo_pagamento
    ADD CONSTRAINT tipo_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_pagamento DROP CONSTRAINT tipo_pagamento_pkey;

ALTER TABLE ONLY public.tipo_pessoa
    ADD CONSTRAINT tipo_pessoa_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_pessoa DROP CONSTRAINT tipo_pessoa_pkey;

ALTER TABLE ONLY public.tipo_prazo
    ADD CONSTRAINT tipo_prazo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_prazo DROP CONSTRAINT tipo_prazo_pkey;

ALTER TABLE ONLY public.tipo_processo
    ADD CONSTRAINT tipo_processo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_processo DROP CONSTRAINT tipo_processo_pkey;

ALTER TABLE ONLY public.tipo_profissional
    ADD CONSTRAINT tipo_profissional_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipo_profissional DROP CONSTRAINT tipo_profissional_pkey;

ALTER TABLE ONLY public.tipos_requisicao_pagamento
    ADD CONSTRAINT tipos_requisicao_pagamento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tipos_requisicao_pagamento DROP CONSTRAINT tipos_requisicao_pagamento_pkey;

ALTER TABLE ONLY public.tmp_documento
    ADD CONSTRAINT tmp_documento_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tmp_documento DROP CONSTRAINT tmp_documento_pkey;

ALTER TABLE ONLY public.tribunal
    ADD CONSTRAINT tribunal_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tribunal DROP CONSTRAINT tribunal_pkey;

ALTER TABLE ONLY public.unidade_indexador
    ADD CONSTRAINT unidade_indexador_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.unidade_indexador DROP CONSTRAINT unidade_indexador_pkey;

ALTER TABLE ONLY public.unidade_medida
    ADD CONSTRAINT unidade_medida_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.unidade_medida DROP CONSTRAINT unidade_medida_pkey;

ALTER TABLE ONLY public.vara
    ADD CONSTRAINT vara_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.vara DROP CONSTRAINT vara_pkey;

ALTER TABLE ONLY public.video
    ADD CONSTRAINT video_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.video DROP CONSTRAINT video_pkey;

ALTER TABLE ONLY public.whatsapp_config
    ADD CONSTRAINT whatsapp_config_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.whatsapp_config DROP CONSTRAINT whatsapp_config_pkey;

CREATE UNIQUE INDEX apchat_usuario_servidor_atendente ON public.apchat_usuario USING btree (COALESCE(apchat_servidor, ''::character varying), apchat_usuario_id) WHERE (apchat_usuario_id IS NOT NULL);

CREATE INDEX idx_agenda_excecao_periodo ON public.agenda_excecao USING btree (agenda_id, dt_inicio, dt_final);

CREATE INDEX idx_apchat_contato_log_pessoa ON public.apchat_contato_log USING btree (pessoa_id, id DESC);

CREATE INDEX idx_conta_requisicao_pagamento ON public.conta USING btree (requisicao_pagamento_id);

CREATE INDEX idx_extrato_lote_pagamento ON public.extrato USING btree (lote_pagamento_id);

CREATE INDEX idx_lote_pagamento_item_extrato ON public.lote_pagamento_item USING btree (extrato_id);

CREATE INDEX idx_lote_pagamento_item_lote ON public.lote_pagamento_item USING btree (lote_pagamento_id);

CREATE INDEX idx_lote_pagamento_usuario ON public.lote_pagamento USING btree (criacao_user_id, tipo_conta_id, data_criacao);

CREATE INDEX idx_pessoa_contato_idapchat ON public.pessoa_contato USING btree (idapchat) WHERE (idapchat IS NOT NULL);

CREATE INDEX idx_pessoa_idapchat ON public.pessoa USING btree (idapchat) WHERE (idapchat IS NOT NULL);

CREATE INDEX idx_processo_pre_processo ON public.processo USING btree (pre_processo) WHERE (pre_processo = 'S'::bpchar);

CREATE INDEX idx_repasse_colaborador_extrato ON public.repasse_colaborador USING btree (extrato_recebimento_id);

CREATE INDEX idx_repasse_colaborador_lanc_receber ON public.repasse_colaborador USING btree (lancamento_receber_id);

CREATE INDEX idx_repasse_colaborador_pessoa ON public.repasse_colaborador USING btree (pessoa_id);

CREATE INDEX ix_apchat_fila_proxima ON public.apchat_fila USING btree (proxima_tentativa);

CREATE INDEX ix_apchat_webhook_evento_recebido ON public.apchat_webhook_evento USING btree (recebido_em);

CREATE INDEX ix_apmail_conversa_email_email ON public.apmail_conversa_email USING btree (email);

CREATE INDEX ix_apmail_mensagem_conversa ON public.apmail_mensagem USING btree (conversa_id, mensagem_em);

CREATE INDEX ix_conta_agendamento ON public.conta USING btree (agendamento_id) WHERE (agendamento_id IS NOT NULL);

CREATE INDEX ix_levantamento_conta_cliente_extrato ON public.levantamento_conta_cliente USING btree (extrato_recebimento_id);

CREATE INDEX ix_levantamento_conta_cliente_ficha ON public.levantamento_conta_cliente USING btree (levantamento_financeiro_id);

CREATE INDEX ix_mensagem_apchat_ticket ON public.mensagem USING btree (apchat_ticket_id) WHERE (apchat_ticket_id IS NOT NULL);

CREATE INDEX ix_mensagem_entrega_aguardando ON public.mensagem USING btree (enviado_em) WHERE (entrega = 'A'::bpchar);

CREATE INDEX ix_pessoa_contato_representante ON public.pessoa_contato USING btree (representante_id) WHERE (representante_id IS NOT NULL);

CREATE INDEX mensagem_agendada_agendamento_idx ON public.mensagem_agendada USING btree (agendamento_id);

CREATE INDEX mensagem_agendada_anexo_lembrete_idx ON public.mensagem_agendada_anexo USING btree (mensagem_agendada_id);

CREATE INDEX mensagem_agendada_pendente_idx ON public.mensagem_agendada USING btree (enviar_em) WHERE ((situacao)::text = 'PENDENTE'::text);

CREATE INDEX mensagem_anexo_mensagem_idx ON public.mensagem_anexo USING btree (mensagem_id);

CREATE INDEX mensagem_esperando_resposta_idx ON public.mensagem USING btree (enviado_em) WHERE (resposta IS NULL);

CREATE INDEX publicacao_titulo_trgm_ci ON public.publicacao USING gin (titulo COLLATE public.pt_ci public.gin_trgm_ops);

CREATE INDEX tarefa_titulo_trgm_ci ON public.tarefa USING gin (titulo COLLATE public.pt_ci public.gin_trgm_ops);

CREATE INDEX template_escritorio_anexo_template_idx ON public.template_escritorio_anexo USING btree (template_escritorio_id);

CREATE UNIQUE INDEX template_escritorio_meta_unico ON public.template_escritorio USING btree (escritorio_id, meta_waba_id, meta_nome, meta_idioma) WHERE ((origem)::text = 'META'::text);

CREATE UNIQUE INDEX uk_agendamento_financeiro_agendamento ON public.agendamento_financeiro USING btree (agendamento_id);

CREATE UNIQUE INDEX uk_apchat_fila_pendente ON public.apchat_fila USING btree (motivo, numero, COALESCE(contato_antigo_id, 0));

CREATE UNIQUE INDEX uk_levantamento_conta_cliente_pagar ON public.levantamento_conta_cliente USING btree (conta_pagar_id);

CREATE UNIQUE INDEX uk_levantamento_financeiro_etapa3 ON public.levantamento_financeiro USING btree (requisicao_pagamento_etapa3_id);

CREATE UNIQUE INDEX uk_pessoa_contato_principal ON public.pessoa_contato USING btree (pessoa_id) WHERE (principal = 'S'::bpchar);

CREATE UNIQUE INDEX uk_pessoa_contato_telefone_principal ON public.pessoa_contato USING btree (regexp_replace((telefone)::text, '\D'::text, ''::text, 'g'::text)) WHERE ((principal = 'S'::bpchar) AND (regexp_replace((COALESCE(telefone, ''::character varying))::text, '\D'::text, ''::text, 'g'::text) <> ''::text));

CREATE UNIQUE INDEX uk_processo_numero_cnj_numero ON public.processo USING btree (numero_cnj_numero) WHERE ((numero_cnj_numero IS NOT NULL) AND (btrim(numero_cnj_numero) <> ''::text));

CREATE UNIQUE INDEX uk_publicacao_etapa_padrao_extrajudicial ON public.publicacao_etapa USING btree (padrao_pre_processo) WHERE ((padrao_pre_processo = 'S'::bpchar) AND (COALESCE(upper(TRIM(BOTH FROM extrajudicial)), 'N'::text) = 'S'::text));

CREATE UNIQUE INDEX uk_publicacao_etapa_padrao_judicial ON public.publicacao_etapa USING btree (padrao_pre_processo) WHERE ((padrao_pre_processo = 'S'::bpchar) AND (COALESCE(upper(TRIM(BOTH FROM judicial)), 'N'::text) = 'S'::text));

CREATE UNIQUE INDEX uk_repasse_colaborador_conta_pagar ON public.repasse_colaborador USING btree (conta_pagar_id);

ALTER TABLE ONLY public.agenda_excecao
    ADD CONSTRAINT agenda_excecao_agenda_id_fkey FOREIGN KEY (agenda_id) REFERENCES public.agenda(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.agenda_excecao DROP CONSTRAINT agenda_excecao_agenda_id_fkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_agendamento_id_fkey FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_agendamento_id_fkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_conta_caixa_id_fkey FOREIGN KEY (conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_conta_caixa_id_fkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_conta_receber_id_fkey FOREIGN KEY (conta_receber_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_conta_receber_id_fkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_lancamento_id_fkey FOREIGN KEY (lancamento_id) REFERENCES public.lancamento(id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_lancamento_id_fkey;

ALTER TABLE ONLY public.agendamento_financeiro
    ADD CONSTRAINT agendamento_financeiro_parceria_levantamento_id_fkey FOREIGN KEY (parceria_levantamento_id) REFERENCES public.parceria_levantamento(id);

ALTER TABLE ONLY public.agendamento_financeiro DROP CONSTRAINT agendamento_financeiro_parceria_levantamento_id_fkey;

ALTER TABLE ONLY public.apchat_contato_log
    ADD CONSTRAINT apchat_contato_log_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.apchat_contato_log DROP CONSTRAINT apchat_contato_log_pessoa_id_fkey;

ALTER TABLE ONLY public.apchat_fila
    ADD CONSTRAINT apchat_fila_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.apchat_fila DROP CONSTRAINT apchat_fila_pessoa_id_fkey;

ALTER TABLE ONLY public.apmail_conversa_email
    ADD CONSTRAINT apmail_conversa_email_conversa_id_fkey FOREIGN KEY (conversa_id) REFERENCES public.apmail_conversa(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.apmail_conversa_email DROP CONSTRAINT apmail_conversa_email_conversa_id_fkey;

ALTER TABLE ONLY public.apmail_mensagem
    ADD CONSTRAINT apmail_mensagem_conversa_id_fkey FOREIGN KEY (conversa_id) REFERENCES public.apmail_conversa(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.apmail_mensagem DROP CONSTRAINT apmail_mensagem_conversa_id_fkey;

ALTER TABLE ONLY public.assunto
    ADD CONSTRAINT assunto_area_processo_id_fkey FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.assunto DROP CONSTRAINT assunto_area_processo_id_fkey;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT conta_conta_caixa_id_fkey FOREIGN KEY (conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT conta_conta_caixa_id_fkey;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT conta_requisicao_pagamento_id_fkey FOREIGN KEY (requisicao_pagamento_id) REFERENCES public.requisicao_pagamento(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT conta_requisicao_pagamento_id_fkey;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT contrato_documento_tipo_documento_id_fkey FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT contrato_documento_tipo_documento_id_fkey;

ALTER TABLE ONLY public.documento_base_contrato
    ADD CONSTRAINT documento_base_contrato_tipo_documento_id_fkey FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.documento_base_contrato DROP CONSTRAINT documento_base_contrato_tipo_documento_id_fkey;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT documento_tipo_documento_id_fkey FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT documento_tipo_documento_id_fkey;

ALTER TABLE ONLY public.email_config
    ADD CONSTRAINT email_config_assinatura_id_fkey FOREIGN KEY (assinatura_id) REFERENCES public.email_assinatura(id);

ALTER TABLE ONLY public.email_config DROP CONSTRAINT email_config_assinatura_id_fkey;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT extrato_lote_pagamento_id_fkey FOREIGN KEY (lote_pagamento_id) REFERENCES public.lote_pagamento(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT extrato_lote_pagamento_id_fkey;

ALTER TABLE ONLY public.financeiro_configuracao
    ADD CONSTRAINT financeiro_configuracao_repasse_categoria_conta_id_fkey FOREIGN KEY (repasse_categoria_conta_id) REFERENCES public.categoria_conta(id);

ALTER TABLE ONLY public.financeiro_configuracao DROP CONSTRAINT financeiro_configuracao_repasse_categoria_conta_id_fkey;

ALTER TABLE ONLY public.financeiro_configuracao
    ADD CONSTRAINT financeiro_configuracao_repasse_tipo_documento_id_fkey FOREIGN KEY (repasse_tipo_documento_id) REFERENCES public.tipo_documento_financeiro(id);

ALTER TABLE ONLY public.financeiro_configuracao DROP CONSTRAINT financeiro_configuracao_repasse_tipo_documento_id_fkey;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT fk_agenda_1 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT fk_agenda_1;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT fk_agenda_2 FOREIGN KEY (profissional_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT fk_agenda_2;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT fk_agenda_3 FOREIGN KEY (procedimento_id) REFERENCES public.procedimento(id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT fk_agenda_3;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT fk_agenda_4 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT fk_agenda_4;

ALTER TABLE ONLY public.agenda
    ADD CONSTRAINT fk_agenda_5 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.agenda DROP CONSTRAINT fk_agenda_5;

ALTER TABLE ONLY public.agenda_profissional
    ADD CONSTRAINT fk_agenda_profissional_1 FOREIGN KEY (profissional_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.agenda_profissional DROP CONSTRAINT fk_agenda_profissional_1;

ALTER TABLE ONLY public.agenda_profissional
    ADD CONSTRAINT fk_agenda_profissional_2 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.agenda_profissional DROP CONSTRAINT fk_agenda_profissional_2;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT fk_agendamento_1 FOREIGN KEY (cliente_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT fk_agendamento_1;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT fk_agendamento_2 FOREIGN KEY (estado_agenda_id) REFERENCES public.estado_agenda(id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT fk_agendamento_2;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT fk_agendamento_3 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT fk_agendamento_3;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT fk_agendamento_4 FOREIGN KEY (especialidade_id) REFERENCES public.especialidade(id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT fk_agendamento_4;

ALTER TABLE ONLY public.agendamento
    ADD CONSTRAINT fk_agendamento_parceria FOREIGN KEY (parceria_levantamento_id) REFERENCES public.parceria_levantamento(id);

ALTER TABLE ONLY public.agendamento DROP CONSTRAINT fk_agendamento_parceria;

ALTER TABLE ONLY public.agendamento_procedimento
    ADD CONSTRAINT fk_agendamento_procedimento_1 FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.agendamento_procedimento DROP CONSTRAINT fk_agendamento_procedimento_1;

ALTER TABLE ONLY public.agendamento_procedimento
    ADD CONSTRAINT fk_agendamento_procedimento_2 FOREIGN KEY (procedimento_id) REFERENCES public.procedimento(id);

ALTER TABLE ONLY public.agendamento_procedimento DROP CONSTRAINT fk_agendamento_procedimento_2;

ALTER TABLE ONLY public.agendamento_procedimento
    ADD CONSTRAINT fk_agendamento_procedimento_3 FOREIGN KEY (parceiro_id) REFERENCES public.parceiro(id);

ALTER TABLE ONLY public.agendamento_procedimento DROP CONSTRAINT fk_agendamento_procedimento_3;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT fk_andamento_1_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT fk_andamento_1_2;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT fk_andamento_2_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT fk_andamento_2_3;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT fk_andamento_3_4 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT fk_andamento_3_4;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT fk_andamento_4_1 FOREIGN KEY (tipo_andamento_id) REFERENCES public.tipo_andamento(id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT fk_andamento_4_1;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT fk_andamento_4_4 FOREIGN KEY (jornal_id) REFERENCES public.jornal(id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT fk_andamento_4_4;

ALTER TABLE ONLY public.andamento
    ADD CONSTRAINT fk_andamento_5_1 FOREIGN KEY (publicacao_etapa_id) REFERENCES public.publicacao_etapa(id);

ALTER TABLE ONLY public.andamento DROP CONSTRAINT fk_andamento_5_1;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT fk_andamentos_1_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT fk_andamentos_1_2;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT fk_andamentos_2_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT fk_andamentos_2_3;

ALTER TABLE ONLY public.anexo
    ADD CONSTRAINT fk_anexo_1 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.anexo DROP CONSTRAINT fk_anexo_1;

ALTER TABLE ONLY public.anexo
    ADD CONSTRAINT fk_anexo_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.anexo DROP CONSTRAINT fk_anexo_2;

ALTER TABLE ONLY public.anexo
    ADD CONSTRAINT fk_anexo_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.anexo DROP CONSTRAINT fk_anexo_3;

ALTER TABLE ONLY public.assunto
    ADD CONSTRAINT fk_assunto_processo_1_1 FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.assunto DROP CONSTRAINT fk_assunto_processo_1_1;

ALTER TABLE ONLY public.assunto
    ADD CONSTRAINT fk_assunto_processo_2_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.assunto DROP CONSTRAINT fk_assunto_processo_2_2;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_1 FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_1;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_2 FOREIGN KEY (cliente_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_2;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_3 FOREIGN KEY (profissional_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_3;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_4 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_4;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_5 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_5;

ALTER TABLE ONLY public.atendimento
    ADD CONSTRAINT fk_atendimento_7 FOREIGN KEY (tipo_atendimento_id) REFERENCES public.tipo_atendimento(id);

ALTER TABLE ONLY public.atendimento DROP CONSTRAINT fk_atendimento_7;

ALTER TABLE ONLY public.atendimento_contrato
    ADD CONSTRAINT fk_atendimento_contrato_1 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.atendimento_contrato DROP CONSTRAINT fk_atendimento_contrato_1;

ALTER TABLE ONLY public.atendimento_contrato
    ADD CONSTRAINT fk_atendimento_contrato_2 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.atendimento_contrato DROP CONSTRAINT fk_atendimento_contrato_2;

ALTER TABLE ONLY public.atendimento_historico
    ADD CONSTRAINT fk_atendimento_historico_1 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.atendimento_historico DROP CONSTRAINT fk_atendimento_historico_1;

ALTER TABLE ONLY public.atendimento_historico
    ADD CONSTRAINT fk_atendimento_historico_2_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.atendimento_historico DROP CONSTRAINT fk_atendimento_historico_2_1;

ALTER TABLE ONLY public.atendimento_historico
    ADD CONSTRAINT fk_atendimento_historico_3_1 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.atendimento_historico DROP CONSTRAINT fk_atendimento_historico_3_1;

ALTER TABLE ONLY public.atendimento_material
    ADD CONSTRAINT fk_atendimento_material_1 FOREIGN KEY (material_id) REFERENCES public.material(id);

ALTER TABLE ONLY public.atendimento_material DROP CONSTRAINT fk_atendimento_material_1;

ALTER TABLE ONLY public.atendimento_material
    ADD CONSTRAINT fk_atendimento_material_2 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.atendimento_material DROP CONSTRAINT fk_atendimento_material_2;

ALTER TABLE ONLY public.atendimento_procedimento
    ADD CONSTRAINT fk_atendimento_procedimento_1 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.atendimento_procedimento DROP CONSTRAINT fk_atendimento_procedimento_1;

ALTER TABLE ONLY public.atendimento_procedimento
    ADD CONSTRAINT fk_atendimento_procedimento_2 FOREIGN KEY (procedimento_id) REFERENCES public.procedimento(id);

ALTER TABLE ONLY public.atendimento_procedimento DROP CONSTRAINT fk_atendimento_procedimento_2;

ALTER TABLE ONLY public.atendimento_procedimento
    ADD CONSTRAINT fk_atendimento_procedimento_3 FOREIGN KEY (parceiro_id) REFERENCES public.parceiro(id);

ALTER TABLE ONLY public.atendimento_procedimento DROP CONSTRAINT fk_atendimento_procedimento_3;

ALTER TABLE ONLY public.banco
    ADD CONSTRAINT fk_banco_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.banco DROP CONSTRAINT fk_banco_1_1;

ALTER TABLE ONLY public.banco
    ADD CONSTRAINT fk_banco_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.banco DROP CONSTRAINT fk_banco_2_2;

ALTER TABLE ONLY public.bloqueio
    ADD CONSTRAINT fk_bloqueio_1 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.bloqueio DROP CONSTRAINT fk_bloqueio_1;

ALTER TABLE ONLY public.compromisso
    ADD CONSTRAINT fk_bloqueio_1_b64b15067e0267 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.compromisso DROP CONSTRAINT fk_bloqueio_1_b64b15067e0267;

ALTER TABLE ONLY public.bloqueio
    ADD CONSTRAINT fk_bloqueio_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.bloqueio DROP CONSTRAINT fk_bloqueio_2;

ALTER TABLE ONLY public.compromisso
    ADD CONSTRAINT fk_bloqueio_2_b64b15067e0267 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.compromisso DROP CONSTRAINT fk_bloqueio_2_b64b15067e0267;

ALTER TABLE ONLY public.bloqueio
    ADD CONSTRAINT fk_bloqueio_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.bloqueio DROP CONSTRAINT fk_bloqueio_3;

ALTER TABLE ONLY public.compromisso
    ADD CONSTRAINT fk_bloqueio_3_b64b15067e0267 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.compromisso DROP CONSTRAINT fk_bloqueio_3_b64b15067e0267;

ALTER TABLE ONLY public.categoria_conta
    ADD CONSTRAINT fk_categoria_conta_1 FOREIGN KEY (tipo_conta_id) REFERENCES public.tipo_conta(id);

ALTER TABLE ONLY public.categoria_conta DROP CONSTRAINT fk_categoria_conta_1;

ALTER TABLE ONLY public.categoria_conta
    ADD CONSTRAINT fk_categoria_conta_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.categoria_conta DROP CONSTRAINT fk_categoria_conta_2;

ALTER TABLE ONLY public.categoria_conta
    ADD CONSTRAINT fk_categoria_conta_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.categoria_conta DROP CONSTRAINT fk_categoria_conta_3;

ALTER TABLE ONLY public.cidade
    ADD CONSTRAINT fk_cidade_1 FOREIGN KEY (estado_id) REFERENCES public.estado(id);

ALTER TABLE ONLY public.cidade DROP CONSTRAINT fk_cidade_1;

ALTER TABLE ONLY public.cidade
    ADD CONSTRAINT fk_cidade_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.cidade DROP CONSTRAINT fk_cidade_2;

ALTER TABLE ONLY public.cidade
    ADD CONSTRAINT fk_cidade_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.cidade DROP CONSTRAINT fk_cidade_3;

ALTER TABLE ONLY public.classificacoes
    ADD CONSTRAINT fk_classificacoes_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.classificacoes DROP CONSTRAINT fk_classificacoes_1;

ALTER TABLE ONLY public.classificacoes
    ADD CONSTRAINT fk_classificacoes_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.classificacoes DROP CONSTRAINT fk_classificacoes_3;

ALTER TABLE ONLY public.classificacoes_cliente
    ADD CONSTRAINT fk_classificacoes_cliente_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.classificacoes_cliente DROP CONSTRAINT fk_classificacoes_cliente_1;

ALTER TABLE ONLY public.classificacoes_cliente
    ADD CONSTRAINT fk_classificacoes_cliente_2 FOREIGN KEY (classificacoes_id) REFERENCES public.classificacoes(id);

ALTER TABLE ONLY public.classificacoes_cliente DROP CONSTRAINT fk_classificacoes_cliente_2;

ALTER TABLE ONLY public.classificacoes_contraparte
    ADD CONSTRAINT fk_classificacoes_contraparte_1_1 FOREIGN KEY (contraparte_id) REFERENCES public.contraparte(id);

ALTER TABLE ONLY public.classificacoes_contraparte DROP CONSTRAINT fk_classificacoes_contraparte_1_1;

ALTER TABLE ONLY public.classificacoes_contraparte
    ADD CONSTRAINT fk_classificacoes_contraparte_3_2 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.classificacoes_contraparte DROP CONSTRAINT fk_classificacoes_contraparte_3_2;

ALTER TABLE ONLY public.classificacoes_contraparte
    ADD CONSTRAINT fk_classificacoes_contraparte_3_3 FOREIGN KEY (classificacoes_contraparte_dados_id) REFERENCES public.classificacoes_contraparte_dados(id);

ALTER TABLE ONLY public.classificacoes_contraparte DROP CONSTRAINT fk_classificacoes_contraparte_3_3;

ALTER TABLE ONLY public.classificacoes_contraparte_dados
    ADD CONSTRAINT fk_classificacoes_contraparte_dados_criacao_user_id FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.classificacoes_contraparte_dados DROP CONSTRAINT fk_classificacoes_contraparte_dados_criacao_user_id;

ALTER TABLE ONLY public.classificacoes_contraparte_dados
    ADD CONSTRAINT fk_classificacoes_contraparte_dados_modificacao_user_id FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.classificacoes_contraparte_dados DROP CONSTRAINT fk_classificacoes_contraparte_dados_modificacao_user_id;

ALTER TABLE ONLY public.escritorio
    ADD CONSTRAINT fk_clinica_1 FOREIGN KEY (system_unit_id) REFERENCES public.system_unit(id);

ALTER TABLE ONLY public.escritorio DROP CONSTRAINT fk_clinica_1;

ALTER TABLE ONLY public.escritorio
    ADD CONSTRAINT fk_clinica_2 FOREIGN KEY (cidade_id) REFERENCES public.cidade(id);

ALTER TABLE ONLY public.escritorio DROP CONSTRAINT fk_clinica_2;

ALTER TABLE ONLY public.escritorio_parceiro
    ADD CONSTRAINT fk_clinica_convenio_1 FOREIGN KEY (parceiro_id) REFERENCES public.parceiro(id);

ALTER TABLE ONLY public.escritorio_parceiro DROP CONSTRAINT fk_clinica_convenio_1;

ALTER TABLE ONLY public.escritorio_parceiro
    ADD CONSTRAINT fk_clinica_convenio_2 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.escritorio_parceiro DROP CONSTRAINT fk_clinica_convenio_2;

ALTER TABLE ONLY public.comarca
    ADD CONSTRAINT fk_comarca_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.comarca DROP CONSTRAINT fk_comarca_1_1;

ALTER TABLE ONLY public.comarca
    ADD CONSTRAINT fk_comarca_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.comarca DROP CONSTRAINT fk_comarca_2_2;

ALTER TABLE ONLY public.compromisso
    ADD CONSTRAINT fk_compromisso_4 FOREIGN KEY (tipo_compromisso_id) REFERENCES public.tipo_compromisso(id);

ALTER TABLE ONLY public.compromisso DROP CONSTRAINT fk_compromisso_4;

ALTER TABLE ONLY public.config_busca_a_partir
    ADD CONSTRAINT fk_config_busca_a_partir_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.config_busca_a_partir DROP CONSTRAINT fk_config_busca_a_partir_1_1;

ALTER TABLE ONLY public.config_busca_a_partir
    ADD CONSTRAINT fk_config_busca_a_partir_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.config_busca_a_partir DROP CONSTRAINT fk_config_busca_a_partir_2_2;

ALTER TABLE ONLY public.config_busca_prazo
    ADD CONSTRAINT fk_config_busca_prazo_4_4 FOREIGN KEY (config_busca_a_partir_id) REFERENCES public.config_busca_a_partir(id);

ALTER TABLE ONLY public.config_busca_prazo DROP CONSTRAINT fk_config_busca_prazo_4_4;

ALTER TABLE ONLY public.config_busca_prazo_texto
    ADD CONSTRAINT fk_config_busca_prazo_texto_1_1 FOREIGN KEY (config_busca_prazo_id) REFERENCES public.config_busca_prazo(id);

ALTER TABLE ONLY public.config_busca_prazo_texto DROP CONSTRAINT fk_config_busca_prazo_texto_1_1;

ALTER TABLE ONLY public.config_busca_prazo
    ADD CONSTRAINT fk_config_ia_busca_prazo_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.config_busca_prazo DROP CONSTRAINT fk_config_ia_busca_prazo_1_1;

ALTER TABLE ONLY public.config_busca_prazo
    ADD CONSTRAINT fk_config_ia_busca_prazo_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.config_busca_prazo DROP CONSTRAINT fk_config_ia_busca_prazo_2_2;

ALTER TABLE ONLY public.config_busca_prazo
    ADD CONSTRAINT fk_config_ia_busca_prazo_3_3 FOREIGN KEY (tipo_prazo_id) REFERENCES public.tipo_prazo(id);

ALTER TABLE ONLY public.config_busca_prazo DROP CONSTRAINT fk_config_ia_busca_prazo_3_3;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_1 FOREIGN KEY (categoria_conta_id) REFERENCES public.categoria_conta(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_1;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_10 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_10;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_11_1 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_11_1;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_2 FOREIGN KEY (tipo_conta_id) REFERENCES public.tipo_conta(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_2;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_3 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_3;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_4 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_4;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_5 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_5;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_6 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_6;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_7 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_7;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_8 FOREIGN KEY (profissional_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_8;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_9 FOREIGN KEY (tipo_documento_financeiro_id) REFERENCES public.tipo_documento_financeiro(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_9;

ALTER TABLE ONLY public.conta
    ADD CONSTRAINT fk_conta_agendamento FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.conta DROP CONSTRAINT fk_conta_agendamento;

ALTER TABLE ONLY public.conta_caixa
    ADD CONSTRAINT fk_conta_caixa_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.conta_caixa DROP CONSTRAINT fk_conta_caixa_1_1;

ALTER TABLE ONLY public.conta_caixa
    ADD CONSTRAINT fk_conta_caixa_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.conta_caixa DROP CONSTRAINT fk_conta_caixa_2_2;

ALTER TABLE ONLY public.conta_caixa
    ADD CONSTRAINT fk_conta_caixa_3_3 FOREIGN KEY (tipo_conta_caixa_id) REFERENCES public.tipo_conta_caixa(id);

ALTER TABLE ONLY public.conta_caixa DROP CONSTRAINT fk_conta_caixa_3_3;

ALTER TABLE ONLY public.conta_caixa
    ADD CONSTRAINT fk_conta_caixa_4_4 FOREIGN KEY (banco_id) REFERENCES public.banco(id);

ALTER TABLE ONLY public.conta_caixa DROP CONSTRAINT fk_conta_caixa_4_4;

ALTER TABLE ONLY public.conta_profissional
    ADD CONSTRAINT fk_conta_profissional_1_1 FOREIGN KEY (conta_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.conta_profissional DROP CONSTRAINT fk_conta_profissional_1_1;

ALTER TABLE ONLY public.conta_profissional
    ADD CONSTRAINT fk_conta_profissional_2_2 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.conta_profissional DROP CONSTRAINT fk_conta_profissional_2_2;

ALTER TABLE ONLY public.tipo_documento_financeiro
    ADD CONSTRAINT fk_conta_tipo_documento_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_documento_financeiro DROP CONSTRAINT fk_conta_tipo_documento_1;

ALTER TABLE ONLY public.tipo_documento_financeiro
    ADD CONSTRAINT fk_conta_tipo_documento_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_documento_financeiro DROP CONSTRAINT fk_conta_tipo_documento_2;

ALTER TABLE ONLY public.contraparte
    ADD CONSTRAINT fk_contraparte_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contraparte DROP CONSTRAINT fk_contraparte_1_1;

ALTER TABLE ONLY public.contraparte
    ADD CONSTRAINT fk_contraparte_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contraparte DROP CONSTRAINT fk_contraparte_2_2;

ALTER TABLE ONLY public.contraparte
    ADD CONSTRAINT fk_contraparte_3_3 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.contraparte DROP CONSTRAINT fk_contraparte_3_3;

ALTER TABLE ONLY public.contraparte
    ADD CONSTRAINT fk_contraparte_4_4 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.contraparte DROP CONSTRAINT fk_contraparte_4_4;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_3 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_3;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_5_1 FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_5_1;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_7_1 FOREIGN KEY (tipo_processo_id) REFERENCES public.tipo_processo(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_7_1;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_8_1 FOREIGN KEY (contrato_status_id) REFERENCES public.contrato_status(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_8_1;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_assunto_id FOREIGN KEY (assunto_id) REFERENCES public.assunto(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_assunto_id;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT fk_contrato_documento_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT fk_contrato_documento_3;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT fk_contrato_documento_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT fk_contrato_documento_4;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contrato_envolvimento_id FOREIGN KEY (envolvimento_id) REFERENCES public.envolvimento(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contrato_envolvimento_id;

ALTER TABLE ONLY public.contrato_pagamento_evento
    ADD CONSTRAINT fk_contrato_evento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_evento DROP CONSTRAINT fk_contrato_evento_1_1;

ALTER TABLE ONLY public.contrato_pagamento_evento
    ADD CONSTRAINT fk_contrato_evento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_evento DROP CONSTRAINT fk_contrato_evento_2_2;

ALTER TABLE ONLY public.contrato_pagamento_indexador
    ADD CONSTRAINT fk_contrato_indexador_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_indexador DROP CONSTRAINT fk_contrato_indexador_1_1;

ALTER TABLE ONLY public.contrato_pagamento_indexador
    ADD CONSTRAINT fk_contrato_indexador_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_indexador DROP CONSTRAINT fk_contrato_indexador_2_2;

ALTER TABLE ONLY public.contrato_pagamento_opcao
    ADD CONSTRAINT fk_contrato_opcao_pagamento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_opcao DROP CONSTRAINT fk_contrato_opcao_pagamento_1_1;

ALTER TABLE ONLY public.contrato_pagamento_opcao
    ADD CONSTRAINT fk_contrato_opcao_pagamento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_opcao DROP CONSTRAINT fk_contrato_opcao_pagamento_2_2;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_2_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_2_1;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_3_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_3_2;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_4_3 FOREIGN KEY (contrato_opcao_pagamento_id) REFERENCES public.contrato_pagamento_opcao(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_4_3;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_5_4 FOREIGN KEY (contrato_evento_id) REFERENCES public.contrato_pagamento_evento(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_5_4;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_6_5 FOREIGN KEY (contrato_indexador_id) REFERENCES public.contrato_pagamento_indexador(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_6_5;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_6_6 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_6_6;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_7_1 FOREIGN KEY (unidade_indexador_id) REFERENCES public.unidade_indexador(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_7_1;

ALTER TABLE ONLY public.contrato_pagamento_parcela
    ADD CONSTRAINT fk_contrato_pagamento_parcela_8_1 FOREIGN KEY (status_contrato_pagamento_id) REFERENCES public.status_contrato_pagamento(id);

ALTER TABLE ONLY public.contrato_pagamento_parcela DROP CONSTRAINT fk_contrato_pagamento_parcela_8_1;

ALTER TABLE ONLY public.contrato_pessoa
    ADD CONSTRAINT fk_contrato_pessoa_1 FOREIGN KEY (cliente_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.contrato_pessoa DROP CONSTRAINT fk_contrato_pessoa_1;

ALTER TABLE ONLY public.contrato_representante
    ADD CONSTRAINT fk_contrato_pessoa_1_5381464db893f6598a_2 FOREIGN KEY (representante_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.contrato_representante DROP CONSTRAINT fk_contrato_pessoa_1_5381464db893f6598a_2;

ALTER TABLE ONLY public.contrato_pessoa
    ADD CONSTRAINT fk_contrato_pessoa_2 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_pessoa DROP CONSTRAINT fk_contrato_pessoa_2;

ALTER TABLE ONLY public.contrato_representante
    ADD CONSTRAINT fk_contrato_pessoa_2_5381464db893f6598a_1 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_representante DROP CONSTRAINT fk_contrato_pessoa_2_5381464db893f6598a_1;

ALTER TABLE ONLY public.contrato_processo
    ADD CONSTRAINT fk_contrato_processo_1_1 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_processo DROP CONSTRAINT fk_contrato_processo_1_1;

ALTER TABLE ONLY public.contrato_processo
    ADD CONSTRAINT fk_contrato_processo_2_2 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.contrato_processo DROP CONSTRAINT fk_contrato_processo_2_2;

ALTER TABLE ONLY public.contrato_processo
    ADD CONSTRAINT fk_contrato_processo_3_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_processo DROP CONSTRAINT fk_contrato_processo_3_3;

ALTER TABLE ONLY public.contrato_processo
    ADD CONSTRAINT fk_contrato_processo_4_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato_processo DROP CONSTRAINT fk_contrato_processo_4_4;

ALTER TABLE ONLY public.contrato_repasse
    ADD CONSTRAINT fk_contrato_profissional_1_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.contrato_repasse DROP CONSTRAINT fk_contrato_profissional_1_1;

ALTER TABLE ONLY public.contrato_repasse
    ADD CONSTRAINT fk_contrato_profissional_2_2 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_repasse DROP CONSTRAINT fk_contrato_profissional_2_2;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contratos_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contratos_1;

ALTER TABLE ONLY public.contrato
    ADD CONSTRAINT fk_contratos_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.contrato DROP CONSTRAINT fk_contratos_2;

ALTER TABLE ONLY public.convidado
    ADD CONSTRAINT fk_convidado_1 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.convidado DROP CONSTRAINT fk_convidado_1;

ALTER TABLE ONLY public.convidado_compromisso
    ADD CONSTRAINT fk_convidado_1_5381464d4faed0967d_1 FOREIGN KEY (agenda_id) REFERENCES public.agenda(id);

ALTER TABLE ONLY public.convidado_compromisso DROP CONSTRAINT fk_convidado_1_5381464d4faed0967d_1;

ALTER TABLE ONLY public.convidado
    ADD CONSTRAINT fk_convidado_2 FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.convidado DROP CONSTRAINT fk_convidado_2;

ALTER TABLE ONLY public.convidado
    ADD CONSTRAINT fk_convidado_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.convidado DROP CONSTRAINT fk_convidado_3;

ALTER TABLE ONLY public.convidado_compromisso
    ADD CONSTRAINT fk_convidado_3_5381464d4faed0967d_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.convidado_compromisso DROP CONSTRAINT fk_convidado_3_5381464d4faed0967d_2;

ALTER TABLE ONLY public.convidado
    ADD CONSTRAINT fk_convidado_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.convidado DROP CONSTRAINT fk_convidado_4;

ALTER TABLE ONLY public.convidado_compromisso
    ADD CONSTRAINT fk_convidado_4_5381464d4faed0967d_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.convidado_compromisso DROP CONSTRAINT fk_convidado_4_5381464d4faed0967d_3;

ALTER TABLE ONLY public.convidado_compromisso
    ADD CONSTRAINT fk_convidado_compromisso_4_4 FOREIGN KEY (compromisso_id) REFERENCES public.compromisso(id);

ALTER TABLE ONLY public.convidado_compromisso DROP CONSTRAINT fk_convidado_compromisso_4_4;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT fk_documento_1;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT fk_documento_1_b64b15067e5d03 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT fk_documento_1_b64b15067e5d03;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_2 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT fk_documento_2;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_3 FOREIGN KEY (procedimento_id) REFERENCES public.procedimento(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT fk_documento_3;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_4 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT fk_documento_4;

ALTER TABLE ONLY public.documento
    ADD CONSTRAINT fk_documento_5 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.documento DROP CONSTRAINT fk_documento_5;

ALTER TABLE ONLY public.documento_base_contrato
    ADD CONSTRAINT fk_documento_base_contrato_2_1 FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.documento_base_contrato DROP CONSTRAINT fk_documento_base_contrato_2_1;

ALTER TABLE ONLY public.documento_base_contrato
    ADD CONSTRAINT fk_documento_base_contrato_2_2 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.documento_base_contrato DROP CONSTRAINT fk_documento_base_contrato_2_2;

ALTER TABLE ONLY public.contrato_documento
    ADD CONSTRAINT fk_documento_clone_5381464de33238bbe6_4 FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.contrato_documento DROP CONSTRAINT fk_documento_clone_5381464de33238bbe6_4;

ALTER TABLE ONLY public.envolvimento
    ADD CONSTRAINT fk_envolvimento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.envolvimento DROP CONSTRAINT fk_envolvimento_1_1;

ALTER TABLE ONLY public.envolvimento
    ADD CONSTRAINT fk_envolvimento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.envolvimento DROP CONSTRAINT fk_envolvimento_2_2;

ALTER TABLE ONLY public.envolvimento
    ADD CONSTRAINT fk_envolvimento_3_3 FOREIGN KEY (tipo_processo_id) REFERENCES public.tipo_processo(id);

ALTER TABLE ONLY public.envolvimento DROP CONSTRAINT fk_envolvimento_3_3;

ALTER TABLE ONLY public.escritorio
    ADD CONSTRAINT fk_escritorio_5 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.escritorio DROP CONSTRAINT fk_escritorio_5;

ALTER TABLE ONLY public.escritorio
    ADD CONSTRAINT fk_escritorio_6 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.escritorio DROP CONSTRAINT fk_escritorio_6;

ALTER TABLE ONLY public.especialidade
    ADD CONSTRAINT fk_especialidade_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.especialidade DROP CONSTRAINT fk_especialidade_1;

ALTER TABLE ONLY public.especialidade
    ADD CONSTRAINT fk_especialidade_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.especialidade DROP CONSTRAINT fk_especialidade_2;

ALTER TABLE ONLY public.estado
    ADD CONSTRAINT fk_estado_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.estado DROP CONSTRAINT fk_estado_1;

ALTER TABLE ONLY public.estado
    ADD CONSTRAINT fk_estado_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.estado DROP CONSTRAINT fk_estado_2;

ALTER TABLE ONLY public.estado_agenda
    ADD CONSTRAINT fk_estado_agenda_1 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.estado_agenda DROP CONSTRAINT fk_estado_agenda_1;

ALTER TABLE ONLY public.estado_agendamento
    ADD CONSTRAINT fk_estado_agendamento_1 FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.estado_agendamento DROP CONSTRAINT fk_estado_agendamento_1;

ALTER TABLE ONLY public.estado_agendamento
    ADD CONSTRAINT fk_estado_agendamento_2 FOREIGN KEY (estado_agenda_id) REFERENCES public.estado_agenda(id);

ALTER TABLE ONLY public.estado_agendamento DROP CONSTRAINT fk_estado_agendamento_2;

ALTER TABLE ONLY public.estado_agendamento
    ADD CONSTRAINT fk_estado_agendamento_3 FOREIGN KEY (system_users_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.estado_agendamento DROP CONSTRAINT fk_estado_agendamento_3;

ALTER TABLE ONLY public.etapa_palavras_chaves
    ADD CONSTRAINT fk_etapa_palavras_chaves_1_1 FOREIGN KEY (publicacao_etapa_id) REFERENCES public.publicacao_etapa(id);

ALTER TABLE ONLY public.etapa_palavras_chaves DROP CONSTRAINT fk_etapa_palavras_chaves_1_1;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_1_1 FOREIGN KEY (conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_1_1;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_2_2 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_2_2;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_3_3 FOREIGN KEY (lancamento_id) REFERENCES public.lancamento(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_3_3;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_4_4 FOREIGN KEY (categoria_conta_id) REFERENCES public.categoria_conta(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_4_4;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_5_5 FOREIGN KEY (tipo_extrato_id) REFERENCES public.tipo_extrato(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_5_5;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_6_6 FOREIGN KEY (transferencia_conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_6_6;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_7_7 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_7_7;

ALTER TABLE ONLY public.extrato
    ADD CONSTRAINT fk_extrato_8_8 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.extrato DROP CONSTRAINT fk_extrato_8_8;

ALTER TABLE ONLY public.formulario
    ADD CONSTRAINT fk_formulario_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.formulario DROP CONSTRAINT fk_formulario_1;

ALTER TABLE ONLY public.formulario
    ADD CONSTRAINT fk_formulario_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.formulario DROP CONSTRAINT fk_formulario_2;

ALTER TABLE ONLY public.foro
    ADD CONSTRAINT fk_foro_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.foro DROP CONSTRAINT fk_foro_1_1;

ALTER TABLE ONLY public.vara
    ADD CONSTRAINT fk_foro_1_5381465b926567fd57_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.vara DROP CONSTRAINT fk_foro_1_5381465b926567fd57_1;

ALTER TABLE ONLY public.orgao
    ADD CONSTRAINT fk_foro_1_5381465b926567fd57_5381465ba3bcbf2346_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.orgao DROP CONSTRAINT fk_foro_1_5381465b926567fd57_5381465ba3bcbf2346_1;

ALTER TABLE ONLY public.foro
    ADD CONSTRAINT fk_foro_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.foro DROP CONSTRAINT fk_foro_2_2;

ALTER TABLE ONLY public.vara
    ADD CONSTRAINT fk_foro_2_5381465b926567fd57_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.vara DROP CONSTRAINT fk_foro_2_5381465b926567fd57_2;

ALTER TABLE ONLY public.orgao
    ADD CONSTRAINT fk_foro_2_5381465b926567fd57_5381465ba3bcbf2346_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.orgao DROP CONSTRAINT fk_foro_2_5381465b926567fd57_5381465ba3bcbf2346_2;

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT fk_grupo_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.grupo DROP CONSTRAINT fk_grupo_1;

ALTER TABLE ONLY public.grupo
    ADD CONSTRAINT fk_grupo_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.grupo DROP CONSTRAINT fk_grupo_2;

ALTER TABLE ONLY public.jornal
    ADD CONSTRAINT fk_jornal_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.jornal DROP CONSTRAINT fk_jornal_1_1;

ALTER TABLE ONLY public.jornal
    ADD CONSTRAINT fk_jornal_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.jornal DROP CONSTRAINT fk_jornal_2_2;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT fk_lancamento_1 FOREIGN KEY (conta_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT fk_lancamento_1;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT fk_lancamento_2 FOREIGN KEY (tipo_pagamento_id) REFERENCES public.tipo_pagamento(id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT fk_lancamento_2;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT fk_lancamento_3_1 FOREIGN KEY (cheque_banco_id) REFERENCES public.banco(id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT fk_lancamento_3_1;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT fk_lancamento_4_1 FOREIGN KEY (extrato_id) REFERENCES public.extrato(id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT fk_lancamento_4_1;

ALTER TABLE ONLY public.lancamento
    ADD CONSTRAINT fk_lancamento_5_1 FOREIGN KEY (contrato_parcela_id) REFERENCES public.contrato_pagamento_parcela(id);

ALTER TABLE ONLY public.lancamento DROP CONSTRAINT fk_lancamento_5_1;

ALTER TABLE ONLY public.lancamento_profissional
    ADD CONSTRAINT fk_lancamento_profissional_1_1 FOREIGN KEY (lancamento_id) REFERENCES public.lancamento(id);

ALTER TABLE ONLY public.lancamento_profissional DROP CONSTRAINT fk_lancamento_profissional_1_1;

ALTER TABLE ONLY public.lancamento_profissional
    ADD CONSTRAINT fk_lancamento_profissional_2_2 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.lancamento_profissional DROP CONSTRAINT fk_lancamento_profissional_2_2;

ALTER TABLE ONLY public.lancamento_profissional_ajuste
    ADD CONSTRAINT fk_lancamento_profissional_ajuste_1_1 FOREIGN KEY (lancamento_profissional_id) REFERENCES public.lancamento_profissional(id);

ALTER TABLE ONLY public.lancamento_profissional_ajuste DROP CONSTRAINT fk_lancamento_profissional_ajuste_1_1;

ALTER TABLE ONLY public.log_crontab
    ADD CONSTRAINT fk_log_crontab_1_1 FOREIGN KEY (system_unit_id) REFERENCES public.system_unit(id);

ALTER TABLE ONLY public.log_crontab DROP CONSTRAINT fk_log_crontab_1_1;

ALTER TABLE ONLY public.material
    ADD CONSTRAINT fk_material_1 FOREIGN KEY (unidade_medida_id) REFERENCES public.unidade_medida(id);

ALTER TABLE ONLY public.material DROP CONSTRAINT fk_material_1;

ALTER TABLE ONLY public.mensagem_acao
    ADD CONSTRAINT fk_mensagem_acao_1 FOREIGN KEY (mensagem_id) REFERENCES public.mensagem(id);

ALTER TABLE ONLY public.mensagem_acao DROP CONSTRAINT fk_mensagem_acao_1;

ALTER TABLE ONLY public.mensagem
    ADD CONSTRAINT fk_message_1 FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id);

ALTER TABLE ONLY public.mensagem DROP CONSTRAINT fk_message_1;

ALTER TABLE ONLY public.mensagem
    ADD CONSTRAINT fk_message_2 FOREIGN KEY (template_escritorio_id) REFERENCES public.template_escritorio(id);

ALTER TABLE ONLY public.mensagem DROP CONSTRAINT fk_message_2;

ALTER TABLE ONLY public.mensagem
    ADD CONSTRAINT fk_message_3 FOREIGN KEY (system_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.mensagem DROP CONSTRAINT fk_message_3;

ALTER TABLE ONLY public.modelo_documento
    ADD CONSTRAINT fk_modelo_documento_3_1 FOREIGN KEY (tipo_modelo_documento_id) REFERENCES public.tipo_modelo_documento(id);

ALTER TABLE ONLY public.modelo_documento DROP CONSTRAINT fk_modelo_documento_3_1;

ALTER TABLE ONLY public.modelo_documento_misto
    ADD CONSTRAINT fk_modelo_documento_misto_1_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_documento_misto DROP CONSTRAINT fk_modelo_documento_misto_1_1;

ALTER TABLE ONLY public.modelo_documento_pf
    ADD CONSTRAINT fk_modelo_documento_pf_1_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_documento_pf DROP CONSTRAINT fk_modelo_documento_pf_1_1;

ALTER TABLE ONLY public.modelo_documento_pfrep
    ADD CONSTRAINT fk_modelo_documento_pfrep_1_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_documento_pfrep DROP CONSTRAINT fk_modelo_documento_pfrep_1_1;

ALTER TABLE ONLY public.modelo_documento_pj
    ADD CONSTRAINT fk_modelo_documento_pj_1_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_documento_pj DROP CONSTRAINT fk_modelo_documento_pj_1_1;

ALTER TABLE ONLY public.movimentacao
    ADD CONSTRAINT fk_movimentacao_1 FOREIGN KEY (material_id) REFERENCES public.material(id);

ALTER TABLE ONLY public.movimentacao DROP CONSTRAINT fk_movimentacao_1;

ALTER TABLE ONLY public.movimentacao
    ADD CONSTRAINT fk_movimentacao_2 FOREIGN KEY (system_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.movimentacao DROP CONSTRAINT fk_movimentacao_2;

ALTER TABLE ONLY public.padrao_atend_modelo_doc
    ADD CONSTRAINT fk_new_table_95_1_1 FOREIGN KEY (tipo_padrao_doc_atendimento_id) REFERENCES public.padrao_atendimento_documento(id);

ALTER TABLE ONLY public.padrao_atend_modelo_doc DROP CONSTRAINT fk_new_table_95_1_1;

ALTER TABLE ONLY public.padrao_atend_modelo_doc
    ADD CONSTRAINT fk_new_table_95_2_2 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.padrao_atend_modelo_doc DROP CONSTRAINT fk_new_table_95_2_2;

ALTER TABLE ONLY public.parceiro
    ADD CONSTRAINT fk_paceiro_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.parceiro DROP CONSTRAINT fk_paceiro_1;

ALTER TABLE ONLY public.parceiro
    ADD CONSTRAINT fk_paceiro_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.parceiro DROP CONSTRAINT fk_paceiro_2;

ALTER TABLE ONLY public.padrao_atendimento_documento
    ADD CONSTRAINT fk_padrao_atendimento_documento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.padrao_atendimento_documento DROP CONSTRAINT fk_padrao_atendimento_documento_1_1;

ALTER TABLE ONLY public.padrao_atendimento_documento
    ADD CONSTRAINT fk_padrao_atendimento_documento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.padrao_atendimento_documento DROP CONSTRAINT fk_padrao_atendimento_documento_2_2;

ALTER TABLE ONLY public.parceiro
    ADD CONSTRAINT fk_parceiro_3_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.parceiro DROP CONSTRAINT fk_parceiro_3_1;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_1 FOREIGN KEY (system_users_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_1;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_2 FOREIGN KEY (tipo_pessoa_id) REFERENCES public.tipo_pessoa(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_2;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_3;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_4;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_5 FOREIGN KEY (sexo_id) REFERENCES public.sexo(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_5;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_6 FOREIGN KEY (nacionalidade_id) REFERENCES public.nacionalidade(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_6;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_7 FOREIGN KEY (estado_civil_id) REFERENCES public.estado_civil(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_7;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_8 FOREIGN KEY (situacao_profissional_id) REFERENCES public.situacao_profissional(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_8;

ALTER TABLE ONLY public.pessoa
    ADD CONSTRAINT fk_pessoa_9 FOREIGN KEY (tipo_profissional_id) REFERENCES public.tipo_profissional(id);

ALTER TABLE ONLY public.pessoa DROP CONSTRAINT fk_pessoa_9;

ALTER TABLE ONLY public.pessoa_contato
    ADD CONSTRAINT fk_pessoa_contato_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_contato DROP CONSTRAINT fk_pessoa_contato_1;

ALTER TABLE ONLY public.pessoa_contato
    ADD CONSTRAINT fk_pessoa_contato_representante FOREIGN KEY (representante_id) REFERENCES public.pessoa(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.pessoa_contato DROP CONSTRAINT fk_pessoa_contato_representante;

ALTER TABLE ONLY public.pessoa_endereco
    ADD CONSTRAINT fk_pessoa_endereco_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_endereco DROP CONSTRAINT fk_pessoa_endereco_1;

ALTER TABLE ONLY public.pessoa_endereco
    ADD CONSTRAINT fk_pessoa_endereco_2 FOREIGN KEY (cidade_id) REFERENCES public.cidade(id);

ALTER TABLE ONLY public.pessoa_endereco DROP CONSTRAINT fk_pessoa_endereco_2;

ALTER TABLE ONLY public.pessoa_especialidade
    ADD CONSTRAINT fk_pessoa_especialidade_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_especialidade DROP CONSTRAINT fk_pessoa_especialidade_1;

ALTER TABLE ONLY public.pessoa_especialidade
    ADD CONSTRAINT fk_pessoa_especialidade_2 FOREIGN KEY (especialidade_id) REFERENCES public.especialidade(id);

ALTER TABLE ONLY public.pessoa_especialidade DROP CONSTRAINT fk_pessoa_especialidade_2;

ALTER TABLE ONLY public.pessoa_grupo
    ADD CONSTRAINT fk_pessoa_grupo_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_grupo DROP CONSTRAINT fk_pessoa_grupo_1;

ALTER TABLE ONLY public.pessoa_grupo
    ADD CONSTRAINT fk_pessoa_grupo_2 FOREIGN KEY (grupo_id) REFERENCES public.grupo(id);

ALTER TABLE ONLY public.pessoa_grupo DROP CONSTRAINT fk_pessoa_grupo_2;

ALTER TABLE ONLY public.pessoa_representantes_legais
    ADD CONSTRAINT fk_pessoa_representantes_legais_1 FOREIGN KEY (pessoa_juridica_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_representantes_legais DROP CONSTRAINT fk_pessoa_representantes_legais_1;

ALTER TABLE ONLY public.pessoa_representantes_legais
    ADD CONSTRAINT fk_pessoa_representantes_legais_2 FOREIGN KEY (representante_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.pessoa_representantes_legais DROP CONSTRAINT fk_pessoa_representantes_legais_2;

ALTER TABLE ONLY public.preferencia_sistema
    ADD CONSTRAINT fk_preferencia_sistema_1_1 FOREIGN KEY (system_users_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.preferencia_sistema DROP CONSTRAINT fk_preferencia_sistema_1_1;

ALTER TABLE ONLY public.procedimento
    ADD CONSTRAINT fk_procedimento_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.procedimento DROP CONSTRAINT fk_procedimento_1;

ALTER TABLE ONLY public.procedimento
    ADD CONSTRAINT fk_procedimento_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.procedimento DROP CONSTRAINT fk_procedimento_2;

ALTER TABLE ONLY public.procedimento_preco
    ADD CONSTRAINT fk_procedimento_preco_1 FOREIGN KEY (procedimento_id) REFERENCES public.procedimento(id);

ALTER TABLE ONLY public.procedimento_preco DROP CONSTRAINT fk_procedimento_preco_1;

ALTER TABLE ONLY public.procedimento_preco
    ADD CONSTRAINT fk_procedimento_preco_2 FOREIGN KEY (parceiro_id) REFERENCES public.parceiro(id);

ALTER TABLE ONLY public.procedimento_preco DROP CONSTRAINT fk_procedimento_preco_2;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_10_1 FOREIGN KEY (status_processual_id) REFERENCES public.status_processual(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_10_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_11_1 FOREIGN KEY (vara_id) REFERENCES public.vara(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_11_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_12_1 FOREIGN KEY (orgao_id) REFERENCES public.orgao(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_12_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_13_1 FOREIGN KEY (envolvimento_id) REFERENCES public.envolvimento(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_13_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_2_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_2_2;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_3_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_3_3;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_4_1 FOREIGN KEY (tipo_processo_id) REFERENCES public.tipo_processo(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_4_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_5_1 FOREIGN KEY (tribunal_id) REFERENCES public.tribunal(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_5_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_6_1 FOREIGN KEY (foro_id) REFERENCES public.foro(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_6_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_8_1 FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_8_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_9_1 FOREIGN KEY (responsavel_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_9_1;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_comarca_id FOREIGN KEY (comarca_id) REFERENCES public.comarca(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_comarca_id;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT fk_processo_conversao_user_id FOREIGN KEY (conversao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT fk_processo_conversao_user_id;

ALTER TABLE ONLY public.processo_publicacoes
    ADD CONSTRAINT fk_processo_publicacoes_1_1 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.processo_publicacoes DROP CONSTRAINT fk_processo_publicacoes_1_1;

ALTER TABLE ONLY public.processo_publicacoes
    ADD CONSTRAINT fk_processo_publicacoes_2_2 FOREIGN KEY (publicacao_id) REFERENCES public.publicacao(id);

ALTER TABLE ONLY public.processo_publicacoes DROP CONSTRAINT fk_processo_publicacoes_2_2;

ALTER TABLE ONLY public.processo_publicacoes
    ADD CONSTRAINT fk_processo_publicacoes_3_1 FOREIGN KEY (publicacao_etapa_id) REFERENCES public.publicacao_etapa(id);

ALTER TABLE ONLY public.processo_publicacoes DROP CONSTRAINT fk_processo_publicacoes_3_1;

ALTER TABLE ONLY public.processo_vinculo
    ADD CONSTRAINT fk_processo_vinculo_1_1 FOREIGN KEY (processo_principal_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.processo_vinculo DROP CONSTRAINT fk_processo_vinculo_1_1;

ALTER TABLE ONLY public.processo_vinculo
    ADD CONSTRAINT fk_processo_vinculo_2_1 FOREIGN KEY (processo_incidente_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.processo_vinculo DROP CONSTRAINT fk_processo_vinculo_2_1;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT fk_publicacao_5_1 FOREIGN KEY (publicacao_etapa_id) REFERENCES public.publicacao_etapa(id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT fk_publicacao_5_1;

ALTER TABLE ONLY public.publicacao_movimentacao
    ADD CONSTRAINT fk_publicacao_movimentacao_1_1 FOREIGN KEY (publicacao_id) REFERENCES public.publicacao(id);

ALTER TABLE ONLY public.publicacao_movimentacao DROP CONSTRAINT fk_publicacao_movimentacao_1_1;

ALTER TABLE ONLY public.publicacao_movimentacao
    ADD CONSTRAINT fk_publicacao_movimentacao_2_2 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.publicacao_movimentacao DROP CONSTRAINT fk_publicacao_movimentacao_2_2;

ALTER TABLE ONLY public.publicacao_movimentacao
    ADD CONSTRAINT fk_publicacao_movimentacao_3_3 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.publicacao_movimentacao DROP CONSTRAINT fk_publicacao_movimentacao_3_3;

ALTER TABLE ONLY public.publicacao_movimentacao
    ADD CONSTRAINT fk_publicacao_movimentacao_4_4 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.publicacao_movimentacao DROP CONSTRAINT fk_publicacao_movimentacao_4_4;

ALTER TABLE ONLY public.publicacao_profissional
    ADD CONSTRAINT fk_publicacao_profissional_1_1 FOREIGN KEY (publicacao_id) REFERENCES public.publicacao(id);

ALTER TABLE ONLY public.publicacao_profissional DROP CONSTRAINT fk_publicacao_profissional_1_1;

ALTER TABLE ONLY public.publicacao_profissional
    ADD CONSTRAINT fk_publicacao_profissional_2_2 FOREIGN KEY (profissional_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.publicacao_profissional DROP CONSTRAINT fk_publicacao_profissional_2_2;

ALTER TABLE ONLY public.publicacao_sugestao_prazo
    ADD CONSTRAINT fk_publicacao_sugestao_prazo_1_1 FOREIGN KEY (publicacao_id) REFERENCES public.publicacao(id);

ALTER TABLE ONLY public.publicacao_sugestao_prazo DROP CONSTRAINT fk_publicacao_sugestao_prazo_1_1;

ALTER TABLE ONLY public.publicacao_sugestao_prazo
    ADD CONSTRAINT fk_publicacao_sugestao_prazo_2_2 FOREIGN KEY (config_busca_prazo_id) REFERENCES public.config_busca_prazo(id);

ALTER TABLE ONLY public.publicacao_sugestao_prazo DROP CONSTRAINT fk_publicacao_sugestao_prazo_2_2;

ALTER TABLE ONLY public.publicacao_sugestao_prazo
    ADD CONSTRAINT fk_publicacao_sugestao_prazo_3_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.publicacao_sugestao_prazo DROP CONSTRAINT fk_publicacao_sugestao_prazo_3_3;

ALTER TABLE ONLY public.publicacao_sugestao_prazo
    ADD CONSTRAINT fk_publicacao_sugestao_prazo_4_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.publicacao_sugestao_prazo DROP CONSTRAINT fk_publicacao_sugestao_prazo_4_4;

ALTER TABLE ONLY public.questao
    ADD CONSTRAINT fk_questao_1 FOREIGN KEY (formulario_id) REFERENCES public.formulario(id);

ALTER TABLE ONLY public.questao DROP CONSTRAINT fk_questao_1;

ALTER TABLE ONLY public.requisicao_pagamento
    ADD CONSTRAINT fk_requisicao_pagamento_1_1 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.requisicao_pagamento DROP CONSTRAINT fk_requisicao_pagamento_1_1;

ALTER TABLE ONLY public.requisicao_pagamento
    ADD CONSTRAINT fk_requisicao_pagamento_2_2 FOREIGN KEY (tipos_requisicao_pagamento_id) REFERENCES public.tipos_requisicao_pagamento(id);

ALTER TABLE ONLY public.requisicao_pagamento DROP CONSTRAINT fk_requisicao_pagamento_2_2;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT fk_requisicao_pagamento_cliente_1_1 FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT fk_requisicao_pagamento_cliente_1_1;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT fk_requisicao_pagamento_cliente_2_2 FOREIGN KEY (entidade_devedora_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT fk_requisicao_pagamento_cliente_2_2;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT fk_requisicao_pagamento_cliente_3_3 FOREIGN KEY (requisicao_pagamento_id) REFERENCES public.requisicao_pagamento(id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT fk_requisicao_pagamento_cliente_3_3;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT fk_requisicao_pagamento_cliente_4_1 FOREIGN KEY (status_requisicao_pagamento_id) REFERENCES public.status_requisicao_pagamento(id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT fk_requisicao_pagamento_cliente_4_1;

ALTER TABLE ONLY public.requisicao_pagamento_etapa2
    ADD CONSTRAINT fk_requisicao_pagamento_etapa2_1_1 FOREIGN KEY (processo_filho_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa2 DROP CONSTRAINT fk_requisicao_pagamento_etapa2_1_1;

ALTER TABLE ONLY public.requisicao_pagamento_etapa2
    ADD CONSTRAINT fk_requisicao_pagamento_etapa2_2_2 FOREIGN KEY (requisicao_pagamento_cliente_id) REFERENCES public.requisicao_pagamento_cliente(id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa2 DROP CONSTRAINT fk_requisicao_pagamento_etapa2_2_2;

ALTER TABLE ONLY public.requisicao_pagamento_etapa3
    ADD CONSTRAINT fk_requisicao_pagamento_etapa3_1_1 FOREIGN KEY (requisicao_pagamento_cliente_id) REFERENCES public.requisicao_pagamento_cliente(id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa3 DROP CONSTRAINT fk_requisicao_pagamento_etapa3_1_1;

ALTER TABLE ONLY public.requisicao_pagamento_etapa3
    ADD CONSTRAINT fk_requisicao_pagamento_etapa3_2_2 FOREIGN KEY (processo_filho_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.requisicao_pagamento_etapa3 DROP CONSTRAINT fk_requisicao_pagamento_etapa3_2_2;

ALTER TABLE ONLY public.resposta_formulario
    ADD CONSTRAINT fk_resposta_formulario_1 FOREIGN KEY (formulario_id) REFERENCES public.formulario(id);

ALTER TABLE ONLY public.resposta_formulario DROP CONSTRAINT fk_resposta_formulario_1;

ALTER TABLE ONLY public.resposta_formulario
    ADD CONSTRAINT fk_resposta_formulario_2 FOREIGN KEY (atendimento_id) REFERENCES public.atendimento(id);

ALTER TABLE ONLY public.resposta_formulario DROP CONSTRAINT fk_resposta_formulario_2;

ALTER TABLE ONLY public.resposta_formulario
    ADD CONSTRAINT fk_resposta_formulario_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.resposta_formulario DROP CONSTRAINT fk_resposta_formulario_3;

ALTER TABLE ONLY public.resposta_formulario
    ADD CONSTRAINT fk_resposta_formulario_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.resposta_formulario DROP CONSTRAINT fk_resposta_formulario_4;

ALTER TABLE ONLY public.status_processual
    ADD CONSTRAINT fk_status_processual_3_3 FOREIGN KEY (tipo_processo_id) REFERENCES public.tipo_processo(id);

ALTER TABLE ONLY public.status_processual DROP CONSTRAINT fk_status_processual_3_3;

ALTER TABLE ONLY public.tarefa_status
    ADD CONSTRAINT fk_status_tarefa_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_status DROP CONSTRAINT fk_status_tarefa_1_1;

ALTER TABLE ONLY public.tarefa_status
    ADD CONSTRAINT fk_status_tarefa_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_status DROP CONSTRAINT fk_status_tarefa_2_2;

ALTER TABLE ONLY public.tarefa_vinculo
    ADD CONSTRAINT fk_subtarefa_3_1 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_vinculo DROP CONSTRAINT fk_subtarefa_3_1;

ALTER TABLE ONLY public.tarefa_vinculo
    ADD CONSTRAINT fk_subtarefa_3_3 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_vinculo DROP CONSTRAINT fk_subtarefa_3_3;

ALTER TABLE ONLY public.tarefa_vinculo
    ADD CONSTRAINT fk_subtarefa_4_2 FOREIGN KEY (subtarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_vinculo DROP CONSTRAINT fk_subtarefa_4_2;

ALTER TABLE ONLY public.tarefa_vinculo
    ADD CONSTRAINT fk_subtarefa_5_4 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_vinculo DROP CONSTRAINT fk_subtarefa_5_4;

ALTER TABLE ONLY public.system_group_program
    ADD CONSTRAINT fk_system_group_program_1 FOREIGN KEY (system_program_id) REFERENCES public.system_program(id);

ALTER TABLE ONLY public.system_group_program DROP CONSTRAINT fk_system_group_program_1;

ALTER TABLE ONLY public.system_group_program
    ADD CONSTRAINT fk_system_group_program_2 FOREIGN KEY (system_group_id) REFERENCES public.system_group(id);

ALTER TABLE ONLY public.system_group_program DROP CONSTRAINT fk_system_group_program_2;

ALTER TABLE ONLY public.system_users
    ADD CONSTRAINT fk_system_user_1 FOREIGN KEY (system_unit_id) REFERENCES public.system_unit(id);

ALTER TABLE ONLY public.system_users DROP CONSTRAINT fk_system_user_1;

ALTER TABLE ONLY public.system_users
    ADD CONSTRAINT fk_system_user_2 FOREIGN KEY (frontpage_id) REFERENCES public.system_program(id);

ALTER TABLE ONLY public.system_users DROP CONSTRAINT fk_system_user_2;

ALTER TABLE ONLY public.system_user_group
    ADD CONSTRAINT fk_system_user_group_1 FOREIGN KEY (system_group_id) REFERENCES public.system_group(id);

ALTER TABLE ONLY public.system_user_group DROP CONSTRAINT fk_system_user_group_1;

ALTER TABLE ONLY public.system_user_group
    ADD CONSTRAINT fk_system_user_group_2 FOREIGN KEY (system_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.system_user_group DROP CONSTRAINT fk_system_user_group_2;

ALTER TABLE ONLY public.system_user_program
    ADD CONSTRAINT fk_system_user_program_1 FOREIGN KEY (system_program_id) REFERENCES public.system_program(id);

ALTER TABLE ONLY public.system_user_program DROP CONSTRAINT fk_system_user_program_1;

ALTER TABLE ONLY public.system_user_program
    ADD CONSTRAINT fk_system_user_program_2 FOREIGN KEY (system_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.system_user_program DROP CONSTRAINT fk_system_user_program_2;

ALTER TABLE ONLY public.system_user_unit
    ADD CONSTRAINT fk_system_user_unit_1 FOREIGN KEY (system_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.system_user_unit DROP CONSTRAINT fk_system_user_unit_1;

ALTER TABLE ONLY public.system_user_unit
    ADD CONSTRAINT fk_system_user_unit_2 FOREIGN KEY (system_unit_id) REFERENCES public.system_unit(id);

ALTER TABLE ONLY public.system_user_unit DROP CONSTRAINT fk_system_user_unit_2;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_2_1 FOREIGN KEY (publicacao_id) REFERENCES public.publicacao(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_2_1;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_2_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_2_2;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_3_1 FOREIGN KEY (usuario_destinatario_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_3_1;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_3_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_3_3;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_4_1 FOREIGN KEY (tarefa_status_id) REFERENCES public.tarefa_status(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_4_1;

ALTER TABLE ONLY public.tarefa
    ADD CONSTRAINT fk_tarefa_6_1 FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.tarefa DROP CONSTRAINT fk_tarefa_6_1;

ALTER TABLE ONLY public.tarefa_cliente
    ADD CONSTRAINT fk_tarefa_cliente_1_1 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_cliente DROP CONSTRAINT fk_tarefa_cliente_1_1;

ALTER TABLE ONLY public.tarefa_cliente
    ADD CONSTRAINT fk_tarefa_cliente_2_2 FOREIGN KEY (cliente_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.tarefa_cliente DROP CONSTRAINT fk_tarefa_cliente_2_2;

ALTER TABLE ONLY public.tarefa_comentario
    ADD CONSTRAINT fk_tarefa_comentario_1_1 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_comentario DROP CONSTRAINT fk_tarefa_comentario_1_1;

ALTER TABLE ONLY public.tarefa_comentario
    ADD CONSTRAINT fk_tarefa_comentario_2_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_comentario DROP CONSTRAINT fk_tarefa_comentario_2_2;

ALTER TABLE ONLY public.tarefa_comentario
    ADD CONSTRAINT fk_tarefa_comentario_3_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_comentario DROP CONSTRAINT fk_tarefa_comentario_3_3;

ALTER TABLE ONLY public.tarefa_configuracao
    ADD CONSTRAINT fk_tarefa_configuracao_1_1 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_configuracao DROP CONSTRAINT fk_tarefa_configuracao_1_1;

ALTER TABLE ONLY public.tarefa_configuracao
    ADD CONSTRAINT fk_tarefa_configuracao_2_2 FOREIGN KEY (status_inicial_id) REFERENCES public.tarefa_status(id);

ALTER TABLE ONLY public.tarefa_configuracao DROP CONSTRAINT fk_tarefa_configuracao_2_2;

ALTER TABLE ONLY public.tarefa_configuracao
    ADD CONSTRAINT fk_tarefa_configuracao_3_3 FOREIGN KEY (status_final_id) REFERENCES public.tarefa_status(id);

ALTER TABLE ONLY public.tarefa_configuracao DROP CONSTRAINT fk_tarefa_configuracao_3_3;

ALTER TABLE ONLY public.tarefa_configuracao
    ADD CONSTRAINT fk_tarefa_configuracao_4_1 FOREIGN KEY (status_cancelado_id) REFERENCES public.tarefa_status(id);

ALTER TABLE ONLY public.tarefa_configuracao DROP CONSTRAINT fk_tarefa_configuracao_4_1;

ALTER TABLE ONLY public.tarefa_horas_trabalhadas
    ADD CONSTRAINT fk_tarefa_horas_trabalhadas_1_1 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_horas_trabalhadas DROP CONSTRAINT fk_tarefa_horas_trabalhadas_1_1;

ALTER TABLE ONLY public.tarefa_horas_trabalhadas
    ADD CONSTRAINT fk_tarefa_horas_trabalhadas_2_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_horas_trabalhadas DROP CONSTRAINT fk_tarefa_horas_trabalhadas_2_2;

ALTER TABLE ONLY public.tarefa_movimentacao
    ADD CONSTRAINT fk_tarefa_movimentacao_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_movimentacao DROP CONSTRAINT fk_tarefa_movimentacao_1_1;

ALTER TABLE ONLY public.tarefa_movimentacao
    ADD CONSTRAINT fk_tarefa_movimentacao_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_movimentacao DROP CONSTRAINT fk_tarefa_movimentacao_2_2;

ALTER TABLE ONLY public.tarefa_movimentacao
    ADD CONSTRAINT fk_tarefa_movimentacao_3_3 FOREIGN KEY (tarefa_id) REFERENCES public.tarefa(id);

ALTER TABLE ONLY public.tarefa_movimentacao DROP CONSTRAINT fk_tarefa_movimentacao_3_3;

ALTER TABLE ONLY public.tarefa_usuario_master
    ADD CONSTRAINT fk_tarefa_usuario_master_1_1 FOREIGN KEY (usuario_master_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tarefa_usuario_master DROP CONSTRAINT fk_tarefa_usuario_master_1_1;

ALTER TABLE ONLY public.tarefa_usuario_master
    ADD CONSTRAINT fk_tarefa_usuario_master_2_2 FOREIGN KEY (tarefa_configuracao_id) REFERENCES public.tarefa_configuracao(id);

ALTER TABLE ONLY public.tarefa_usuario_master DROP CONSTRAINT fk_tarefa_usuario_master_2_2;

ALTER TABLE ONLY public.template_acao
    ADD CONSTRAINT fk_template_acao_1 FOREIGN KEY (template_escritorio_id) REFERENCES public.template_escritorio(id);

ALTER TABLE ONLY public.template_acao DROP CONSTRAINT fk_template_acao_1;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT fk_template_clinica_1 FOREIGN KEY (escritorio_id) REFERENCES public.escritorio(id);

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT fk_template_clinica_1;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT fk_template_escritorio_2 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT fk_template_escritorio_2;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT fk_template_escritorio_3 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT fk_template_escritorio_3;

ALTER TABLE ONLY public.tipo_andamento
    ADD CONSTRAINT fk_tipo_andamento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_andamento DROP CONSTRAINT fk_tipo_andamento_1_1;

ALTER TABLE ONLY public.tipo_andamento
    ADD CONSTRAINT fk_tipo_andamento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_andamento DROP CONSTRAINT fk_tipo_andamento_2_2;

ALTER TABLE ONLY public.tipo_conta
    ADD CONSTRAINT fk_tipo_conta_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_conta DROP CONSTRAINT fk_tipo_conta_1;

ALTER TABLE ONLY public.tipo_compromisso
    ADD CONSTRAINT fk_tipo_conta_1_b64b150680ba5d FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_compromisso DROP CONSTRAINT fk_tipo_conta_1_b64b150680ba5d;

ALTER TABLE ONLY public.tipo_conta
    ADD CONSTRAINT fk_tipo_conta_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_conta DROP CONSTRAINT fk_tipo_conta_2;

ALTER TABLE ONLY public.tipo_compromisso
    ADD CONSTRAINT fk_tipo_conta_2_b64b150680ba5d FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_compromisso DROP CONSTRAINT fk_tipo_conta_2_b64b150680ba5d;

ALTER TABLE ONLY public.area
    ADD CONSTRAINT fk_tipo_contrato_1_53814656486e5de481_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.area DROP CONSTRAINT fk_tipo_contrato_1_53814656486e5de481_1;

ALTER TABLE ONLY public.area
    ADD CONSTRAINT fk_tipo_contrato_2_53814656486e5de481_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.area DROP CONSTRAINT fk_tipo_contrato_2_53814656486e5de481_2;

ALTER TABLE ONLY public.modelo_doc_aplicacao
    ADD CONSTRAINT fk_tipo_doc_aplicacao_1_1 FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_doc_aplicacao DROP CONSTRAINT fk_tipo_doc_aplicacao_1_1;

ALTER TABLE ONLY public.modelo_documento
    ADD CONSTRAINT fk_tipo_documento_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.modelo_documento DROP CONSTRAINT fk_tipo_documento_1;

ALTER TABLE ONLY public.modelo_documento
    ADD CONSTRAINT fk_tipo_documento_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.modelo_documento DROP CONSTRAINT fk_tipo_documento_2;

ALTER TABLE ONLY public.tipo_documento_financeiro
    ADD CONSTRAINT fk_tipo_documento_financeiro_3 FOREIGN KEY (tipo_conta_id) REFERENCES public.tipo_conta(id);

ALTER TABLE ONLY public.tipo_documento_financeiro DROP CONSTRAINT fk_tipo_documento_financeiro_3;

ALTER TABLE ONLY public.tipo_documento_financeiro
    ADD CONSTRAINT fk_tipo_documento_financeiro_4_1 FOREIGN KEY (padrao_id) REFERENCES public.tipo_doc_financeiro_padrao(id);

ALTER TABLE ONLY public.tipo_documento_financeiro DROP CONSTRAINT fk_tipo_documento_financeiro_4_1;

ALTER TABLE ONLY public.tipo_modelo_documento
    ADD CONSTRAINT fk_tipo_modelo_documento_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_modelo_documento DROP CONSTRAINT fk_tipo_modelo_documento_1_1;

ALTER TABLE ONLY public.tipo_modelo_documento
    ADD CONSTRAINT fk_tipo_modelo_documento_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_modelo_documento DROP CONSTRAINT fk_tipo_modelo_documento_2_2;

ALTER TABLE ONLY public.tipo_pagamento
    ADD CONSTRAINT fk_tipo_pagamento_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_pagamento DROP CONSTRAINT fk_tipo_pagamento_1;

ALTER TABLE ONLY public.tipo_pagamento
    ADD CONSTRAINT fk_tipo_pagamento_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_pagamento DROP CONSTRAINT fk_tipo_pagamento_2;

ALTER TABLE ONLY public.tipo_prazo
    ADD CONSTRAINT fk_tipo_prazo_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_prazo DROP CONSTRAINT fk_tipo_prazo_1_1;

ALTER TABLE ONLY public.tipo_prazo
    ADD CONSTRAINT fk_tipo_prazo_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_prazo DROP CONSTRAINT fk_tipo_prazo_2_2;

ALTER TABLE ONLY public.tipo_profissional
    ADD CONSTRAINT fk_tipo_profissional_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_profissional DROP CONSTRAINT fk_tipo_profissional_1;

ALTER TABLE ONLY public.tipo_profissional
    ADD CONSTRAINT fk_tipo_profissional_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tipo_profissional DROP CONSTRAINT fk_tipo_profissional_2;

ALTER TABLE ONLY public.tribunal
    ADD CONSTRAINT fk_tribunal_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tribunal DROP CONSTRAINT fk_tribunal_1_1;

ALTER TABLE ONLY public.status_processual
    ADD CONSTRAINT fk_tribunal_1_5381465b926127fd4c_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.status_processual DROP CONSTRAINT fk_tribunal_1_5381465b926127fd4c_1;

ALTER TABLE ONLY public.tribunal
    ADD CONSTRAINT fk_tribunal_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.tribunal DROP CONSTRAINT fk_tribunal_2_2;

ALTER TABLE ONLY public.status_processual
    ADD CONSTRAINT fk_tribunal_2_5381465b926127fd4c_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.status_processual DROP CONSTRAINT fk_tribunal_2_5381465b926127fd4c_2;

ALTER TABLE ONLY public.unidade_indexador
    ADD CONSTRAINT fk_unidade_indexador_1_1 FOREIGN KEY (criacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.unidade_indexador DROP CONSTRAINT fk_unidade_indexador_1_1;

ALTER TABLE ONLY public.unidade_indexador
    ADD CONSTRAINT fk_unidade_indexador_2_2 FOREIGN KEY (modificacao_user_id) REFERENCES public.system_users(id);

ALTER TABLE ONLY public.unidade_indexador DROP CONSTRAINT fk_unidade_indexador_2_2;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_conta_pagar_id_fkey FOREIGN KEY (conta_pagar_id) REFERENCES public.conta(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_conta_pagar_id_fkey;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_conta_receber_id_fkey FOREIGN KEY (conta_receber_id) REFERENCES public.conta(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_conta_receber_id_fkey;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_lancamento_pagar_id_fkey FOREIGN KEY (lancamento_pagar_id) REFERENCES public.lancamento(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_lancamento_pagar_id_fkey;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_lancamento_receber_id_fkey FOREIGN KEY (lancamento_receber_id) REFERENCES public.lancamento(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_lancamento_receber_id_fkey;

ALTER TABLE ONLY public.levantamento_conta_cliente
    ADD CONSTRAINT levantamento_conta_cliente_levantamento_financeiro_id_fkey FOREIGN KEY (levantamento_financeiro_id) REFERENCES public.levantamento_financeiro(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.levantamento_conta_cliente DROP CONSTRAINT levantamento_conta_cliente_levantamento_financeiro_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_beneficiario_credito_id_fkey FOREIGN KEY (beneficiario_credito_id) REFERENCES public.beneficiario_credito(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_beneficiario_credito_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_conta_caixa_id_fkey FOREIGN KEY (conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_conta_caixa_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_conta_pagar_id_fkey FOREIGN KEY (conta_pagar_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_conta_pagar_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_conta_receber_id_fkey FOREIGN KEY (conta_receber_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_conta_receber_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_contrato_id_fkey FOREIGN KEY (contrato_id) REFERENCES public.contrato(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_contrato_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_parceria_levantamento_id_fkey FOREIGN KEY (parceria_levantamento_id) REFERENCES public.parceria_levantamento(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_parceria_levantamento_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_processo_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro_repasse
    ADD CONSTRAINT levantamento_financeiro_repasse_levantamento_financeiro_id_fkey FOREIGN KEY (levantamento_financeiro_id) REFERENCES public.levantamento_financeiro(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.levantamento_financeiro_repasse DROP CONSTRAINT levantamento_financeiro_repasse_levantamento_financeiro_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro_repasse
    ADD CONSTRAINT levantamento_financeiro_repasse_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.levantamento_financeiro_repasse DROP CONSTRAINT levantamento_financeiro_repasse_pessoa_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_requisicao_pagamento_cliente_id_fkey FOREIGN KEY (requisicao_pagamento_cliente_id) REFERENCES public.requisicao_pagamento_cliente(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_requisicao_pagamento_cliente_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_requisicao_pagamento_etapa3_id_fkey FOREIGN KEY (requisicao_pagamento_etapa3_id) REFERENCES public.requisicao_pagamento_etapa3(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_requisicao_pagamento_etapa3_id_fkey;

ALTER TABLE ONLY public.levantamento_financeiro
    ADD CONSTRAINT levantamento_financeiro_requisicao_pagamento_id_fkey FOREIGN KEY (requisicao_pagamento_id) REFERENCES public.requisicao_pagamento(id);

ALTER TABLE ONLY public.levantamento_financeiro DROP CONSTRAINT levantamento_financeiro_requisicao_pagamento_id_fkey;

ALTER TABLE ONLY public.lote_pagamento
    ADD CONSTRAINT lote_pagamento_conta_caixa_id_fkey FOREIGN KEY (conta_caixa_id) REFERENCES public.conta_caixa(id);

ALTER TABLE ONLY public.lote_pagamento DROP CONSTRAINT lote_pagamento_conta_caixa_id_fkey;

ALTER TABLE ONLY public.lote_pagamento_item
    ADD CONSTRAINT lote_pagamento_item_lote_pagamento_id_fkey FOREIGN KEY (lote_pagamento_id) REFERENCES public.lote_pagamento(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.lote_pagamento_item DROP CONSTRAINT lote_pagamento_item_lote_pagamento_id_fkey;

ALTER TABLE ONLY public.lote_pagamento
    ADD CONSTRAINT lote_pagamento_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.lote_pagamento DROP CONSTRAINT lote_pagamento_pessoa_id_fkey;

ALTER TABLE ONLY public.lote_pagamento
    ADD CONSTRAINT lote_pagamento_tipo_pagamento_id_fkey FOREIGN KEY (tipo_pagamento_id) REFERENCES public.tipo_pagamento(id);

ALTER TABLE ONLY public.lote_pagamento DROP CONSTRAINT lote_pagamento_tipo_pagamento_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada
    ADD CONSTRAINT mensagem_agendada_agendamento_id_fkey FOREIGN KEY (agendamento_id) REFERENCES public.agendamento(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mensagem_agendada DROP CONSTRAINT mensagem_agendada_agendamento_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada_anexo
    ADD CONSTRAINT mensagem_agendada_anexo_email_anexo_id_fkey FOREIGN KEY (email_anexo_id) REFERENCES public.email_anexo(id);

ALTER TABLE ONLY public.mensagem_agendada_anexo DROP CONSTRAINT mensagem_agendada_anexo_email_anexo_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada_anexo
    ADD CONSTRAINT mensagem_agendada_anexo_mensagem_agendada_id_fkey FOREIGN KEY (mensagem_agendada_id) REFERENCES public.mensagem_agendada(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mensagem_agendada_anexo DROP CONSTRAINT mensagem_agendada_anexo_mensagem_agendada_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada
    ADD CONSTRAINT mensagem_agendada_assinatura_id_fkey FOREIGN KEY (assinatura_id) REFERENCES public.email_assinatura(id);

ALTER TABLE ONLY public.mensagem_agendada DROP CONSTRAINT mensagem_agendada_assinatura_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada
    ADD CONSTRAINT mensagem_agendada_mensagem_id_fkey FOREIGN KEY (mensagem_id) REFERENCES public.mensagem(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.mensagem_agendada DROP CONSTRAINT mensagem_agendada_mensagem_id_fkey;

ALTER TABLE ONLY public.mensagem_agendada
    ADD CONSTRAINT mensagem_agendada_template_escritorio_id_fkey FOREIGN KEY (template_escritorio_id) REFERENCES public.template_escritorio(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.mensagem_agendada DROP CONSTRAINT mensagem_agendada_template_escritorio_id_fkey;

ALTER TABLE ONLY public.mensagem_anexo
    ADD CONSTRAINT mensagem_anexo_email_anexo_id_fkey FOREIGN KEY (email_anexo_id) REFERENCES public.email_anexo(id);

ALTER TABLE ONLY public.mensagem_anexo DROP CONSTRAINT mensagem_anexo_email_anexo_id_fkey;

ALTER TABLE ONLY public.mensagem_anexo
    ADD CONSTRAINT mensagem_anexo_mensagem_id_fkey FOREIGN KEY (mensagem_id) REFERENCES public.mensagem(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mensagem_anexo DROP CONSTRAINT mensagem_anexo_mensagem_id_fkey;

ALTER TABLE ONLY public.mensagem
    ADD CONSTRAINT mensagem_assinatura_id_fkey FOREIGN KEY (assinatura_id) REFERENCES public.email_assinatura(id);

ALTER TABLE ONLY public.mensagem DROP CONSTRAINT mensagem_assinatura_id_fkey;

ALTER TABLE ONLY public.modelo_doc_aplicacao
    ADD CONSTRAINT modelo_doc_aplicacao_tipo_aplicacao_id_fkey FOREIGN KEY (tipo_aplicacao_id) REFERENCES public.modelo_doc_tipo_aplicacao(id);

ALTER TABLE ONLY public.modelo_doc_aplicacao DROP CONSTRAINT modelo_doc_aplicacao_tipo_aplicacao_id_fkey;

ALTER TABLE ONLY public.modelo_doc_aplicacao
    ADD CONSTRAINT modelo_doc_aplicacao_tipo_documento_id_fkey FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.modelo_doc_aplicacao DROP CONSTRAINT modelo_doc_aplicacao_tipo_documento_id_fkey;

ALTER TABLE ONLY public.padrao_atend_modelo_doc
    ADD CONSTRAINT padrao_atend_modelo_doc_tipo_documento_id_fkey FOREIGN KEY (modelo_documento_id) REFERENCES public.modelo_documento(id);

ALTER TABLE ONLY public.padrao_atend_modelo_doc DROP CONSTRAINT padrao_atend_modelo_doc_tipo_documento_id_fkey;

ALTER TABLE ONLY public.parceria_levantamento_participante
    ADD CONSTRAINT parceria_levantamento_participant_parceria_levantamento_id_fkey FOREIGN KEY (parceria_levantamento_id) REFERENCES public.parceria_levantamento(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.parceria_levantamento_participante DROP CONSTRAINT parceria_levantamento_participant_parceria_levantamento_id_fkey;

ALTER TABLE ONLY public.parceria_levantamento_participante
    ADD CONSTRAINT parceria_levantamento_participante_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.parceria_levantamento_participante DROP CONSTRAINT parceria_levantamento_participante_pessoa_id_fkey;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT processo_area_processo_id_fkey FOREIGN KEY (area_id) REFERENCES public.area(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT processo_area_processo_id_fkey;

ALTER TABLE ONLY public.processo
    ADD CONSTRAINT processo_assunto_processo_id_fkey FOREIGN KEY (assunto_id) REFERENCES public.assunto(id);

ALTER TABLE ONLY public.processo DROP CONSTRAINT processo_assunto_processo_id_fkey;

ALTER TABLE ONLY public.publicacao
    ADD CONSTRAINT publicacao_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES public.processo(id);

ALTER TABLE ONLY public.publicacao DROP CONSTRAINT publicacao_processo_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_conta_pagar_id_fkey FOREIGN KEY (conta_pagar_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_conta_pagar_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_conta_receber_id_fkey FOREIGN KEY (conta_receber_id) REFERENCES public.conta(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_conta_receber_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_lancamento_pagar_id_fkey FOREIGN KEY (lancamento_pagar_id) REFERENCES public.lancamento(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_lancamento_pagar_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_lancamento_receber_id_fkey FOREIGN KEY (lancamento_receber_id) REFERENCES public.lancamento(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_lancamento_receber_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_levantamento_financeiro_id_fkey FOREIGN KEY (levantamento_financeiro_id) REFERENCES public.levantamento_financeiro(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_levantamento_financeiro_id_fkey;

ALTER TABLE ONLY public.repasse_colaborador
    ADD CONSTRAINT repasse_colaborador_pessoa_id_fkey FOREIGN KEY (pessoa_id) REFERENCES public.pessoa(id);

ALTER TABLE ONLY public.repasse_colaborador DROP CONSTRAINT repasse_colaborador_pessoa_id_fkey;

ALTER TABLE ONLY public.requisicao_pagamento_cliente
    ADD CONSTRAINT requisicao_pagamento_cliente_status_antes_quitado_id_fkey FOREIGN KEY (status_antes_quitado_id) REFERENCES public.status_requisicao_pagamento(id);

ALTER TABLE ONLY public.requisicao_pagamento_cliente DROP CONSTRAINT requisicao_pagamento_cliente_status_antes_quitado_id_fkey;

ALTER TABLE ONLY public.template_escritorio_anexo
    ADD CONSTRAINT template_escritorio_anexo_email_anexo_id_fkey FOREIGN KEY (email_anexo_id) REFERENCES public.email_anexo(id);

ALTER TABLE ONLY public.template_escritorio_anexo DROP CONSTRAINT template_escritorio_anexo_email_anexo_id_fkey;

ALTER TABLE ONLY public.template_escritorio_anexo
    ADD CONSTRAINT template_escritorio_anexo_template_escritorio_id_fkey FOREIGN KEY (template_escritorio_id) REFERENCES public.template_escritorio(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.template_escritorio_anexo DROP CONSTRAINT template_escritorio_anexo_template_escritorio_id_fkey;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT template_escritorio_assinatura_id_fkey FOREIGN KEY (assinatura_id) REFERENCES public.email_assinatura(id);

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT template_escritorio_assinatura_id_fkey;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT template_escritorio_template_cancelado_id_fkey FOREIGN KEY (template_cancelado_id) REFERENCES public.template_escritorio(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT template_escritorio_template_cancelado_id_fkey;

ALTER TABLE ONLY public.template_escritorio
    ADD CONSTRAINT template_escritorio_template_confirmado_id_fkey FOREIGN KEY (template_confirmado_id) REFERENCES public.template_escritorio(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.template_escritorio DROP CONSTRAINT template_escritorio_template_confirmado_id_fkey;