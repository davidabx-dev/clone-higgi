# CENA — relatório de estudo

Atualizado em 19/12/2026. O servidor e as duas interfaces desta cópia declaram a versão `10`.

## Entenda o projeto em dois minutos

A **CENA** é um estúdio de vídeo individual que roda no computador e abre no navegador. Você escolhe um modo, envia imagens ou um vídeo de referência, escreve o roteiro e confere o preço em dólares antes de confirmar a geração. O aplicativo acompanha a fila, guarda o resultado em MP4 e permite escolher um clipe pronto para continuar a cena.

O código do aplicativo fica em [`cena/`](cena/). O servidor Python cuida da mídia, dos preços, da fila e do histórico. Há duas telas em HTML, CSS e JavaScript. **Estúdio** (`/`) usa Seedance 2.5 para animar, gerar ou continuar vídeos e Genjutsu para aplicar o movimento de um vídeo ao personagem das imagens. **Anime** (`/anime`) é uma mesa de direção de lutas para o Kling 4.5 Preview. Os dois fluxos compartilham o servidor e o orçamento. As gerações reais são executadas pela API do Higgsfield.

**Para explorar sem gastar**, abra [`cena/ANIME_SIMULADO.bat`](cena/ANIME_SIMULADO.bat). Ele inicia diretamente em Anime com `--simulado --anime --porta 8799`. Os cliques de geração nesse processo passam pelo cliente fictício e as saídas vão para pastas de teste. A instrução do usuário nesta implementação foi preservar todo o saldo.

[Ver a tela de Anime no Chrome](prompts-imagem/resultado/cena-anime-luta-v10.png) · Versão 10 em modo simulado, com as imagens do exemplo. [Captura anterior da versão 8](prompts-imagem/resultado/cena-anime-simulado.png).

Para abrir a área com a configuração normal, use [ANIME.bat](cena/ANIME.bat). Antes de clicar em **Consultar preço**, verifique o selo no topo. Em modo real essa etapa envia as imagens e o prompt. A cobrança depende da confirmação de geração.

Para entender por que há três números de preço, siga **estimativa enquanto edita → cotação na confirmação → valor lançado no histórico local**. Esses números podem divergir. A cotação pode vir em dólares da API ou ser calculada a partir da regra do modelo. O valor lançado no histórico vem da cotação utilizada no envio.

## Onde começar a leitura

| Arquivo | O que explica |
| --- | --- |
| [`PLATAFORMA.md`](PLATAFORMA.md) | Plano inicial, objetivo de criar cenas por fatias e preocupação com o gasto. |
| [`cena/LEIA-ME.md`](cena/LEIA-ME.md) e [`cena/INICIAR.bat`](cena/INICIAR.bat) | Guia de uso e inicialização no Windows. O `.bat` entra na própria pasta e chama `python app.py`. |
| [`cena/app.py`](cena/app.py) | Ponto de entrada em `main`, rotas em `Handler` e fluxo em `Estudio`. Configuração, cortes, cotação, envio, acompanhamento e download passam aqui. |
| [`cena/logica.py`](cena/logica.py) | Catálogo `MODOS`, montagem do prompt e do pedido, duração, limites de mídia, cálculo de preço e regras de gasto. As funções de preço podem ser estudadas sem internet. |
| [`cena/higgsfield.py`](cena/higgsfield.py) | `ClienteHiggsfield` fala com a API. `ClienteSimulado` imita a cotação e a fila e cria um MP4 de teste com FFmpeg. |
| [`cena/banco.py`](cena/banco.py) | Persiste gerações e reservas em JSON. `Banco.gasto_por_dia` explica o que entra no painel de gastos. |
| [`cena/static/index.html`](cena/static/index.html), [`app.js`](cena/static/app.js) e [`estilo.css`](cena/static/estilo.css) | Interface em português. Comando à esquerda, player e fatias no centro, gastos à direita no desktop. CSS responsivo e JavaScript sem etapa de build. |
| [`index.html`](cena/static/anime/index.html), [`anime.js`](cena/static/anime/anime.js) e [`anime.css`](cena/static/anime/anime.css) | Aba Anime com início, fim, texto, prévia, cotação e histórico. |
| [`direcao.js`](cena/static/anime/direcao.js) e [`imagens.js`](cena/static/anime/imagens.js) | Instruções opcionais de luta, composição do roteiro, leitura das imagens e recorte local em 16:9. |
| [`manga.js`](cena/static/anime/manga.js) e [`quadros.js`](cena/static/anime/quadros.js) | Organização das páginas, recortes, ações e tempos da coreografia. |
| [`cena/static/comum.js`](cena/static/comum.js) | Comunicação HTTP, verificação do modo, upload, versão da interface, estados da fila, rótulos e valores usados pelas duas telas. |
| [`test_logica.py`](cena/tests/test_logica.py) e [`test_api_e_corte.py`](cena/tests/test_api_e_corte.py) | Exemplos reproduzíveis do contrato dos modos, preços, reservas, casos de resposta da API e corte. |
| [`cena/tests/test_kling.py`](cena/tests/test_kling.py) | Exemplos de texto e imagem enviados pelo usuário, regras próprias do Kling, cotação simulada e concorrência entre abas. |
| [`prompts-imagem/LEIA-ME.md`](prompts-imagem/LEIA-ME.md) e [`resultado/txt.txt`](prompts-imagem/resultado/txt.txt) | Prompts e imagens de protótipo, mais uma cópia da documentação do console usada durante a implementação. |

