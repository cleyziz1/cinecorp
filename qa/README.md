# QA do CineCorp

Testes de desktop e revisão independente. Tudo aqui fica em `qa/` e não altera o código do app nem a branch do Codex.

## O que os testes cobrem

`qa/desktop.test.mjs` abre o Chrome pelo Playwright contra um servidor isolado:

- Início em 1280×720, 1440×900 e 1920×1080: menu com seis abas, destaque, sem rolagem horizontal, sem imagens quebradas, sem erros no console.
- Navegação pelas abas Filmes, Minha lista, Lives, Animes, Assistir junto e Início.
- Destaques: pausar (não troca em 15 s), anterior/próximo e retomada automática, com relógio simulado.
- Busca por título, busca sem resultado e filtro por gênero.
- Ficha do filme: abre pelo cartaz, fecha com Esc e com o botão Fechar.
- Conta: criar conta pela ação Minha lista, persistência após recarregar, Minha lista com o filme, perfil e sair.
- Player: reprodução, seta direita/esquerda, espaço para pausar e retomar, Esc para voltar.
- Foco visível nos 12 primeiros elementos navegáveis por Tab.
- Guarda de produção: nenhuma requisição do navegador aos hosts de produção.

`qa/cinecorp-desktop.mjs` cobre os critérios do `PLANO-CLAUDE.md` para o PR #24: duas contas e duas abas (isolamento e HTTP 409), busca com acentos e erro de digitação, filtros combinados e coleções, histórico, retomada e Do início, foco nos modais, opções do player com legenda local, e sala com duas janelas (votos, controle exclusivo do anfitrião, mensagens forjadas e reconexão). Rode os dois arquivos juntos: `node --test qa/desktop.test.mjs qa/cinecorp-desktop.mjs`.

Capturas de tela vão para `qa/out/` (ignorada pelo Git).

## Isolamento (sem produção)

`qa/harness.mjs` garante que o teste não toque produção:

- Banco SQLite em memória (`:memory:`), sem ler nem gravar `cine.sqlite`.
- Catálogo e mídia vêm de uma fonte simulada injetada em `createApp`. O vídeo é um arquivo WebM de 40 s gerado localmente com FFmpeg.
- O `fetch` global do processo e todas as requisições do navegador a hosts que não sejam `127.0.0.1`/`localhost` são bloqueados e registrados. Isso inclui `cinecorp.cz-santosf.workers.dev`, `cinecorpomp.vercel.app` e `cine-pomp.cz-santosf.workers.dev`.
- Se `streams.json` (arquivo gerado e ignorado pelo Git) não existir na pasta alvo, o harness cria uma versão de teste com IDs fictícios. Um `streams.json` existente não é alterado.

A branch `claude/corp-qa` também desativa a implantação de preview da Vercel só para ela mesma (`git.deploymentEnabled` em `vercel.json`), para que o push do QA não publique nada.

## Como rodar

Na pasta do repositório, com dependências e build prontos:

```sh
npm ci
npm run build
node --test --test-reporter=spec qa/desktop.test.mjs
```

No Windows o teste usa o Chrome instalado (`channel: "chrome"`). Para outro executável, defina `QA_CHROME` com o caminho. Sem FFmpeg no PATH, o teste do player é pulado e aparece como `skipped`.

## Revisar a branch do Codex sem alterá-la

Use uma worktree separada, somente leitura na prática. Nenhum commit é feito nela.

```sh
git fetch origin codex/corp-livre
git worktree add --detach ../corp-livre-qa origin/codex/corp-livre
(cd ../corp-livre-qa && npm ci && npm run build && npm run lint)
QA_ROOT=../corp-livre-qa node --test --test-reporter=spec qa/desktop.test.mjs
(cd ../corp-livre-qa && npm test)
git -C ../corp-livre-qa rev-parse HEAD
```

O `npm test` do projeto depende de `streams.json`. Por isso ele roda depois do teste de desktop, que cria a versão de teste quando falta. Anote o SHA impresso no fim em `qa/REVISAO.md`. Ao terminar, `git worktree remove ../corp-livre-qa`.
