# CineCorp · plano de colaboração entre Claude e Codex

## Primeiro confirme o projeto

O aplicativo novo é **CineCorp**, repositório privado `cleyziz1/cinecorp`, diretório principal `C:\Users\czsan\Videos\Cine-Pompeia-Nova`. A interface publicada é https://cinecorpomp.vercel.app e o backend é o Worker `cinecorp`. Preserve o projeto antigo `CINE-POMPEIA` e o Worker de mídia `cine-pomp`. O CineCorp consome dados dessa origem.

A tarefa começou na main `842207c`. Codex implementa na branch `codex/corp-livre` em `C:\Users\czsan\.codex\worktrees\corp-livre\cinecorp`. Confirme o SHA atual antes da revisão. Há mudanças em andamento. Leia README.md e este arquivo. A primeira etapa da revisão pode começar imediatamente.

## Objetivo e limites

Melhorar filmes no desktop, biblioteca e experiência de assistir em grupo. Recursos do player gratuitos para todos. Sem planos pagos, cadastro de cartão, novos serviços, alteração de segredos ou dados reais. Fora do escopo agora ficam celular, aplicativo, TV, séries, temporadas, perfis infantis e controle parental. Preservar Lives, Animes, Anime4K, nitidez, áudio português, prévias de cenas e controles de anfitrião.

## Divisão de trabalho

| Responsável | Entrega | Arquivos |
| --- | --- | --- |
| Codex | Integrar lista, retomada, filtros, coleções, histórico e recomendações | src/main.jsx, src/library.js, src/Discovery.jsx e estilos |
| Codex | Player, legendas locais, temporizador, marcações, modo flutuante e próximo filme | src/Player.jsx e componentes do player |
| Codex | Sessão coletiva, votos, convites, fila e compatibilidade local/Worker | server.mjs, worker.js, módulos de sala, test.mjs, README.md |
| Claude | Revisão independente, validação de acessibilidade, testes de regressão do desktop e relatório reproduzível | Somente qa/cinecorp-desktop.mjs e qa/REVISAO.md na sua própria worktree |
| Codex | Triagem, correções, revisão do SHA combinado, PR, integração e verificação das publicações permitidas | Branch da tarefa |

Claude pode começar escrevendo os cenários contra a interface atual. Antes de validar o resultado, usar o commit de implementação comunicado pelo Codex. Se houver defeito em arquivo do Codex, documentar o caso e o patch sugerido. Não editar simultaneamente.

## Revisão remota após a primeira entrega

A suíte do Claude está em `origin/claude/corp-qa` no commit `c2f644f`. Para revisar o PR #24, use `git fetch origin codex/corp-livre` e registre o resultado de `git rev-parse origin/codex/corp-livre`. Mantenha a branch do Claude separada. Aponte QA_ROOT para uma exportação limpa desse SHA com dependências e build local, sem streams.json real. O harness cria seu próprio mapa sintético nessa exportação. Execute `node --test qa/desktop.test.mjs` a partir da cópia do Claude. Não use a URL de preview para login ou cadastro.

## Preparação do Claude em PowerShell

```powershell
Set-Location 'C:\Users\czsan\Videos\Cine-Pompeia-Nova'
git remote get-url origin
git status --short --branch
git worktree list
git fetch --no-tags origin main
gh pr list
git log -1 --oneline codex/corp-livre
```

O Codex já criou a worktree do Claude e instalou as dependências. Confirme que a branch é `claude/corp-qa`.

```powershell
Set-Location 'C:\Users\czsan\.codex\worktrees\corp-qa\cinecorp'
git status --short --branch
git check-ignore streams.json
```

O mapa local de mídia é ignorado. Não imprimir nem versionar seu conteúdo. Não copiar .env, cine.sqlite, tokens ou pastas de configuração. Somente se a branch local ainda não tiver trabalho próprio, quando o Codex comunicar um novo SHA e a árvore estiver limpa, usar `git merge --ff-only codex/corp-livre` antes de fazer commits de QA. Se já houver commits próprios, alinhar a base com o Codex. Evitar reset, clean, stash de terceiros e force push.

## Critérios de aceite do Claude

1. Usar Playwright com duas contas sintéticas e convidado. Para o servidor local seguir smoke.mjs, com createApp(":memory:") e porta aleatória. Preferir mídia de teste local e mocks de catálogo. Jamais criar usuários de produção.
2. Validar cadastro, troca de conta, sair durante filme, voltar ao catálogo, persistência da lista e isolamento de progresso e avaliações. Observar também duas abas. Documentar o que persiste no dispositivo e na conta.
3. Exercitar pesquisa com e sem acentos, filtros combinados, ordenação, coleções, resultado vazio, limpeza, histórico, concluídos, sugestões e retomada ou reinício.
4. Verificar desktop em 1280×720 e 1440×900, navegação por Tab, Enter e Esc, foco e rolagem dos modais. Conferir ausência de sobreposição ou perda de controles. Testar vídeo com e sem suporte à janela flutuante, arquivo de legenda e tela cheia.
5. Simular duas janelas na mesma sala. Participante pode votar e sugerir. Só o anfitrião deve comandar o vídeo. Verificar troca de voto, reconexão, saída e ausência de comandos coletivos no modo individual.
6. Executar npm run lint, npm test e npm run build. Para smoke com mídia real usar apenas o servidor local isolado, sem contas reais. Relatar indisponibilidade externa separadamente. Sem deploy, push ou merge pelo Claude.

## Passagem de bastão

Claude registra em qa/REVISAO.md a branch e o SHA revisado, versão do Node, comandos, resultados e itens não testados. Para cada problema, incluir gravidade, arquivo e linha, passos, resultado esperado, observado e evidência sem dados pessoais. Priorizar perda de histórico, mistura de contas, falha de reprodução, controle indevido de sala ou risco de gasto. Salvar apenas os dois caminhos de QA, informar o SHA local no chat do mantenedor e aguardar correção para reteste. O Codex lê o relatório na worktree de QA e valida o delta. Não há comunicação automática entre os dois aplicativos.

A publicação manual do Worker cinecorp cabe ao Codex somente após confirmar Workers Free na conta de destino e validar os testes. A integração da main aciona a Vercel. Se a confirmação de plano faltar, manter o backend preparado e explicitar o bloqueio.
