# CineCorp · Revisão do catálogo automático

Roteiro: `CLAUDE-AUTO.md`. Revisão do Claude em 16/12/2026, branch `claude/corp-auto-qa`.

## SHA testado

`5af00d008e4a4c02716292109c76d9b93dcbdaba` (main). Contém o PR #31 (`codex/corp-auto`, ff5924e, merge 638aca0) e o PR #32 (`codex/corp-auto-fix`, 3342b4a, merge 5af00d0). As duas branches do Codex já tinham sido apagadas após o merge, então a revisão foi feita sobre a main nesse SHA. Nenhum arquivo fora de `qa/catalogo-auto.*` e `qa/REVISAO-AUTO.md` foi alterado.

Isolamento: sem produção, sem credenciais, sem APIs pagas, sem rede externa. A prévia da Vercel para `claude/corp-auto-qa` já está desativada no `vercel.json` da main. As listas de bloqueio do harness terminaram vazias para os hosts de produção.

## Comandos

```sh
git archive 5af00d0 | tar -x -C /tmp/qa-root
cd /tmp/qa-root && npm ci && npm run build && npm test     # 62/62 passaram
cd <esta branch>
QA_ROOT=/tmp/qa-root node qa/catalogo-auto.audit.mjs        # item 1
QA_ROOT=/tmp/qa-root QA_CHROME=/opt/pw-browsers/chromium \
  node --test --test-reporter=spec qa/catalogo-auto.test.mjs # itens 2 e 3: 12/12 passaram
```

Saídas em `qa/out/` (não versionada): `catalogo-auto.audit.json`, `catalogo-auto.achados.json` e capturas `auto-0*.png`.

Como o teste funciona: o servidor local do harness (`qa/harness.mjs`) cuida de contas, sessão e vídeo. No navegador, `/api/catalog` e as ações `admin`, `syncDrive` e `metadata` de `/api/save` são atendidas por um mock que executa o `metadata.mjs` real do SHA sobre uma fonte TMDB simulada. O mock aplica o mesmo portão do Worker (sessão + conta administradora, senão 403). As imagens de `image.tmdb.org` e `images.metahub.space` viram um PNG local.

## Item 1 · Fichas por ID

Base: 57 filmes em `src/films.json`, 61 fichas editoriais, 5 capas. União de 66 IDs. Sem duplicados de título e ano em `src/films.json`.

**IDs fora de `src/films.json`** (só valem se o ID do Drive for o mesmo): 589d83a21656, 9f3458f2c302, eb614be8d74b, f860acc3d2b6 (as quatro Barbies), 3fab5bac119e (Forjado na Guerra), 54e8e5e80835 (O Último Guerrilheiro), 98fb967f4b79 (Enéas), 3d29486ee7a9 (IA Rebelde), 92a053b1dd93 (Procurando Dory).

**Lacunas**

| ID | Filme | Falta |
| --- | --- | --- |
| todos os 57 | — | `originalTitle` (nenhuma fonte local tem) |
| 56 de 57 | — | `certificate` (só cd3459b80516 tem) |
| 7b2858f237e0 | Carros | fundo e nota |
| de800557a27a | Tom & Jerry Uma Aventura no Museu | elenco |
| c9b5f7cd81d9 | Bambi | elenco |
| 98fb967f4b79 | Meu Nome é Eneas | fundo em `capas.json` (a interface usa o pôster) |
| 860dd8e1ff6c | Lilo & Stitch | trailer, classificação |

**Remakes e versões** (a busca automática depende do ano e da duração do Drive)

| ID | Filme | Risco |
| --- | --- | --- |
| 860dd8e1ff6c | Lilo & Stitch | Animação 2002 (85 min) × live-action 2025 (108 min). Só acerta porque `curated.mjs` fixa 2002 quando o Drive diz 85 min. Ver achado A2. |
| bfb2c7d1b5e7 | Pinóquio | Disney 1940 × 2022 (Zemeckis) × 2019 × del Toro. O Drive informava 2024; o ano 1940 vem de `curated.mjs` só com 88 min. |
| 93df574fc2e6 | Karate Kid | 1984 × 2010 × Karate Kid: Lendas (2025) |
| cc7b6e6a59d6 | Hércules | 1997 × outras versões |
| 913c26e8640c | O Corcunda de Notre Dame | 1996 × 1939 × outras |
| 2c8ec616ab6a | O Espetacular Homem-Aranha | reboot de 2012 dentro de uma franquia com títulos parecidos |
| df65c7f7e813, 25e16c9136d6 | Velozes e Furiosos (2001) e Velozes e Furiosos 4 (2009) | títulos quase iguais em inglês (The Fast and the Furious × Fast & Furious) |
| ce0273aa32c7, 90729d06e5e0, a2846b4431eb, 7f3122e7a8d7, b6b3566ded3b | Street Fighter, Hope, Máquina de Guerra, A Odisseia, Robôs | há outro filme com o mesmo título em outro ano |
| b2223fe2e959, bfaece6d0449, 52a1ba5cea09, 87d6cf9beedc | Hot Wheels AcceleRacers 1 a 4 | as quatro fichas usam a mesma fonte e o mesmo elenco da série |
| de800557a27a | Tom & Jerry Uma Aventura no Museu | duração da fonte 104 min × catálogo 99 min |
| 589d83a21656 | Barbie: A Princesa e a Pop Star | duração da fonte 75 min × API 86 min |