### Modos disponíveis no código

| Aba e chave interna | O que usa | Caminho na API Higgsfield |
| --- | --- | --- |
| Animar imagem · `imagem` | Imagem inicial obrigatória, imagem final e roteiro opcionais. A proporção segue a imagem inicial. | `bytedance/seedance-2.5/image-to-video` |
| Referências · `referencias` | Pelo menos uma imagem ou um vídeo. Aceita até 30 imagens, 10 vídeos e 10 áudios. | `bytedance/seedance-2.5/reference-to-video` |
| Continuar vídeo · `continuar` | Vídeo base e roteiro obrigatórios. Aceita imagens de referência. O vídeo base pode vir de um upload ou de uma fatia pronta. | `bytedance/seedance-2.5/video-extend` |
| Só texto · `texto` | Roteiro obrigatório. A tela oferece controle de proporção e áudio gerado. | `bytedance/seedance-2.5/text-to-video` |
| Genjutsu Light · `genjutsu_light` | Opção inicial na aba Genjutsu. Trecho de movimento de 4 a 15 s, 1 a 8 imagens do personagem e roteiro opcional. | `higgsfield/genjutsu-light/motion-transfer/v1.0` |
| Genjutsu Normal · `genjutsu` | Trecho de movimento de 4 a 30 s, 1 a 8 imagens do personagem e roteiro opcional. | `higgsfield/genjutsu/motion-transfer/v1.0` |
| Anime por texto · `kling_texto` | Roteiro obrigatório e proporção escolhida. | `kling-video/v4.5-preview/text-to-video` |
| Anime por imagem · `kling_imagem` | Imagem inicial obrigatória, imagem final e texto opcionais. A proporção segue a primeira imagem. | `kling-video/v4.5-preview/image-to-video` |

Em Seedance a duração escolhida vai de 4 a 30 s e as resoluções disponíveis são 480p, 720p e 1080p. **Rascunho barato** força 480p e 5 s em Seedance. Em Genjutsu ele força 480p e a duração continua seguindo o vídeo. O roteiro é um campo de texto com prévia. `montar_prompt` acrescenta o estilo escolhido e a instrução de conteúdo quando marcada a opção **Sem sangue**. A execução e a moderação da geração ficam com o provedor. A faixa **Fatias da cena** mostra clipes do histórico. **Continuar daqui** usa o clipe escolhido como base de uma nova geração.

### Como a luta vira um pedido para o Kling

