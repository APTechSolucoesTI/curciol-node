UPDATE programa AS p
SET codigo = m.novo
FROM (VALUES
  ('clientes', 'pessoas.clientes'),
  ('parceiros', 'pessoas.parceiros'),
  ('representantes-legais', 'pessoas.representantes'),
  ('parte-contraria', 'pessoas.contraparte'),
  ('profissionais', 'pessoas.profissionais'),
  ('fornecedores', 'pessoas.fornecedores')
) AS m(anterior, novo)
WHERE p.codigo = m.anterior;
