CREATE FUNCTION semear_templates_padrao(unidade bigint) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  email_confirmacao bigint;
BEGIN
  PERFORM 1 FROM escritorio WHERE id = unidade AND excluido_em IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO template_escritorio
    (escritorio_id, chave, descricao, titulo, template, tipo_template, categoria, readonly)
  VALUES
    (unidade, 'EMAIL_CONFIRMACAO_AGENDAMENTO', 'Confirmação de agendamento',
     'Confirmação de agendamento',
     '<p>Olá <b>{{cliente}}</b>,</p><p>Temos um agendamento em {{data_inicial}}, com {{profissional}}.</p><p>{{link_confirmacao}} {{link_cancelamento}}</p><p>{{escritorio}} - {{email_escritorio}} - {{telefone_escritorio}}</p>',
     'EMAIL', 'CONFIRMACAO', true),
    (unidade, 'EMAIL_LEMBRETE_CONSULTA', 'Aviso de proximidade de consulta',
     'Lembrete de consulta',
     '<p>Olá <b>{{cliente}}</b>,</p><p>Lembramos seu agendamento em {{data_inicial}}, com {{profissional}}.</p><p>{{escritorio}} - {{email_escritorio}} - {{telefone_escritorio}}</p>',
     'EMAIL', 'LEMBRETE', true),
    (unidade, 'WHATSAPP_LEMBRETE_CONSULTA', 'Aviso de proximidade de consulta',
     'Lembrete de consulta', 'Olá {{cliente}}. Lembramos que seu agendamento está confirmado para {{data_inicial}}',
     'WHATSAPP', 'LEMBRETE', true),
    (unidade, 'WHATSAPP_CONFIRMACAO_AGENDAMENTO', 'Confirmação de agendamento',
     'Confirmação de agendamento',
     E'Olá {{cliente}}. Temos agendado para {{data_inicial}}, com {{profissional}}.\n\nResponda *SIM* para confirmar ou *NÃO* para cancelar.',
     'WHATSAPP', 'CONFIRMACAO', true),
    (unidade, 'WHATSAPP_RESPOSTA_SIM', 'Resposta SIM: confirmação recebida',
     'Confirmação recebida',
     'Obrigado, {{cliente}}! Seu agendamento para {{data_inicial}}, com {{profissional}}, está confirmado.',
     'WHATSAPP', 'CONFIRMADO', true),
    (unidade, 'WHATSAPP_RESPOSTA_NAO', 'Resposta NÃO: agradecimento',
     'Agendamento cancelado', 'Obrigado por avisar, {{cliente}}. Seu agendamento de {{data_inicial}} foi cancelado.',
     'WHATSAPP', 'CANCELAMENTO', true)
  ON CONFLICT (escritorio_id, chave) DO NOTHING;

  UPDATE template_escritorio AS confirmacao
  SET respostas_confirmar = coalesce(confirmacao.respostas_confirmar, 'sim'),
      respostas_cancelar = coalesce(confirmacao.respostas_cancelar, 'não'),
      template_confirmado_id = coalesce(confirmacao.template_confirmado_id, confirmado.id),
      template_cancelado_id = coalesce(confirmacao.template_cancelado_id, cancelado.id)
  FROM template_escritorio AS confirmado, template_escritorio AS cancelado
  WHERE confirmacao.escritorio_id = unidade
    AND confirmado.escritorio_id = unidade AND cancelado.escritorio_id = unidade
    AND confirmacao.chave = 'WHATSAPP_CONFIRMACAO_AGENDAMENTO'
    AND confirmado.chave = 'WHATSAPP_RESPOSTA_SIM'
    AND cancelado.chave = 'WHATSAPP_RESPOSTA_NAO'
    AND confirmacao.excluido_em IS NULL
    AND (confirmacao.respostas_confirmar IS NULL OR confirmacao.respostas_cancelar IS NULL
      OR confirmacao.template_confirmado_id IS NULL OR confirmacao.template_cancelado_id IS NULL);

  SELECT id INTO email_confirmacao FROM template_escritorio
  WHERE escritorio_id = unidade AND chave = 'EMAIL_CONFIRMACAO_AGENDAMENTO' AND excluido_em IS NULL;

  IF email_confirmacao IS NOT NULL THEN
    INSERT INTO template_acao (escritorio_id, template_escritorio_id, url, label)
    SELECT unidade, email_confirmacao, acao.url, acao.label
    FROM (VALUES ('{{link_confirmacao}}', 'Confirmar'), ('{{link_cancelamento}}', 'Cancelar')) AS acao(url, label)
    WHERE NOT EXISTS (
      SELECT 1 FROM template_acao
      WHERE escritorio_id = unidade AND template_escritorio_id = email_confirmacao AND url = acao.url
    );
  END IF;
END;
$$;
--> statement-breakpoint
SELECT semear_templates_padrao(id) FROM escritorio WHERE excluido_em IS NULL ORDER BY id;
