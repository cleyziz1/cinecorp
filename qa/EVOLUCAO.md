# QA da segunda etapa · CineCorp

## Alvo revisado

- Branch: `origin/codex/corp-evolucao`
- SHA: `4b36c458818e3b94cb892a0f14e0b16a40021054` (4b36c45, só o plano e o `vercel.json` sobre a main `cbdb7b4`; a implementação do Codex ainda não chegou)
- Exportação limpa com `git archive`, `npm ci` e `npm run build`, sem `streams.json` real (o harness cria um mapa sintético)
- Node v22.23.5, Chromium do Playwright, Linux, 16/12/2026

Esta rodada valida a própria suíte contra a interface atual. O reteste que vale para a entrega é contra o último SHA de `codex/corp-evolucao` quando o Codex comunicar a implementação.

## Comandos

```sh
git archive <SHA> | tar -x -C /tmp/qa-root
cd /tmp/qa-root && npm ci && npm run lint && npm test && npm run build
cd <cópia do Claude>
QA_ROOT=/tmp/qa-root QA_CHROME=/opt/pw-browsers/chromium \
  node --test --test-reporter=spec qa/evolucao.test.mjs
```

`npm run lint`: ok. `npm test`: 37/37. `npm run build`: ok.

## Resultado de `qa/evolucao.test.mjs`

15 testes: 8 passam, 2 falham, 5 marcados como lacuna (recurso ainda não existe). As lacunas também ficam em `qa/out/lacunas.json` a cada execução.

| Cenário | Resultado |
| --- | --- |
| Sala com duas contas e convidado: contagem 3, só o anfitrião controla, convidado sem sessão | ok |
| Participantes veem nomes e avatares, convidado rotulado | lacuna |
| Duas abas da mesma conta: lista aparece na outra aba, sair numa aba encerra a outra | ok |
| Sala sem chat: nenhum campo de mensagem, texto livre pelo socket não é repassado | ok |
| Apelido na sala: visível ao outro, limite de tamanho, sem injeção de HTML | lacuna |
| Avatar: escolhido no cadastro, trocado no perfil, mantido ao recarregar, valor inválido recusado | ok |
| Player: controles somem parados, voltam com o mouse, tela cheia com F | ok |
| Ocultar filme das fileiras, persistente | lacuna |
| Recuperação de conta sem revelar se o e-mail existe | lacuna |
| Links diretos: sala válida, chave inválida, filme inexistente, `#anime/` e `#live/` | ok |
| Link direto para a ficha (`#<id>`) | lacuna |
| Teclado: Enter abre a ficha, Esc fecha e devolve o foco ao cartaz | **falha** |
| Teclado: abas do topo com Tab e Enter, Shift+Tab sem armadilha | ok |
| Teclado: Tab dentro do player alcança os controles rotulados | **falha** |
| Nenhuma chamada a produção (navegador e servidor) | ok |

## Defeitos

### 1. Foco se perde ao fechar a ficha (média, acessibilidade)

- Arquivo: `src/main.jsx:313` (`close()`), ficha em `src/main.jsx:90`.
- Passos: focar o primeiro cartaz de uma fileira, Enter, Esc.
- Esperado: o foco volta ao cartaz que abriu a ficha.
- Observado: o foco vai para `<body>`; quem navega por teclado volta ao topo da página.
- Patch sugerido: guardar `document.activeElement` em `open()` e chamar `.focus()` nele em `close()`.

### 2. Tab sai do player e percorre a página atrás dele (média, acessibilidade)

- Arquivo: `src/Player.jsx:292` (contêiner `.player`).
- Passos: Assistir agora no destaque, esperar tocar, pressionar Tab 20 vezes.
- Esperado: o foco fica nos controles do player (Voltar, Tocar/Pausar, Tela cheia...).
- Observado: o foco percorre os botões do Início que estão atrás do player (Minha lista, destaques, cartazes); nenhum controle do player recebe foco.
- Patch sugerido: dar `role="dialog"` e `aria-modal="true"` ao contêiner, focar o botão Voltar ao abrir e marcar o restante da página como `inert` enquanto o player estiver aberto.

## Lacunas e itens não testados

- Lista de participantes, apelidos, ocultar filme, recuperação de conta e link direto para a ficha ainda não existem neste SHA. Os testes já estão escritos e passam a valer quando a entrega chegar; se o Codex usar outros rótulos, ajusto os seletores.
- A recuperação de conta só é testada até a resposta na tela. Não há envio de e-mail no ambiente isolado, e o teste não deve depender disso.
- Tela cheia foi verificada pela tecla F no Chromium sem interface. Esc dentro da tela cheia real é tratado pelo navegador e não é observável aqui.
- Sem teste em Firefox, Safari ou Edge, nem com leitor de tela.

## Isolamento

SQLite em memória, mídia WebM gerada localmente, catálogo da própria exportação, rede externa bloqueada no processo e no navegador. Nenhuma chamada aos hosts de produção foi registrada. Nada foi publicado.
