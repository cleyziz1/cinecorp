# Revisão independente do CineCorp

## Estado da revisão

| Item             | Valor                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Data             | 2026-12-16 (UTC)                                                                                                                           |
| Revisor          | Claude, branch `claude/corp-qa`                                                                                                            |
| PR               | #24 "CineCorp · biblioteca, opções do player e sessões compartilhadas"                                                                     |
| Branch revisada  | `codex/corp-livre`                                                                                                                         |
| **SHA revisado** | **`688ab23f2819d7329608fc8fec3cc32427327ada`** (`git rev-parse origin/codex/corp-livre`)                                                   |
| Base             | `main` em `842207c6ed8ebfc8b0dcb6de99fc7ce5daf5a243`                                                                                       |
| Plano            | `PLANO-CLAUDE.md` no SHA revisado                                                                                                          |
| Veredito         | **Aprovar após corrigir o achado 1.** Nenhum problema de mistura de contas, perda de histórico ou controle indevido de sala foi encontrado |

Nada foi publicado, e a branch do Codex não foi alterada. A revisão usou uma worktree descartável desse SHA, sem `streams.json` real. O harness criou o próprio mapa sintético, sem contas reais e com toda a rede externa bloqueada.

## Ambiente e comandos

Linux, Node 22.23.5, Chromium 1243 do Playwright (`QA_CHROME=/opt/pw-browsers/chromium`) e FFmpeg para o vídeo de teste de 40 s.

```sh
git fetch origin codex/corp-livre
git worktree add --detach /tmp/corp-livre-qa 688ab23
(cd /tmp/corp-livre-qa && npm ci && npm run build && npm run lint && npm test)
QA_ROOT=/tmp/corp-livre-qa node --test --test-reporter=spec qa/desktop.test.mjs qa/cinecorp-desktop.mjs
```

| Verificação                                       | Resultado                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| `npm run lint`                                    | OK                                                                    |
| `npm run build`                                   | OK, com os mesmos avisos da `main` (tamanho de bloco, `"use client"`) |
| `npm test` (sem `streams.json`)                   | 37/37                                                                 |
| `qa/desktop.test.mjs` (regressão, 1280/1440/1920) | 11/11                                                                 |
| `qa/cinecorp-desktop.mjs` (cenários do plano)     | 8/9, falha no achado 1                                                |
| Chamadas a produção                               | Nenhuma no navegador nem no `fetch` do servidor                       |

## Cenários do plano (`qa/cinecorp-desktop.mjs`)

| Cenário                                                                                                                                  | Critério | Resultado           |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------- |
| Duas contas: lista, progresso e "Gostei" isolados. A conta A reaparece intacta após B                                                    | 1, 2     | OK                  |
| Duas abas: a aba A grava depois de a aba B trocar de conta → HTTP 409, e B não recebe nada                                               | 2        | OK                  |
| Busca com e sem acento, maiúsculas, erro de uma letra ("Hercles"), palavra da sinopse e sem resultado                                    | 3        | OK                  |
| Coleção em ordem de ano, ordenação A–Z com gênero, nota e intervalo de anos combinados, vazio e "Limpar filtros"                         | 3        | OK                  |
| Retomar, "Do início", marcar como assistido e remover do histórico (posição e duração zeradas)                                           | 3        | OK                  |
| Ficha em 1280×720: Tab fica no modal, há rolagem e Esc fecha                                                                             | 4        | OK                  |
| Player em 1280×720: Esc fecha Opções antes de sair, legenda VTT local, janela flutuante, sem sessão coletiva no modo individual          | 4, 5     | OK                  |
| Player em 1280×720: nenhum controle encoberto com Opções aberto                                                                          | 4        | **Falha, achado 1** |
| Sala com duas janelas: espaço do convidado não pausa o anfitrião, troca de voto, intervalo só para o anfitrião                           | 5        | OK                  |
| Sala: mensagens forjadas de convidado (`time/paused` e `break`) são ignoradas pelo servidor                                              | 5        | OK                  |
| Sala: queda dos sockets mostra "Reconectar à sala". O anfitrião volta como Controle e o convidado como Espectador, sem reiniciar o vídeo | 5        | OK                  |

