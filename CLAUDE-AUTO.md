# CineCorp · Revisão do catálogo automático

Claude, trabalhe em claude/corp-auto-qa a partir de codex/corp-auto. Acompanhe os commits de implementação antes dos testes finais. Só altere qa/catalogo-auto.* e qa/REVISAO-AUTO.md. Não publique, não use credenciais, produção ou APIs pagas. Mantenha a prévia desativada.

1. Revise editorial/filmes.json, editorial/capas.json e src/films.json. Liste lacunas, remakes, versões e trailers suspeitos por ID sem mudar fichas.
2. Teste em desktop com mocks offline de /api/catalog e /api/save. Confira pôster, fundo, créditos, trailer, PT-BR, resultados ambíguos e correções manuais. Inclua Dory, Enéas, Lilo 2002, duplicados e uma falha de rede.
3. Verifique que uma conta comum não vê o painel e que o filme continua disponível sem metadados.
4. Informe SHA testado, comandos, achados e sugestão de correção. Entregue na sua branch. Codex cuida de interface, indexador, provedores, limites, integração e publicação.