1. Em [`anime.js`](cena/static/anime/anime.js), `trocarModo` mantém dois roteiros independentes. Em um perfil novo, a tela abre no modo de imagem com campo vazio e adições desligadas. Ajustes antigos continuam disponíveis. Os arquivos e URLs não são persistidos pelo editor.
2. A seleção de dois arquivos preenche início e fim na ordem recebida. **Inverter** troca as posições. No modo de imagem, a API recebe `image_url` e, se houver fim, `end_image_url`. Enquadrar em 16:9 cria um PNG local da área escolhida. O controle de proporção por texto só vale no modo `kling_texto`. As menções com @ não associam referências nesse fluxo.
3. `Quadros.sequencia` distribui o tempo pelos pesos das etapas. **Importar mangá** aceita duas ou mais páginas e também uma página isolada. Ao montar a sequência, o primeiro e, se escolhido, o último recorte ficam vinculados à ordem. Os demais entram como ações no texto. `Direcao.montar` reúne o prompt digitado, as escolhas ativas e as etapas incluídas. A prévia mostra esse mesmo texto.
4. `consultarCotacao` guarda os parâmetros. No modo real, a primeira cotação envia os arquivos e o texto ao provedor. A mesma seleção reaproveita as URLs. Após confirmar, a CENA refaz a cotação, verifica os limites e solicita a geração.
5. Em [`logica.py`](cena/logica.py), `prompt_da_entrada` preserva o texto mostrado e `montar_pedido` define os campos. O cliente HTTP existente envia o JSON ao mesmo caminho dos exemplos em Python. Isso mantém o fluxo de cotação, fila, cancelamento e download da CENA sem instalar outro SDK.

Os dois exemplos de 10 s em 1080p produzem estes corpos em [`test_kling.py`](cena/tests/test_kling.py), na ordem texto e imagem.

```json
{"draft": false, "prompt": "A cinematic scene at sunset", "duration": 10, "resolution": "1080p", "aspect_ratio": "16:9"}
```

```json
{"draft": false, "duration": 10, "image_url": "https://example.com/input.jpg", "resolution": "1080p"}
```