## Achados

### 1. Média: o painel Opções encobre Nitidez, Velocidade e Tela cheia em 1280×720

- Arquivo: `src/discover.css:118` (`.extraBody { max-height: calc(100dvh - 160px) }`)
- Passos: abrir um filme em 1280×720 e clicar em **Opções**.
- Esperado: os controles do player continuam acessíveis (critério 4, "sem sobreposição ou perda de controles").
- Observado: o painel começa em cerca de 126 px e desce até cerca de 686 px. Ele fica por cima da barra inferior, e `elementFromPoint` no centro de **Nitidez**, **Velocidade** e **Tela cheia** retorna o painel. Em 1440×900 não acontece.
- Evidência: `qa/out/player-opcoes-1280.png` e o teste "player: opções…" em `qa/cinecorp-desktop.mjs`.
- Patch sugerido, verificado numa cópia local (o teste passa com ele):

  ```diff
  -  max-height: calc(100dvh - 160px);
  +  max-height: calc(100dvh - 250px);
  ```

### 2. Média, publicação: a ordem do deploy afeta dados locais

- Arquivos: `src/library.js:127` (`shelfKey`) e `worker.js:47` (`libraryId`)
- Com o frontend novo e o Worker antigo, `user.id` chega vazio e `shelfKey` devolve `null`. Isso acontece se a Vercel publicar a `main` antes de o Worker ser publicado. Nesse intervalo, Gostei/Não gostei, cenas salvas, opções de legenda e amigos de usuários conectados ficam só na memória e se perdem ao recarregar. Não há mistura de contas.
- Recomendação: publicar o Worker antes do merge na `main`, ou na mesma janela, e conferir `GET /api/me` com `user.id` presente.

### 3. Baixa: o agendamento usa `alert()`

- Arquivo: `src/Discovery.jsx:196`
- Uma data no passado abre um diálogo nativo que bloqueia a página. O resto da interface usa mensagens `role="status"`. Sugestão: usar a mesma mensagem de status (`respond`) do bloco de amigos.

### 4. Informativo

- `vercel.json` passa a desativar o preview da `codex/corp-livre`. Isso é inofensivo na `main`, e a `claude/corp-qa` faz o mesmo para si.
- O achado 2 da linha de base foi resolvido: o caminho de AVI do servidor agora usa a fonte injetada, e o harness não registrou nenhum `fetch` direto à produção.
- O achado 1 da linha de base foi resolvido: `npm test` passa sem `streams.json`, usando `test-streams.mjs`.
- Votos, notas e "pronto" são por conexão e somem ao reconectar, como diz o README.

## O que persiste onde

| Dado                                                                                | Onde fica                                                                                                 |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Minha lista, posição, duração, data (`stamp`)                                       | Conta (SQLite local ou Durable Object)                                                                    |
| Gostei/Não gostei, cenas, abertura/créditos, legenda, amigos, áudio e altura vistos | `localStorage` por conta (`cinecorp.shelf.1.user.<id>`) ou compartilhado entre convidados do mesmo perfil |
| Votos, sugestões, notas, prontos e intervalo da sala                                | Memória do socket, descartados ao desconectar                                                             |

## Não testado

- O Worker e o emulador (`npm run smoke -- --edge`, `cf deploy --dry-run`). Também `npm run smoke` com mídia real, porque a origem de mídia fica fora da rede permitida aqui.
- Tela cheia real e a janela flutuante aberta. Em Chromium headless, só a presença do botão foi conferida.
- Próximo filme automático e temporizador de pausa, que exigem esperar o fim do vídeo ou minutos.
- Calendário `.ics` e cópia para a área de transferência.
- Windows com Chrome instalado. O harness usa `channel: "chrome"` quando `QA_CHROME` não está definido.

## Linha de base anterior (`main` em `842207c`)

Lint OK, build OK, `npm test` 31/31 com `streams.json` de teste (29/31 sem ele) e `qa/desktop.test.mjs` 11/11.
