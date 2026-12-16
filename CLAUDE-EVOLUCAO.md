# CineCorp • segunda etapa

Trabalhe somente no repositório privado cleyziz1/cinecorp. Leia este plano em origin/codex/corp-evolucao. A versão anterior foi integrada na main em cbdb7b4. Preserve a branch claude/corp-qa e seu histórico. Use uma cópia separada da main, branch claude/corp-editorial. Não faça deploy nem merge. Evite criar prévias de login. Entregue o patch ao mantenedor ou use o fluxo de PR quando autorizado.

## Frente paralela do Claude

1. Enriquecer as fichas dos filmes de src/films.json no arquivo editorial/filmes.json. Use um objeto indexado pelo id de 12 caracteres, com campos opcionais director (texto), cast (lista de nomes), country (texto), certificate (classificação brasileira), trailer (URL https://www.youtube.com/watch?v=ID de canal oficial), source (URL de referência), saga (texto), order (número de ordem de lançamento), intro e credits (segundos conferidos). Não inventar informações. Omitir itens sem fonte confiável. Sem downloads, scraping em massa, novos serviços, tokens ou cobrança. Registrar limitações em editorial/NOTAS.md.
2. Em qa/ criar testes isolados adicionais para dois usuários, convidado, duas abas, salas sem chat, apelidos, avatares, ocultação e tela cheia, recuperação de conta, links diretos e navegação por teclado. Usar o harness de c2f644f, QA_ROOT numa exportação limpa do SHA a revisar. Dados sintéticos e mídia local. Sem produção ou prévias. Testar contra o último SHA de origin/codex/corp-evolucao após implementação. Registrar SHA, erros e lacunas em qa/EVOLUCAO.md.
3. Somente editorial/ e qa/ são seus. Sem alterações de configuração, .env, bancos, mapas reais, segredos ou código de runtime. Não editar a worktree do Codex.

## Frente do Codex

Painel, presença e proteção de atualização, player, contas, integração editorial, catálogo, recomendações, participantes e salas, biblioteca, maratonas, avisos, desempenho, auditoria e integração final. Sem chat, cobrança, app, TV, celular, séries ou perfis infantis. A publicação exige nova verificação de ausência de espectadores e plano gratuito. Não há envio de mensagens automático entre aplicativos.