O rascunho usa `draft: true` e omite `resolution`. A duração de 3 a 45 s continua valendo. A área Anime oferece geração direta em 1080p e rascunho em 480p. Não há finalização automática nem pedido extra. As páginas de [texto para vídeo](https://open.higgsfield.ai/models/kling-video/v4.5-preview/text-to-video/playground) e [imagem para vídeo](https://open.higgsfield.ai/models/kling-video/v4.5-preview/image-to-video/playground) foram as referências públicas. Os formatos foram conferidos localmente. A aceitação de cada opção pela conta real permanece sem teste.

## Como uma geração passa pela CENA

| Etapa | Rotas e funções | Comportamento |
| --- | --- | --- |
| Abrir | `GET /`, `GET /anime`, `GET /static/...`, `GET /api/estado` | Mostra os arquivos estáticos e lê versão, modo real ou simulado, tetos, saldo estimado, gastos dos últimos sete dias e histórico. A tela confere a versão do servidor. |
| Preparar mídia | `POST /api/upload`, `POST /api/cortar` | Recebe os bytes, guarda o original e associa uma URL de entrada. O corte posterior usa o `id_local` do original e o intervalo escolhido. |
| Acompanhar a estimativa | `entradaAtual()` ou `parametros()` → `POST /api/tabela` | Calcula localmente preço por segundo, total por qualidade, descontos configurados e bloqueios. Funciona enquanto o formulário ainda está incompleto. |
| Ver a confirmação | `POST /api/estimar` → `Estudio.estimar` | Valida os campos obrigatórios, monta o pedido do modelo e consulta `POST /estimate/{path}` em modo real. O modal mostra a origem da cotação, o saldo projetado e o valor a confirmar. |
| Enviar | `POST /api/gerar` → `Estudio.gerar` | Recalcula a cotação, verifica os limites e compara com `usd_confirmado`. Se aprovado, grava a reserva antes de enviar. O cliente reutiliza a mesma chave de idempotência nas tentativas desse envio. |
| Esperar | `Estudio.acompanhar`, `GET /api/estado`, `POST /api/cancelar` | O servidor consulta a fila do provedor. A tela lê o estado local a cada 3 s com trabalhos em andamento e a cada 15 s no restante do tempo. O cancelamento está disponível enquanto a geração está na fila. |
| Ver e continuar | `GET /saidas/...`, `POST /api/fatia-base` | O player prefere o MP4 local. A rota da fatia reaproveita o link remoto enquanto há margem de validade ou reenvia a cópia local quando preciso. |

**Mídia.** O servidor aceita JPG, PNG, WEBP, GIF, MP4 e WAV, com limite de 300 MiB por arquivo. Com `ffprobe` e `ffmpeg` disponíveis e a duração legível, o upload MP4 recorta inicialmente o começo do vídeo, com padrão de 5 s. O seletor de trecho vai até 15 s na maioria dos modos e até 30 s no Genjutsu Normal. O recorte reduz o lado maior para até 1280 px, preservando a proporção. O código tenta Intel Quick Sync e usa `libx264` no processador quando o caminho por GPU falha ou está indisponível. Sem medição ou ferramenta de corte, o upload inicial pode seguir com o arquivo original. No modo real, selecionar ou recortar a mídia já pode enviá-la ao Higgsfield, antes do clique de confirmação da geração. O cliente pede uma URL de upload, faz `PUT` e usa a URL pública retornada no pedido do modelo. [`app.py`](cena/app.py) · [`higgsfield.py`](cena/higgsfield.py)

**Execução local.** O servidor usa `ThreadingHTTPServer` em `127.0.0.1`. O navegador costuma abrir `http://localhost:8765`. O frontend manda `X-Cena: 1` nas operações POST e o servidor verifica endereço e origem. O primeiro `/api/estado` fixa o modo daquela página. Os POST que podem enviar arquivos ou pedidos incluem `X-Cena-Simulado`. Se a aba tiver sido aberta em outro modo, o servidor recusa a operação com HTTP 409. A estimativa local de tabela fica disponível sem chamar o provedor. [`app.py`](cena/app.py) · [`comum.js`](cena/static/comum.js)

**Preferências.** O navegador usa `localStorage` por endereço e porta. O Estúdio usa `cena-preferencias-v2` e Anime usa `cena-anime-v1` para roteiros, etapas e ajustes. Arquivos e links de upload ficam fora das preferências. Se recarregar a página, selecione o arquivo outra vez. A página de Anime usa fontes do sistema e artes locais. A de Estúdio referencia Google Fonts. [`app.js`](cena/static/app.js) · [`anime.js`](cena/static/anime/anime.js)

### O que a CENA chama de preço, teto e saldo

- **Seedance.** A estimativa local usa a área-padrão de 16:9, a resolução e os segundos gerados. Com vídeo de entrada, soma a duração da mídia à duração gerada e aplica o fator de tarifa `0.6` à conta. A confirmação em modo real usa o campo `usd` quando retornado pela API.
- **Genjutsu Normal.** O cálculo local arredonda para cima a duração do vídeo de movimento, com mínimo de 4 s. **Light** soma a duração do trecho ao tempo gerado arredondado. Quatro segundos de entrada no Light dão oito segundos cobrados pela fórmula.
- **Kling 4.5 Preview.** O cálculo local usa US$ 0,049 por segundo de rascunho e US$ 0,197 por segundo em 1080p. A estimativa de 10 s é US$ 0,49 ou US$ 1,97. As tarifas são comuns a [texto](https://open.higgsfield.ai/models/kling-video/v4.5-preview/text-to-video/playground) e [imagem](https://open.higgsfield.ai/models/kling-video/v4.5-preview/image-to-video/playground) na consulta de 16/12. Os descontos do Seedance e do Genjutsu ficam restritos a suas famílias.
- **Cotação pela regra.** Se a API responder apenas com `pricing_description` em Genjutsu ou Kling, o servidor precisa reconhecer a taxa da resolução no texto. Usa o maior valor entre a taxa retornada e a taxa local e aplica o teto ao total **sem desconto**. Uma cotação inválida ou uma regra ilegível bloqueia o envio. O fluxo REST segue os guias de [autenticação](https://docs.higgsfield.ai/docs/authentication.md) e [cotação e cobrança](https://docs.higgsfield.ai/docs/concepts/billing-and-retention).
- **Limites.** `TETO_POR_VIDEO_USD`, `TETO_POR_DIA_USD` e o saldo estimado são avaliados no servidor antes do envio. `SALDO_INICIAL_USD` vem da configuração. O saldo mostrado é esse valor menos os custos e reservas do histórico local. O console do Higgsfield é a referência para saldo e cobrança efetivos.
- **Configuração.** Os padrões de `ler_config` e do [`.env.example`](cena/.env.example) são US$ 1 por vídeo, US$ 3 por dia, 5 s de corte inicial e porta 8765. A configuração local pode sobrescrever esses números. A captura de 18/11 e o teste do Genjutsu Normal são registros de outra ocasião. Se as chaves de desconto forem omitidas, o código assume zero. Os tetos ativos aparecem em `/api/estado`.

As fórmulas estão em `segundos_cobrados`, `preco_aproximado` e `avaliar_gasto` de [`logica.py`](cena/logica.py). A escolha da fonte e o novo cálculo no envio estão em `Estudio.estimar` e `Estudio.gerar` de [`app.py`](cena/app.py).

### O que fica gravado

- **Modo real.** `cena/dados/entradas/` guarda originais e trechos, `cena/dados/geracoes.json` registra status e valores, `cena/dados/erros.log` reúne erros e `cena/saidas/` recebe os MP4 concluídos. O JSON é atualizado com trava no processo e substituição via arquivo temporário. [`banco.py`](cena/banco.py)
- **Reservas e conclusão.** `enviando`, `queued`, `in_progress` e `sem_resposta` contam a estimativa reservada. `completed` conta `custo_usd`, que `Estudio._concluir` preenche com a estimativa registrada no envio. Falhas, moderação e cancelamento deixam os valores de fora do total. A soma usa a data de criação do pedido. [`banco.py`](cena/banco.py) · [`app.py`](cena/app.py)
- **Reabertura.** Em modo real, a CENA volta a consultar pedidos em fila ou em andamento com `request_id`. Casos em que falta uma resposta conclusiva podem ficar em `sem_resposta`, com reserva e indicação de conferir no console. A conclusão tenta salvar o MP4 localmente. Para reaproveitar a URL de uma fatia, o servidor considera `expires_at` da resposta, ou sete dias após a conclusão na ausência desse campo, com margem de uma hora. O player usa HTTP Range para avançar e voltar pelo arquivo. [`app.py`](cena/app.py)
- **Modo simulado.** Usa `cena/dados-simulado/` e `cena/saidas-simulado/` na inicialização normal. As entradas recebem URLs fictícias e a saída é um MP4 de teste fixo de 5 s. O estado da fila simulada vive em memória durante o processo, embora o histórico fique em JSON. [`app.py`](cena/app.py) · [`higgsfield.py`](cena/higgsfield.py)

## Como testar no Windows

Na raiz `clone-higgi`, é possível rodar os testes e abrir a CENA em modo simulado com estes comandos.

```powershell
Set-Location .\cena
python -B -m unittest discover -s tests -v
node --test tests/test_anime.js tests/test_quadros.js
python -B app.py --simulado --porta 8799
```

A última linha abre `http://localhost:8799`. Adicione `--sem-navegador` para abrir o endereço manualmente. `--simulado` força o cliente de teste mesmo quando há chave configurada. Para gerar o MP4 de teste e testar os recortes, deixe `ffmpeg` e `ffprobe` disponíveis no `PATH`. O servidor e seus testes Python usam a biblioteca padrão. No modo real, a chave é carregada de `cena/.env.local` na variável `HF_KEY`. Os campos de configuração estão documentados em `.env.example`.

Para entrar diretamente na tela de anime, use `python -B app.py --simulado --anime --porta 8799` no lugar da última linha ou o atalho [`ANIME_SIMULADO.bat`](cena/ANIME_SIMULADO.bat). Se a porta já estiver ocupada, o atalho para antes de abrir o navegador. Em uma inicialização bem-sucedida, confira o selo **Simulado** e a confirmação **Simular sem custo**.

## Verificações iniciais da versão 7

| Evidência | Resultado |
| --- | --- |
| Testes Python da versão 7 | **45 passaram** com Python 3.11.9. Cobrem formação do pedido, duração, cotação numérica ou pela regra, tetos, reserva quando falta resposta e corte via CPU com falha da GPU simulada. |
| `node --check cena/static/app.js` | Sintaxe JavaScript validada. |
| Teste HTTP local com `ClienteSimulado` e pastas temporárias | Abriu a página e confirmou a versão `7`. Enviou PNG e MP4 sintéticos. FFmpeg 8.0.1 cortou um vídeo de 7 s para 5 s e depois para 4 s, em 1280×720. A cotação simulada do Light mostrou US$ 0,40 sem desconto e US$ 0,34 esperados. O servidor recusou confirmação abaixo da cotação e geração acima do teto. |
| Ciclo da fila no mesmo teste | Cancelamento em fila, conclusão de outra geração, histórico persistido, MP4 disponível com HTTP `206` e estimativa de continuidade a partir da fatia pronta. O saldo inicial e os tetos usados foram valores de teste. |
| Histórico já existente em `dados/geracoes.json` e `saidas/` | Dois registros `completed` de 29/10/2026 em 480p, um Genjutsu Light de 10 s e um Genjutsu Normal de 30 s. Os dois MP4 estão na pasta, em H.264 a 854×480. O `ffprobe` mediu 10,000 s e 29,709 s respectivamente. O log contém quatro ocorrências antigas em `/api/estimar`. |
| Referências visuais | A [captura de 18/11/2026](<Captura de tela 2026-11-18 214756.png>) mostra **Continuar vídeo** em 1080p por 22 s, com estimativa de US$ 10,51 e indicação de teto excedido. `test_precos_por_qualidade_continuar_video` usa esse caso para conferir a tabela. O [protótipo da confirmação](<prompts-imagem/resultado/Confirmação de geração de cena em vídeo.png>) documenta a intenção visual. Os números e a opção 4K do protótipo são ilustrativos. |

A verificação da versão 7 usou o simulador, mídia sintética e saldo de teste. A análise visual no navegador foi feita na rodada da versão 8, registrada no histórico abaixo. A pasta fornecida estava sem metadados Git. Os arquivos e os artefatos locais foram a base para reconstituir o estado.

## Verificações da versão 10

Em 19/12/2026 passaram 60 testes Python e 10 de JavaScript. O Chrome abriu o editor em larguras de 320 a 1920 px. Os testes em servidor simulado e pastas temporárias cobriram o par de JPGs verticais, inversão, restauração dos originais, recortes 16:9, texto sem fotos, foto única, importação de mangá, edição de roteiro e recuperação das preferências. A revisão ficou local. Com dois recortes, o simulador recebeu dois PNGs e o mesmo texto da prévia em um único pedido de 45 s em 1080p. O teste de clique duplo registrou um envio simulado. O limite diário bloqueou uma segunda geração desse preço após recarregar. O MP4 baixado era um padrão de teste. Não houve geração na Higgsfield nem alteração de saldo real.

## Verificações da versão 8 e pontos para uma próxima leitura

- **Clique de confirmação e pedido.** As duas telas guardam a entrada que foi cotada. `confirmarGeracao` no Estúdio e `confirmar` em Anime enviam essa cópia com o valor confirmado e o modo. O servidor refaz a cotação e recusa aumento, confirmação ausente ou número inválido. [`app.js`](cena/static/app.js) · [`anime.js`](cena/static/anime/anime.js) · [`test_kling.py`](cena/tests/test_kling.py)
- **Comparação de qualidade no modal.** A tabela principal usa `linha.cabe` calculado com saldo, teto diário e teto por vídeo. O modal risca as alternativas pelo preço aproximado da célula e pelo teto por vídeo. A aprovação do botão segue a cotação do servidor. Isso explica por que a marcação de preço pode diferir entre as duas tabelas. [`app.js`](cena/static/app.js) · [`app.py`](cena/app.py)
- **Reserva simultânea.** A nova trava em `Estudio.gerar` protege a última conferência e a reserva no mesmo processo. O teste `test_duas_abas_nao_podem_reservar_o_mesmo_saldo` sincroniza duas cotações de US$ 1,97 com teto diário de US$ 3. Passa uma reserva. A trava não coordena processos diferentes que apontem para o mesmo JSON. [`app.py`](cena/app.py) · [`test_kling.py`](cena/tests/test_kling.py)
- **Plano de outubro e versão atual.** O plano descreve um assistente de roteiro com campos separados e menciona edição de vídeo do modelo. A tela atual oferece um campo de roteiro com estilo e prévia. As chamadas Seedance implementadas são animação de imagem, referências, extensão e texto. Para funcionalidades e limites, consulte o catálogo `MODOS` e as regras atuais. [`PLATAFORMA.md`](PLATAFORMA.md) · [`logica.py`](cena/logica.py)

## Instruções para a próxima IA

> Estude a cópia atual da CENA e complemente este `RELATORIO.md`. Use o resumo para se orientar e confirme os pontos importantes no código, nos testes e nos artefatos da pasta. Escreva em português o que você entendeu, que fluxo seguiu, o que conseguiu reproduzir e o que ainda precisa de verificação. Quando encontrar algo novo ou corrigir uma conclusão anterior, cite o arquivo e a função, a rota ou o teste que sustenta a anotação. Acrescente sua entrada datada ao histórico abaixo.

1. Leia o resumo e abra `PLATAFORMA.md` e `cena/LEIA-ME.md` para entender o objetivo e as decisões anteriores.
2. Escolha um fluxo para seguir de ponta a ponta. Comece por `entradaAtual` em `static/app.js` ou por `montarRoteiro` e `consultarCotacao` em `static/anime/anime.js`. Siga `/api/tabela`, `/api/estimar` e `/api/gerar` em `app.py`, e confira a montagem do pedido em `logica.py`, o cliente em `higgsfield.py` e o registro em `banco.py`.
3. Rode os testes existentes e use o modo simulado com mídia sintética para reproduzir o que precisar. Anote comando, entradas relevantes e resultado. Para valores de configuração, consulte o exemplo ou os campos de estado que interessam. Use evidências sem chaves, URLs assinadas ou mídia pessoal.
4. Preserve as entradas anteriores. Se uma regra mudou, atualize o resumo e acrescente a evidência com data no histórico. Identifique como **leitura do código**, **teste reproduzido**, **artefato histórico** ou **hipótese a confirmar**.

Use este modelo para acrescentar sua entrada no fim do arquivo.

```markdown
### AAAA-MM-DD · Nome da IA ou da sessão

- Escopo estudado e caminhos que abri.
- O que entendi do produto ou do fluxo, com arquivo e função de referência.
- Testes ou verificações que fiz, com comando e resultado.
- Descobertas e correções que complementam as análises anteriores.
- Perguntas ou verificações pendentes, com o ponto de partida no código.
```

## Histórico das análises

### 2026-12-16 · Codex

- Mapeei a CENA da interface ao histórico JSON e documentei a diferença entre estimativa local, cotação e valor registrado.
- Reproduzi o fluxo HTTP simulado em isolamento e conferi os dois MP4 do histórico com `ffprobe`. Associei os valores vistos em uma captura antiga às regras atuais, que podem usar outra configuração.
- Deixei os pontos de continuidade no relatório para a próxima leitura da interface, das tabelas de preço e da reserva de orçamento.

### 2026-12-16 · Codex · Anime de luta e Kling 4.5 Preview

- **Leitura do código.** Segui a página inicial, as funções de cotação, o cliente HTTP e o histórico até o MP4. Mantive o mesmo servidor para que Estúdio e Anime enxerguem as mesmas reservas. O filtro de Anime mostra apenas `kling_texto` e `kling_imagem`. O Estúdio continua exibindo o histórico geral.
- **Implementação.** Acrescentei `/anime`, os dois modos em `MODOS`, a prévia de coreografia e a entrada [`ANIME_SIMULADO.bat`](cena/ANIME_SIMULADO.bat). Corrigi dois pontos registrados na primeira análise. A confirmação reaproveita os parâmetros cotados, e a reserva é revalidada dentro de uma trava. O simulador passou a rodar FFmpeg com `-nostdin` para evitar que a produção do MP4 dependa do terminal aberto.
- **Teste reproduzido.** Na raiz, executei `python -B -m unittest discover -s cena/tests`. Passaram os 45 testes anteriores e os 12 de [`test_kling.py`](cena/tests/test_kling.py), **57 ao todo**. Também executei `node --check` para [`comum.js`](cena/static/comum.js), [`app.js`](cena/static/app.js) e [`anime.js`](cena/static/anime/anime.js).
- **Navegador.** Com Chrome e servidor temporário em modo simulado, abri Estúdio → Anime. Testei as duas entradas, edição e reordenação de etapas, reprodução e tela cheia, preferências, imagem arrastada, confirmação, cancelamento, download e retorno ao histórico geral. Conferi a disposição em larguras de 320 a 1920 px. Ao simular a mudança de modo, o navegador bloqueou o envio e a rota de upload recusou o cabeçalho incompatível.
- **Atalho e arquivo de teste.** Executei uma cópia isolada do BAT com uma chave fictícia e com a abertura do navegador interceptada. Com a porta 8799 ocupada, o programa parou antes de abrir a página. Com a porta livre, pediu para abrir `http://localhost:8799/anime` no simulador. O `ffprobe` confirmou H.264, 854×480 e 5,000 s no MP4 do teste de navegador.
- **Transporte HTTP local.** Testei `ClienteHiggsfield` com um segundo servidor HTTP de teste em `127.0.0.1`, credencial fictícia e conexões externas bloqueadas. Conferi a cotação, os dois JSON, o upload, a chave de idempotência, o acompanhamento e a cópia exata do MP4. Na primeira tentativa, uma recusa de envio no Windows fechou a conexão antes do aviso. Com `descartar_corpo` em [`app.py`](cena/app.py), as 50 recusas seguintes retornaram HTTP 409 sem gravar nem encaminhar os arquivos. O teste `test_upload_de_aba_simulada_recebe_aviso_sem_gravar_ou_encaminhar` cobre essa condição.
- **Limite da verificação.** Foram usados dados fictícios e pastas temporárias. O MP4 produzido é um padrão de teste de 5 s. Não houve geração no Higgsfield. A qualidade do vídeo real, a disponibilidade do modelo para a conta e a cobrança efetiva permanecem sem validação. Em uma nova sessão, use o simulador para repetir os testes sem consumir saldo.

<details>
<summary>Artes originais do storyboard e prompts usados no ImageGen integrado</summary>

As imagens foram criadas com o ImageGen integrado e convertidas para WebP. A capa [`duelo.webp`](cena/static/anime/duelo.webp) serviu de referência para os quatro quadros de [`coreografia.webp`](cena/static/anime/coreografia.webp). O CSS mostra um quadrante por etapa.

**Capa**

```text
Use case: illustration-story. Create ONE original Japanese anime keyframe as a high-end cinematic widescreen still for an animation director's studio. Landscape 16:9 full bleed. Two original adult martial artists in a lightning-fast midair clash on a dark rain-washed rooftop above a distant neon city at night. Dramatic tight medium shot in strict profile. At the left third a fierce athletic young adult woman with dark tousled hair tied in a high flying ponytail and a vivid violet martial arts jacket lunges to the right surrounded by electric violet and cool blue arcs. At the right third an athletic adult man with tousled ivory hair and a billowing black sleeveless jacket lined with burnt orange lunges left surrounded by blazing tangerine energy. Their fists wrapped in dark cloth touch precisely in the center at chest level with a small white-hot flash, an eruption of sparks and distinct diagonal speed lines. Exactly two fighters. Both faces clearly readable, intense expressions, correct anatomy, heads well inside the frame, silhouettes sharply separated with rim light. Cinematic perspective with flowing fabric, sharp ink contour, confident graphic cel shadows, rich saturated purples against fiery orange, deep near-black indigo sky, subtle grain, beautifully painted background, high-end theatrical sakuga frame. No typography, no writing, no UI, no logos, no border or split panels, no blood or wounds, no weapons, no resemblance to known characters.
```

**Coreografia**

```text
Use case: illustration-story. Use the attached anime keyframe as exact character design reference for an original anime storyboard. Generate a borderless 2 by 2 contact sheet, overall 16:9 landscape, exactly four equal 16:9 rectangular stills, no gaps, no margins, no borders, no text. Straight split precisely halfway across height and width. All quadrants are gorgeous, individually composed, high production hand-drawn cinematic Japanese cel animation, saturated colors, clean strong silhouettes and sharp faces. Characters are original adults, a dark-haired athletic woman with a high flowing ponytail and violet jacket on the left with purple lightning, and an ivory-haired athletic man in a black sleeveless jacket with orange trim on the right with orange fire. Rainy rooftop with neon city lights like reference. Top-left frame: panoramic tense standoff, camera low at a distance, the two fighters full-body apart looking at each other in silhouette, wet rooftop reflections, deep blue sky, luminous pink city and huge moon between them. Top-right frame: dynamic close-up on the woman's face as she bursts towards the right from left to right, violet aura and horizontal speed streaks, fluttering ponytail across left edge, purple dominates; just the woman. Bottom-left frame: very tight action macro on the two cloth-wrapped fists meeting at the center surrounded by violet electric arcs and a bright golden explosion of orange sparks, no faces visible. Bottom-right frame: the white-haired man slides back on one knee with his palm braced on the roof, hair silhouetted by vivid burnt orange energy swirling in the air and a spray of water, city bokeh visible. Distinct camera and composition in every panel, crops should work as small thumbnails. No weapons, no injuries, no superimposed overlays, no letters, no captions.
```

</details>
