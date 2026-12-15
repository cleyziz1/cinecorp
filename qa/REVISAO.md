# Revisão independente do CineCorp

## Estado da revisão

| Item                              | Valor                                                                             |
| --------------------------------- | --------------------------------------------------------------------------------- |
| Data                              | 2026-12-15 (UTC)                                                                  |
| Revisor                           | Claude (branch `claude/corp-qa`)                                                  |
| Branch alvo                       | `codex/corp-livre`                                                                |
| SHA revisado da branch alvo       | **pendente**: a branch `codex/corp-livre` não existe no GitHub nesta data         |
| SHA de referência (linha de base) | `842207c6ed8ebfc8b0dcb6de99fc7ce5daf5a243` (`main`, PR #23)                       |
| Plano                             | `PLANO-CLAUDE.md` não foi encontrado na `main` nem em outra branch do repositório |

Conferido com `git ls-remote origin` e pela API do GitHub: o repositório só tem a branch `main`. A revisão da `codex/corp-livre` será feita quando ela for enviada, seguindo `qa/README.md`. Esta primeira rodada valida os testes de desktop contra a `main`, para que qualquer falha futura possa ser atribuída à mudança do Codex.

## Linha de base: `main` em `842207c`

Ambiente: Linux, Node 22.23.5, Chromium 1243 do Playwright (`QA_CHROME`), FFmpeg para o vídeo de teste. Sem acesso à produção (veja Isolamento em `qa/README.md`).

| Verificação                       | Resultado                                                               |
| --------------------------------- | ----------------------------------------------------------------------- |
| `npm run lint`                    | OK                                                                      |
| `npm run build`                   | OK, com avisos de tamanho de bloco e de `"use client"` do lucide-react  |
| `npm test`                        | 31/31 com `streams.json` de teste. Sem `streams.json`: 29/31 (achado 1) |
| `node --test qa/desktop.test.mjs` | 11/11                                                                   |

Testes de desktop na linha de base:

| Teste                                 | Resultado |
| ------------------------------------- | --------- |
| Início em 1280×720                    | OK        |
| Início em 1440×900                    | OK        |
| Início em 1920×1080                   | OK        |
| Navegação pelas abas do topo          | OK        |
| Destaques: pausar, avançar e retomar  | OK        |
| Busca e filtro por gênero             | OK        |
| Ficha do filme (Esc e Fechar)         | OK        |
| Conta: criar, lista, recarregar, sair | OK        |
| Player: tocar, setas, espaço, Esc     | OK        |
| Foco visível por Tab                  | OK        |
| Nenhuma chamada a produção            | OK        |

O navegador tentou carregar miniaturas de `i.vimeocdn.com`, `thumb.wikimedia.org` e `i.ytimg.com` (aba Animes). O QA bloqueou essas chamadas. Não são hosts de produção do CineCorp.

## Achados na linha de base

1. **Baixa.** `test.mjs` depende de `streams.json`, que é gerado por `npm run catalog` e ignorado pelo Git. Em um clone novo, os testes "lista, posição, avatar e isolamento" e "mídia desconhecida e range inválido" falham, e `npm run catalog` exige rede até a origem de mídia. O harness de QA cria um `streams.json` de teste para contornar isso.
2. **Média, para isolamento.** `server.mjs` (rota `/api/play`, filmes AVI) chama `https://cinecorp.cz-santosf.workers.dev` diretamente com o `fetch` global, mesmo no servidor local com banco em memória. Um teste local de AVI pode atingir o Worker de produção. O QA bloqueia esse `fetch`.
3. **Informativo.** Um push de qualquer branch gera preview na Vercel, e o preview encaminha `/api/login`, `/api/register` e outras rotas ao Worker de produção (`vercel.json`). Por isso a `claude/corp-qa` desativa o próprio preview em `vercel.json`. A `codex/corp-livre` não deve ser testada pela URL de preview.

## Checklist para a `codex/corp-livre`

Preencher quando a branch existir. Não alterar a branch, só a worktree descartável.

- [ ] SHA revisado anotado acima
- [ ] Diff lido por inteiro contra a `main` (`git diff main...origin/codex/corp-livre`)
- [ ] Mudança confere com `PLANO-CLAUDE.md`
- [ ] `npm run lint`, `npm run build` e `npm test` sem regressão em relação à linha de base
- [ ] `qa/desktop.test.mjs` 11/11 com `QA_ROOT` apontando para a worktree
- [ ] Nenhuma nova chamada a produção no navegador ou no servidor local
- [ ] Nenhum segredo, token ou URL de produção nova no diff
- [ ] README atualizado quando o comportamento visível mudar
- [ ] Capturas em `qa/out/` conferidas visualmente
