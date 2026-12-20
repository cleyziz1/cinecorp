# Séries no Google Drive

## Adicionar uma série

1. Na mesma pasta que contém Animes, abra Séries. Envie a pasta completa da série. Use o título e, se houver versões com o mesmo nome, o ano de estreia entre parênteses.
2. Separe as temporadas em pastas ou indique a temporada no nome de cada episódio. O código do arquivo tem prioridade. O leitor percorre até três níveis abaixo da pasta de cada série.
3. Abra Séries no CineCorp. A página consulta o catálogo a cada minuto enquanto está visível e fora do player. O botão de atualização reutiliza o índice por até 30 segundos. Uma primeira leitura extensa pode levar mais tempo. O Worker também confere a pasta no alarme do catálogo.

| Caminho de exemplo dentro de Séries | Resultado |
| --- | --- |
| Horizonte (2020)/Temporada 1/01 - Partida.mkv | Temporada 1, episódio 1 |
| Horizonte (2020)/Season 02/E03.mp4 | Temporada 2, episódio 3 |
| Horizonte (2020)/Horizonte.S03E04.mkv | Temporada 3, episódio 4 |
| Horizonte (2020)/3x05.mp4 | Temporada 3, episódio 5 |
| Horizonte (2020)/Especiais/01.mp4 | Especial 1 |

Arquivos sem número recebem os números disponíveis pela ordem natural dos nomes. Prefira códigos explícitos para evitar associações incorretas. Quando duas cópias têm a mesma temporada e o mesmo episódio, prevalece a maior resolução reconhecida. O progresso acompanha o arquivo selecionado.

## Fichas e legendas

O leitor procura um título exato e único no TMDB usando a configuração existente TMDB_TOKEN. Também consulta o Cinemeta quando necessário. As consultas enviam o título pesquisado aos provedores. Uma correspondência ambígua pode deixar a ficha incompleta. Título, sinopse, imagem, duração e data aparecem conforme a disponibilidade de dados. Sem correspondência, a reprodução continua disponível pelo nome local.

As imagens locais têm prioridade. Use capa.jpg e fundo.jpg na pasta do título, capa.jpg na pasta da temporada e S01E01.jpg para um episódio. Também são aceitos PNG e WebP. Coloque S01E01.pt-BR.srt ou S01E01.vtt junto ao vídeo. O menu de áudio do player permite escolher outras legendas.

## Integração e validação

- GET /api/series fornece shows, checked e issues. A lista só inclui episódios indexados. GET /api/series-cover/:id resolve imagens do índice. O Worker armazena o índice em páginas próprias de library-v1 e preserva a leitura anterior se houver erro de rede.
- As rotas de reprodução, progresso e salas recebem o identificador de 12 caracteres do episódio. A interface usa a autenticação do CineCorp e o mesmo player de filmes. Favoritos usam a biblioteca local por perfil.
- O catálogo estático antigo e seus registros continuam preservados fora desta interface. Não há migração de histórico entre fontes. A suíte histórica de séries estáticas não valida a nova tela.
- Para publicar, integrar antes o player do PR #58 e validar o Worker antes do frontend. A reversão do PR de Séries retoma a interface anterior sem apagar as pastas do Drive.

### Testar sem dados de produção

Execute npm ci, npm test, npm run build e node qa/browser-series.mjs. O teste visual automatizado usa Chrome, FFmpeg, o build local e respostas simuladas. Para validar o player em duas janelas use node qa/browser-playback.mjs com FFmpeg.

## Créditos do catálogo anterior

- **Os Vampiros** (Les Vampires, 1915–1916), dez episódios, domínio público.
- **Caminandes**, três episódios, CC BY 3.0 (1 e 3) e CC BY-SA 3.0 (2), da Blender Foundation.

Ordem, duração, licença e endereço foram lidos na API do Wikimedia Commons em 17/12/2026. Os títulos dos episódios de Os Vampiros em português são traduções livres. Nenhuma classificação indicativa é exibida, pois a fonte não a informa.

## Instalação

`public/manifest.webmanifest` e `public/install/` atendem Android, iOS e computadores. Não há service worker, portanto não existe cache novo de mídia, URLs assinadas ou respostas privadas. O app instalado precisa de internet. Os nomes dos menus variam com a versão do navegador.

