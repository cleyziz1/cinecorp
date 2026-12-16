# Fichas editoriais · notas e limitações

Arquivo: `editorial/filmes.json`, objeto indexado pelo `id` de 12 caracteres de `src/films.json`.
Base: 61 títulos (57 de `src/films.json` e 4 Barbies que só aparecem na API pública), 60 com ficha e 47 com trailer. Pesquisa feita em 16/12/2026, uma consulta por título, sem downloads nem scraping em massa.

## Fontes

- Direção, elenco e país vêm do quadro de informações da página do filme na Wikipédia em inglês (campo `source`), salvo onde indicado abaixo.
- Elenco é o original em inglês (ou idioma original). Nas animações são as vozes originais, não a dublagem brasileira.
- `saga` e `order` só aparecem quando a ordem de lançamento é clara. Velozes e Furiosos usa a numeração dita no próprio artigo (1, 3, 4 e 7). Homem-Aranha foi dividido por série (Sam Raimi, O Espetacular, MCU), porque não há uma numeração única aceita.

## Identificações que dependeram da sinopse

O catálogo usa o título brasileiro. Nestes casos a correspondência foi confirmada pela sinopse e por veículo brasileiro:

- Devoradores de Estrelas = Project Hail Mary (2026).
- Ponto Sem Retorno = The Dog Stars (Ridley Scott, 2026), confirmado por Omelete e AdoroCinema.
- Coração Selvagem = Heart of the Beast (David Ayer, 2026). Ficha tirada do AdoroCinema, que também informa a classificação 14 anos.
- Minions & Monstros = Minions & Monsters (2026). Direção e vozes vêm do anúncio da Illumination publicado pela AWN; país não confirmado.
- Tom & Jerry Uma Aventura no Museu = Tom and Jerry: Forbidden Compass (2025). Só a direção foi incluída (Box Office Mojo); elenco e país não estavam claros. A duração listada lá (104 min) difere da do catálogo (99 min).
- Batman A Queda do Morcego - Parte 1 = Batman: Knightfall – Part 1 (2026). Direção e elenco da página oficial da DC, que não informa os papéis.

## Seis fichas da segunda passada

- **Barbie e o Portal Secreto (eb614be8d74b)** = Barbie and the Secret Door (2014, 81 min). Wikipédia; AdoroCinema confirma o título brasileiro e a direção.
- **Barbie e as Sapatilhas Mágicas (9f3458f2c302)** = Barbie in the Pink Shoes (2013). Direção e elenco pelo JustWatch Brasil (título brasileiro, 2013, Owen Hurley); a lista da franquia na Wikipédia confirma a direção. País não informado na fonte.
- **Barbie: A Princesa e a Pop Star (589d83a21656)** = Barbie: The Princess & the Popstar (2012). Só existe um filme com esse título. A Wikipédia dá 75 min e a lista da API diz 86 min; a diferença ficou registrada, a identidade não muda.
- **Barbie Butterfly: A Nova Aventura em Fairytopia (f860acc3d2b6)** = Barbie Mariposa (2008, 75 min, Conrad Helten). O AdoroCinema lista "Barbie Butterfly: Uma Aventura em Fairytopia" com essa direção; ano e duração batem. Ficha pelo TMDB, sem país.
- **Pinóquio (bfb2c7d1b5e7)** = Pinocchio (Disney, 1940). O cartaz do catálogo é a Edição Platinum de 70º aniversário da Disney e a duração de 88 min é a do filme de 1940. O ano 2024 no catálogo parece ser a data da cópia, não do filme; vale corrigir no catálogo (não alterado aqui).
- **Lilo & Stitch (860dd8e1ff6c)**: continua sem ficha. Ano 2025, sinopse e cartaz (live-action) apontam para o filme de 2025 (108 min), mas a duração de 85 min é a da animação de 2002. Para decidir falta conferir o arquivo de vídeo: duração real ou a primeira cena (animação ou live-action).
- **Hot Wheels AcceleRacers**: a fonte lista o elenco da série inteira, não por filme; o elenco foi repetido nos quatro. País omitido (produção da canadense Mainframe com a Mattel, sem país declarado na fonte).
- **Bambi**: a fonte não traz elenco principal; só a direção supervisora.

## Campos não preenchidos

- `certificate`: só em Coração Selvagem. A fonte primária (ClassInd, Ministério da Justiça) não foi consultada filme a filme; preencher a partir dela num segundo passe.
- `trailer`: 47 de 61. Ver seção abaixo.
- `intro` e `credits`: nenhum. Exigem conferência no arquivo de vídeo, que não foi usado aqui.

## Trailers

Cada link foi conferido em 16/12/2026 pelo oEmbed do YouTube: vídeo disponível (HTTP 200), título do vídeo e canal. Só entraram canais oficiais do estúdio ou da distribuidora, com selo de verificado: Universal Pictures Brasil, Sony Pictures Brasil, Walt Disney Studios BR, Warner Bros. Pictures Brasil, Paramount Brasil, Netflix Brasil, 20th Century Studios Brasil, Imagem Filmes, Marvel Brasil, Barbie Português (Mattel), e os canais globais Pixar, Marvel Entertainment, The Fast Saga, LAIKA Studios, Walt Disney Animation Studios, Disney UK, Disney Australia & New Zealand, Warner Bros. Entertainment, WB Kids, Harry Potter, Sony Pictures Entertainment, Sony Pics at Home, 20th Century Studios e Barbie.

- 30 trailers são em português (dublados ou legendados). Os demais são o trailer original do estúdio, usados quando o canal brasileiro não tinha o vídeo.
- Alguns são de relançamento ou edição doméstica do mesmo filme: Procurando Nemo (3D), Bambi (Diamond Edition), Gigantes de Aço (Blu-ray), Clube da Luta (#TBT). Looney Tunes e Barbie e o Portal Secreto são teasers.
- Canais de agregadores (ingresso.com, ONE Media, Space Trailers, Rotten Tomatoes, Movieclips, KinoCheck) foram descartados mesmo quando verificados.

Sem trailer oficial encontrado (14): Hércules, Stitch! O Filme, Robôs, Pinóquio, O Corcunda de Notre Dame, O Resgate do Soldado Ryan, Lilo & Stitch (identidade em aberto), Barbie: Escola de Princesas, Por Água Abaixo, os quatro Hot Wheels AcceleRacers e Barbie Butterfly. Para esses só havia cópias de terceiros, capturas de VHS, filmes completos ou trailers de outra versão (Pinóquio de 2022, Mariposa de 2013).

## Verificação

Exportação limpa desta branch com `npm ci`: `npm run audit:catalog` sem itens inválidos (2 alertas antigos do catálogo: Carros e Pinóquio sem backdrop/nota), `npm test` 42/42, `npm run build` ok, `npm run lint` ok. Nenhum teste usou produção ou login.
