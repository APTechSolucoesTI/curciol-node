CREATE DATABASE curciol_communication WITH TEMPLATE = template0 ENCODING = 'UTF8' LOCALE_PROVIDER = libc LOCALE = 'en_US.utf8';

CREATE TABLE public.system_document (
    id integer NOT NULL,
    system_user_id integer,
    title text,
    description text,
    category_id integer,
    submission_date date,
    archive_date date,
    filename text
);

CREATE TABLE public.system_document_category (
    id integer NOT NULL,
    name text
);

CREATE TABLE public.system_document_group (
    id integer NOT NULL,
    document_id integer,
    system_group_id integer
);

CREATE TABLE public.system_document_user (
    id integer NOT NULL,
    document_id integer,
    system_user_id integer
);

CREATE TABLE public.system_message (
    id integer NOT NULL,
    system_user_id integer,
    system_user_to_id integer,
    subject text,
    message text,
    dt_message text,
    checked character(1)
);

CREATE TABLE public.system_notification (
    id integer NOT NULL,
    system_user_id integer,
    system_user_to_id integer,
    subject text,
    message text,
    dt_message text,
    action_url text,
    action_label text,
    icon text,
    checked character(1)
);

ALTER TABLE ONLY public.system_document_category
    ADD CONSTRAINT system_document_category_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_document_category DROP CONSTRAINT system_document_category_pkey;

ALTER TABLE ONLY public.system_document_group
    ADD CONSTRAINT system_document_group_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_document_group DROP CONSTRAINT system_document_group_pkey;

ALTER TABLE ONLY public.system_document
    ADD CONSTRAINT system_document_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_document DROP CONSTRAINT system_document_pkey;

ALTER TABLE ONLY public.system_document_user
    ADD CONSTRAINT system_document_user_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_document_user DROP CONSTRAINT system_document_user_pkey;

ALTER TABLE ONLY public.system_message
    ADD CONSTRAINT system_message_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_message DROP CONSTRAINT system_message_pkey;

ALTER TABLE ONLY public.system_notification
    ADD CONSTRAINT system_notification_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.system_notification DROP CONSTRAINT system_notification_pkey;

ALTER TABLE ONLY public.system_document
    ADD CONSTRAINT system_document_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.system_document_category(id);

ALTER TABLE ONLY public.system_document DROP CONSTRAINT system_document_category_id_fkey;

ALTER TABLE ONLY public.system_document_group
    ADD CONSTRAINT system_document_group_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.system_document(id);

ALTER TABLE ONLY public.system_document_group DROP CONSTRAINT system_document_group_document_id_fkey;

ALTER TABLE ONLY public.system_document_user
    ADD CONSTRAINT system_document_user_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.system_document(id);

ALTER TABLE ONLY public.system_document_user DROP CONSTRAINT system_document_user_document_id_fkey;