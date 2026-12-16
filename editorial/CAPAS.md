# Capas · procedência e dúvidas

Pedido: `CLAUDE-CAPAS.md` no commit ff569b4 (codex/corp-pt, PR #29). Branch `claude/corp-capas`, só `editorial/capas.json`, `editorial/CAPAS.md` e `public/art/capas/`.
Pesquisa em 16/12/2026. Nada foi consultado na produção, no Drive ou em previews.

## Identificação

| ID | Catálogo | Identificado como | Conferência |
| --- | --- | --- | --- |
| 98fb967f4b79 | Meu Nome é Eneas (2026, 71 min) | Meu Nome é Enéas: Muito Além dos 15 Segundos (Brasil Paralelo, dir. Renato Dias, 2026) | 71 min e 2026 no [Letterboxd](https://letterboxd.com/film/meu-nome-e-eneas-muito-alem-dos-15-segundos/); lançamento no [site da Brasil Paralelo](https://www.brasilparalelo.com.br/noticias/ticaracaticast-e-brasil-paralelo-se-unem-em-lancamento) |
| 3d29486ee7a9 | Instadocs - IA Rebelde (2026, 27 min) | Instadocs: IA Rebelde / AI Gone Wild (Netflix, 12/10/2026) | 27 min no [Alô Alô Bahia](https://aloalobahia.com/noticias/2026/10/18/documentario-de-27-minutos-na-netflix-investiga-ataque-cibernetico-atribuido-a-agentes-de-ia/) e no [Recorte Lírico](https://recortelirico.com.br/2026/rafaalexander/ia-rebelde-netflix-hugging-face-o-que-e-verdade/) |
| 54e8e5e80835 | O Último Guerrilheiro (2021, 111 min) | Berenshtein (dir. Roman Shumunov, 2021) | Título brasileiro, 2021 e 1h50 na [Apple TV Brasil](https://tv.apple.com/br/movie/o-%C3%BAltimo-guerrilheiro/umc.cmc.619h5tr68humpin8i0z74w1yz) |
| 3fab5bac119e | Forjado na Guerra (2026, 111 min) | Man of War (dir. William Kaufman, 2026) | Título brasileiro e 1h50 na [Apple TV Brasil](https://tv.apple.com/br/movie/forjado-na-guerra/umc.cmc.j9guu91a0zqhlj5w8osaf1u9); ficha no [AdoroCinema](https://www.adorocinema.com/filmes/filme-1000015150/) |
| 92a053b1dd93 | P D (ano incerto, 97 min) | Não identificado | Fora do JSON, como pede o plano. Título e duração não bastam. |

A diferença de 1 minuto nos dois filmes de 111 min é de arredondamento (1h50 nas lojas).

## Situação das imagens

Pendentes. A rede da sessão de QA bloqueia os servidores de arte (is1-ssl.mzstatic.com, a.ltrbxd.com, mkt.brasilparalelo.com.br). Por isso `capas.json` continua sem entradas: o plano exige que o pôster exista em `/art/capas/ID.jpg` e nenhum ID entra sem imagem conferida.

Fontes previstas, todas arte de divulgação do distribuidor:

- Forjado na Guerra e O Último Guerrilheiro: arte da Apple TV Brasil (pôster e fundo 16:9).
- Meu Nome é Enéas: cartaz da Brasil Paralelo (via site oficial ou Letterboxd).
- IA Rebelde: arte da Netflix ainda não localizada numa fonte estável; pode ficar de fora.
