CREATE DATABASE curciol_log WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = libc LOCALE = 'en_US.utf8';

CREATE TABLE public.system_access_log (
    id integer NOT NULL,
    sessionid text,
    login text,
    login_time timestamp without time zone,
    login_year character varying(4),
    login_month character varying(2),
    login_day character varying(2),
    logout_time timestamp without time zone,
    impersonated character(1),
    access_ip character varying(45),
    impersonated_by character varying(200)
);

CREATE SEQUENCE public.system_access_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.system_access_log_id_seq OWNED BY public.system_access_log.id;

CREATE TABLE public.system_access_notification_log (
    id integer NOT NULL,
    login text,
    email text,
    ip_address text,
    login_time text
);

CREATE TABLE public.system_change_log (
    id integer NOT NULL,
    logdate timestamp without time zone,
    login text,
    tablename text,
    primarykey text,
    pkvalue text,
    operation text,
    columnname text,
    oldvalue text,
    newvalue text,
    access_ip text,
    transaction_id text,
    log_trace text,
    session_id text,
    class_name text,
    php_sapi text,
    log_year character varying(4),
    log_month character varying(2),
    log_day character varying(2)
);

CREATE SEQUENCE public.system_change_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.system_change_log_id_seq OWNED BY public.system_change_log.id;

CREATE TABLE public.system_request_log (
    id integer NOT NULL,
    endpoint text,
    logdate text,
    log_year character varying(4),
    log_month character varying(2),
    log_day character varying(2),
    session_id text,
    login text,
    access_ip text,
    class_name text,
    http_host text,
    server_port text,
    request_uri text,
    request_method text,
    query_string text,
    request_headers text,
    request_body text,
    request_duration integer
);

CREATE TABLE public.system_sql_log (
    id integer NOT NULL,
    logdate timestamp without time zone,
    login text,
    database_name text,
    sql_command text,
    statement_type text,
    access_ip character varying(45),
    transaction_id text,
    log_trace text,
    session_id text,
    class_name text,
    php_sapi text,
    request_id text,
    log_year character varying(4),
    log_month character varying(2),
    log_day character varying(2)
);

CREATE SEQUENCE public.system_sql_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.system_sql_log_id_seq OWNED BY public.system_sql_log.id;

ALTER TABLE ONLY public.system_access_log ALTER COLUMN id SET DEFAULT nextval('public.system_access_log_id_seq'::regclass);

ALTER TABLE public.system_access_log ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.system_change_log ALTER COLUMN id SET DEFAULT nextval('public.system_change_log_id_seq'::regclass);

ALTER TABLE public.system_change_log ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.system_sql_log ALTER COLUMN id SET DEFAULT nextval('public.system_sql_log_id_seq'::regclass);

ALTER TABLE public.system_sql_log ALTER COLUMN id DROP DEFAULT;

ALTER TABLE ONLY public.system_access_log
    ADD CONSTRAINT system_access_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_access_log DROP CONSTRAINT system_access_log_pkey;

ALTER TABLE ONLY public.system_access_notification_log
    ADD CONSTRAINT system_access_notification_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_access_notification_log DROP CONSTRAINT system_access_notification_log_pkey;

ALTER TABLE ONLY public.system_change_log
    ADD CONSTRAINT system_change_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_change_log DROP CONSTRAINT system_change_log_pkey;

ALTER TABLE ONLY public.system_request_log
    ADD CONSTRAINT system_request_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_request_log DROP CONSTRAINT system_request_log_pkey;

ALTER TABLE ONLY public.system_sql_log
    ADD CONSTRAINT system_sql_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_sql_log DROP CONSTRAINT system_sql_log_pkey;