**Trailers suspeitos ou ausentes**

- Sem trailer editorial (14): cc7b6e6a59d6, 9e3bf2b94310, b6b3566ded3b, bfb2c7d1b5e7, 913c26e8640c, 14980b749f57, 860dd8e1ff6c, b5f3e7ba55ef, ecbc6192fcf5, b2223fe2e959, bfaece6d0449, 52a1ba5cea09, 87d6cf9beedc, f860acc3d2b6.
- Nenhum trailer repetido entre IDs e nenhum fora do padrão `https://www.youtube.com/watch?v=ID`.
- 860dd8e1ff6c (Lilo) e bfb2c7d1b5e7 (Pinóquio): sem trailer, e qualquer trailer automático depende de acertar a versão.

## Itens 2 e 3 · Desktop (1440×900, Chromium)

| Cenário | Resultado |
| --- | --- |
| Painel da administradora: pendências, cota "TMDB · 0 de 250", duplicados | ok. Zootopia duplicado (0ebd e 3456) aparece em "Possíveis duplicados · 1". Todas as 63 fichas aparecem como pendentes (A1). |
| Busca em lote | ok. Processa 3 por clique. |
| Dory (92a053b1dd93, "P D", 97 min) | ok. Título, capa e fundo editoriais preservados; direção, elenco, país e classificação "L" do TMDB; trailer **BR dublado** escolhido antes do legendado e do americano; ficha mostra "Trailer oficial". |
| Enéas (98fb967f4b79) | ok. Título do Drive não casa com o TMDB, fica em "Confirmar título e ano" e mantém a capa editorial. |
| Lilo 2002 (860dd8e1ff6c, Drive diz 2025 e 85 min) | ok. Ano corrigido para 2002, remake de 2025 nem é consultado. |
| Ambíguo: "Lilo & Stitch" sem ano e sem duração | ok. Não aprova, motivo "Confirmar título e ano". |
| PT-BR: TMDB sem sinopse em português | A sinopse pública sai em inglês, sem aviso (A3). |
| Correção manual de Enéas: pesquisa, prévia (71 min), título, salvar | ok. Ficha salva e bloqueada; "Reprocessar" some; o lote não consulta mais o filme. A capa editorial foi trocada pela do TMDB (A5). |
| Link manual do YouTube | ok. Link `watch?v=` salvo e exibido como "Trailer" (sem "oficial"). `youtu.be` é recusado (A7). Desbloqueio ok. |
| Falha de rede: fonte fora do ar | ok. "Fonte indisponível", repetição em 1 h. |
| Falha de rede: `/api/save` caído | A mensagem mostrada é "Failed to fetch" (A6). |
| Falha de rede: `/api/catalog` caído | ok. Vitrine fica com a cópia da instalação, sem erros no console. |
| Conta comum | ok. Sem botão Administração; `metadata` direto responde 403 "Acesso restrito" (portão do Worker emulado; `worker.js` conferido por leitura). |
| Filme sem metadados (Robôs, sem pôster, ano nem sinopse) | ok. Continua listado, a ficha abre e o vídeo toca. |

## Achados e sugestões de correção

Nenhuma correção foi aplicada no código do Codex. Severidade é a minha avaliação.

**A1 · média · pendências infladas.** `needs()` em `metadata.mjs` exige `originalTitle` e `extra.certificate`. Nenhuma fonte local tem `originalTitle`, e só uma ficha tem `certificate`. Por isso o painel abre com o acervo inteiro pendente e o motivo é sempre "Ficha incompleta", sem dizer o campo. Filmes sem classificação brasileira no TMDB (Hot Wheels, Barbies) ficam pendentes para sempre e voltam à fila a cada 7 dias.
Sugestão: separar campos essenciais (pôster, ano, duração, sinopse, gêneros) dos complementares. Só os essenciais contam como pendência. O motivo deve listar os campos que faltam. Depois de uma tentativa sem achar classificação, não repetir só por ela.

