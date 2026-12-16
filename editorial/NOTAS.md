# Fichas editoriais · notas e limitações

Arquivo: `editorial/filmes.json`, objeto indexado pelo `id` de 12 caracteres de `src/films.json`.
Base: 57 filmes no catálogo, 55 com ficha. Pesquisa feita em 16/12/2026, uma página por filme, sem downloads nem scraping em massa.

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

## Itens omitidos

- **Lilo & Stitch (860dd8e1ff6c)**: o catálogo diz 2025, mas a duração de 85 min corresponde à animação de 2002 (o filme de 2025 tem 108 min). Sem saber qual arquivo é, a ficha ficou de fora.
- **Pinóquio (bfb2c7d1b5e7)**: não foi possível identificar qual Pinóquio de 2024 com 88 min é este. Sem ficha.
- **Hot Wheels AcceleRacers**: a fonte lista o elenco da série inteira, não por filme; o elenco foi repetido nos quatro. País omitido (produção da canadense Mainframe com a Mattel, sem país declarado na fonte).
- **Bambi**: a fonte não traz elenco principal; só a direção supervisora.

## Campos não preenchidos

- `certificate`: só em Coração Selvagem. A fonte primária (ClassInd, Ministério da Justiça) não foi consultada filme a filme; preencher a partir dela num segundo passe.
- `trailer`: nenhum. Não foi possível confirmar de forma confiável, a partir deste ambiente, que um vídeo do YouTube é de canal oficial. Melhor deixar vazio do que apontar para cópia de terceiros.
- `intro` e `credits`: nenhum. Exigem conferência no arquivo de vídeo, que não foi usado aqui.