**A2 · média · remake no mesmo ID mistura fichas.** Se o arquivo 860dd8e1ff6c for a versão de 108 min, o TMDB acerta o remake de 2025 (ano, sinopse, capa), mas direção, elenco e fonte continuam os da ficha editorial de 2002. Nada sinaliza a mistura (teste "remake no mesmo ID").
Sugestão: em `merge`, quando há `extra.source` editorial e o ano ou a duração do TMDB divergem da ficha editorial, não mesclar e gravar o motivo "Conferir versão". Uma alternativa é fixar o `tmdb` esperado na ficha editorial dos IDs com remake.

**A2 · decisão do usuário (16/12/2026): quer a versão de 108 min (live-action 2025).** O arquivo de hoje no Drive é a animação de 2002, com 85 min e 16 s (`editorial/NOTAS.md`). Por isso a ficha de 860dd8e1ff6c continua a de 2002, e nenhuma ficha foi alterada. Um arquivo novo de 108 min não entra nesse ID. `inventory.mjs` só agrupa versões com diferença de até 6 min, então o arquivo novo ganha um ID próprio (hash do arquivo no Drive). Para facilitar, nomeie o arquivo como `Lilo & Stitch (2025).mp4`. Com o ano e os 108 min, a busca automática acha o filme de 2025 sem ambiguidade. Depois do upload, a ficha editorial abaixo pode entrar no ID novo. Se o arquivo de 2002 sair do Drive, o ID 860dd8e1ff6c vai para o arquivo, e `curated.mjs` e `src/films.json` deixam de valer para ele.

| Campo | Lilo & Stitch (2025) |
| --- | --- |
| Direção | Dean Fleischer Camp |
| Elenco (ordem da Wikipédia) | Sydney Elizebeth Agudong, Billy Magnussen, Hannah Waddingham, Chris Sanders, Courtney B. Vance, Zach Galifianakis, Maia Kealoha |
| País | Estados Unidos |
| Duração | 108 min |
| Trailer | https://www.youtube.com/watch?v=oLnS1Ij9-Kk ("Lilo e Stitch · Trailer Oficial Dublado", canal verificado Walt Disney Studios BR, conferido pelo oEmbed em 16/12/2026) |
| Fonte | https://en.wikipedia.org/wiki/Lilo_%26_Stitch_(2025_film) |

**A3 · baixa/média · PT-BR.** Com TMDB, uma sinopse vazia em português cai para a tradução em inglês (`translations`) e aparece na ficha pública sem aviso. Sem `TMDB_TOKEN`, o Cinemeta traz gêneros e sinopse em inglês ("Animation", "Adventure"), que criam gêneros separados de "Animação" nas fileiras e nos semelhantes.
Sugestão: sem sinopse pt-BR, manter "Sinopse em processamento" e o motivo "Sem sinopse em português". No Cinemeta, usar só pôster, fundo e duração, ou mapear os gêneros para pt-BR.

**A4 · baixa · trailer em inglês como "Trailer oficial".** Quando o TMDB só tem trailer em inglês, ele é escolhido e rotulado "Trailer oficial", sem indicar o idioma.
Sugestão: mostrar o idioma no rótulo ("Trailer oficial · inglês") quando `iso_639_1` não for `pt`.

**A5 · baixa · prévia manual troca a arte editorial.** Salvar uma prévia sempre grava a capa e o fundo do provedor. O formulário marca a primeira opção e não oferece "manter atual", então a capa de `editorial/capas.json` some (Enéas).
Sugestão: em `CatalogEditor.jsx`, uma opção "Manter atual" marcada por padrão quando o filme já tem arte. Em `admin("save")`, só trocar `poster`/`backdrop` quando a escolha vier preenchida.

**A6 · baixa · erro de rede em inglês.** Com `/api/save` fora do ar, o painel mostra "Failed to fetch".
Sugestão: no `catch` de `run()`, trocar `TypeError` e `AbortError` por "Sem conexão. Tente novamente."

**A7 · baixa · link do YouTube restrito.** Só `https://www.youtube.com/watch?v=ID` passa. `youtu.be/ID`, `m.youtube.com` e links com `&t=` são recusados.
Sugestão: normalizar para a forma canônica antes de validar (extrair os 11 caracteres do ID).

**Observações sem defeito:** `catalogPreview` é uma chave única, então uma segunda prévia (outra aba ou outra pessoa) invalida a primeira; isso está documentado no README. As ações `search` e `preview` são aceitas pelo servidor mesmo com a ficha bloqueada; a interface só as esconde.

## Não coberto

O runtime real do Worker (Durable Object `library-v1`, alarme de 15 min, `ctx.waitUntil`), respostas reais do TMDB e do Cinemeta, imagens reais e a sessão administrativa do Worker. Esses pontos foram conferidos só por leitura de `worker.js` e `reader.mjs`, ou emulados no mock.
