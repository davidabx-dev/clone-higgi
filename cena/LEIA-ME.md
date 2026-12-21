# CENA: como usar

Estúdio de vídeo que roda no seu computador. O **Estúdio** reúne Seedance 2.5 e Genjutsu.
A área **Anime** usa o Kling 4.5 Preview para montar cenas de luta por texto ou imagem.

## Abrir e fechar

- **Abrir:** dois cliques em `INICIAR.bat`. Abre uma janela preta (é a CENA funcionando) e o navegador em `http://localhost:8765`.
- **Fechar:** feche a janela preta.

## Montar uma luta de anime

[Ver uma captura da tela com início e fim](../prompts-imagem/resultado/cena-anime-luta-v10.png)

1. Abra [ANIME_SIMULADO.bat](ANIME_SIMULADO.bat) para testar sem cobrança em `http://localhost:8799/anime`. O atalho [ANIME.bat](ANIME.bat) abre a mesma tela com a configuração normal. Confira o selo **Modo real** ou **Simulado** no topo.
2. Em **Imagem para vídeo**, selecione **Início** e, se desejar, **Fim**. Também dá para selecionar dois arquivos de uma vez no início ou arrastá-los juntos. Confira a ordem nos botões da prévia e use **Inverter** se necessário. Para criar a cena apenas por escrito, escolha **Texto para vídeo** e o formato.
3. Para uma paisagem 16:9, prefira duas imagens horizontais com a mesma proporção. Se precisar, escolha **Enquadrar 16:9** em cada uma. Mova com o mouse, toque ou setas e ajuste o zoom. O tamanho mostrado corresponde ao recorte. **Aplicar recorte** usa somente a área visível. **Usar original** desfaz o ajuste. Os arquivos de origem ficam intactos.
4. Escreva em **Meu prompt**. **Ampliar** abre um campo maior. **Luta de cinema** sugere anime 2D com volume 3D, câmera flutuante, chute ascendente, ritmo explosivo, devastação progressiva e efeitos sonoros. Use **Limpar ajustes** e selecione apenas o que quiser. **Anime realista** é outra opção em **Estilo**. A direção acrescenta instruções ao texto e não garante um resultado específico do modelo.
5. Selecione **45 s · 1080p** para ajustar duração e qualidade de uma vez, ou configure os dois controles separadamente. **Ver prompt** mostra o texto final, as imagens e as dimensões antes de qualquer upload. **Editar tudo como texto** permite alterar as sugestões. Ao aplicar, a CENA desliga as adições para não repeti-las. **Só meu prompt** desliga a direção e a coreografia, mantendo o que você digitou.
6. Em **Simulado**, clique em **Simular vídeo** e **Simular sem custo** para conferir fila e download. O MP4 fictício tem 5 s de barras coloridas. Em **Modo real**, **Consultar preço** já envia o texto e os arquivos selecionados à Higgsfield. O botão **Gerar** na confirmação solicita a geração paga. Confira o total antes de confirmar. O rascunho de 480p também é pago no modo real.

**Se você tem páginas de mangá**, os dois campos representam o começo e o fim do vídeo. Uma página inteira pode aparecer em tela. Menções com `@` no texto não vinculam imagens nessa aba. Para organizar uma sequência de quadros, use **Importar mangá**. Escolha o sentido de leitura, confira os recortes e descreva os movimentos. **Montar cena** usa o primeiro recorte, o último opcional e as demais ações por escrito. O controle **Incluir no prompt** da coreografia determina se as etapas entram no pedido.

O navegador guarda os roteiros e os ajustes por endereço. Os arquivos precisam ser escolhidos novamente após recarregar. As portas 8799 e 8765 têm armazenamentos separados. Para transferir o texto montado, use **Copiar prompt** na simulação e **Só meu prompt** ao colar no modo real. A opção **Sem sangue** é uma orientação de texto e a moderação do provedor continua valendo.

## Consultar várias páginas sem alterar os quadros de início e fim

Arraste as páginas para **Páginas de referência** ou clique em **Adicionar ou arrastar páginas**. Clique numa miniatura para escrever com o desenho ao lado. Use as setas para navegar, **Ver largura** para ler detalhes e **Mover** para ajustar a ordem. **Aplicar texto** salva o roteiro. As imagens de consulta ficam nesta aba e saem da lista ao recarregar. Se já estiver em **Importar mangá**, use **Só referências** para consultar as páginas sem montar a coreografia.

Os arquivos dessa lista não entram na cotação nem na geração da CENA. Para usar as imagens como referências visuais no próprio [Kling 4.5 Preview](https://higgsfield.ai/ai/video?model=kling_4_5_preview), clique em **Usar no site do Kling**. Selecione até seis páginas e copie a versão do roteiro destinada ao site. Escolha **Reference**, anexe manualmente os arquivos lá e substitua as marcações numeradas pelas menções reais com `@`. A [cobrança do site e da API é separada](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-the-higgsfield-api).

## Colocar a sua chave (para gerar de verdade)

1. Abra o arquivo `.env.local` (nesta pasta) no Bloco de Notas. Se ele não existir (por exemplo, depois de baixar
   do GitHub), copie o `.env.example` e renomeie a cópia para `.env.local`.
2. Na linha `HF_KEY=`, cole a sua chave do Higgsfield no formato `key_id:key_secret`
   (console.higgsfield.ai → API keys).
3. Salve, feche a CENA e abra de novo.

**Nunca mande a chave para ninguém** (nem no chat). Quem tiver a chave gasta o seu saldo.

Sem chave, a CENA roda em **MODO SIMULADO** (faixa amarela no topo): dá para testar tudo,
nada é enviado e nada é cobrado. O "vídeo" gerado é uma tela de barras coloridas.

## Os modos

| Aba | Para que serve | Endpoint |
|---|---|---|
| Animar imagem | Anima a sua foto (ou de um personagem). Pode ter imagem final | `bytedance/seedance-2.5/image-to-video` |
| Referências | Rosto/personagem + vídeo de luta como referência de movimento | `bytedance/seedance-2.5/reference-to-video` |
| Continuar vídeo | Continua uma fatia pronta ("fatia por fatia") | `bytedance/seedance-2.5/video-extend` |
| Genjutsu | Copia o movimento de um vídeo para o seu personagem. **Light** (padrão, bem mais barato, usa até 15 s) ou **Normal** (4 a 30 s) | `higgsfield/genjutsu-light/motion-transfer/v1.0` e `higgsfield/genjutsu/motion-transfer/v1.0` |
| Só texto | Gera só pelo roteiro | `bytedance/seedance-2.5/text-to-video` |
| Anime · Texto para vídeo | Roteiro obrigatório, formato à escolha | `kling-video/v4.5-preview/text-to-video` |
| Anime · Imagem para vídeo | Início obrigatório, fim e roteiro opcionais. O formato segue a imagem de início. | `kling-video/v4.5-preview/image-to-video` |

## Quanto custa (documentação oficial, antes de descontos)

**Kling 4.5 Preview.** Na tabela de 16/12/2026, 10 s de rascunho em 480p custam US$ 0,49 e 10 s em 1080p direto custam US$ 1,97. A estimativa é a duração multiplicada pela tarifa escolhida. Consulte as páginas do modelo para [texto](https://open.higgsfield.ai/models/kling-video/v4.5-preview/text-to-video/playground) e [imagem](https://open.higgsfield.ai/models/kling-video/v4.5-preview/image-to-video/playground).

Seedance 2.5, vídeo 16:9, sem vídeo de entrada:

| Qualidade | 5 s | 10 s | 15 s | 30 s |
|---|---|---|---|---|
| 480p | US$ 1,03 | US$ 2,06 | US$ 3,08 | US$ 6,17 |
| 720p | US$ 2,31 | US$ 4,62 | US$ 6,93 | US$ 13,87 |
| 1080p | US$ 5,69 | US$ 11,37 | US$ 17,06 | US$ 34,12 |

- **Não existe 4K** no Seedance 2.5 (vai até 1080p).
- Com **vídeo de entrada** (Referências com vídeo e Continuar vídeo), os segundos do vídeo de entrada **também são cobrados**, mas com desconto (0,6×).
- **Genjutsu** cobra por segundo do vídeo de movimento: US$ 0,318 (480p), US$ 0,681 (720p), US$ 1,632 (1080p).
  O **Genjutsu Light** cobra US$ 0,05 (480p), US$ 0,10 (720p) e US$ 0,20 (1080p) por segundo, **contando 2 vezes**:
  o vídeo que entra e o vídeo que sai (um trecho de 5 s conta 10 s).
- A CENA usa o preço consultado na API quando ela retorna um valor em dólares.
- **Cotação pela regra.** Se vier apenas a regra de cobrança, como ocorre com o Genjutsu, a CENA calcula
  pela regra (conferindo a taxa no texto que a API manda) e a confirmação mostra "até US$ X" (sem desconto) e quanto
  deve sair com o seu desconto. O teto confere o valor **sem** desconto, para nunca estourar.
  Exemplos em 480p: Light com 10 s, até US$ 1,00 (saiu US$ 0,85 de verdade); Normal com 30 s, até US$ 9,54
  (deve sair ≈ US$ 4,77). O Normal de 30 s em 720p (até US$ 20,43) continua bloqueado pelo teto.

Exemplo para uma cena de 5 s com descontos de 30% no Seedance, 50% no Genjutsu e 15% no Genjutsu Light.

| Modelo | 480p | 720p |
|---|---|---|
| Genjutsu Light | US$ 0,42 | US$ 0,85 |
| Seedance 2.5 | US$ 0,72 | US$ 1,62 |
| Genjutsu | US$ 0,80 | US$ 1,70 |

## As proteções do seu saldo

- A confirmação mostra o preço ou o limite pela regra. Se ele subir antes do envio, a CENA pede nova confirmação.
- As duas telas compartilham os limites `TETO_POR_VIDEO_USD` e `TETO_POR_DIA_USD`. Sem configuração, os padrões são US$ 1,00 e US$ 3,00. O histórico simulado usa um saldo de teste independente do real.
- **Corte do vídeo:** todo vídeo enviado é cortado em 5 s (`SEGUNDOS_DO_VIDEO_DE_ENTRADA`) antes de subir,
  e você escolhe o trecho: até 15 s (o Light só usa 15 s) ou, no Genjutsu Normal, até 30 s. Só o trecho é cobrado. O corte usa a placa de vídeo do notebook (5 s ficam prontos em
  ~2 s; 15 s em ~5 s). Se ela não conseguir, corta pelo processador, mais devagar.
- O rascunho do Seedance força 480p por 5 s. O do Kling usa 480p e preserva a duração escolhida.
- **Falhou, foi bloqueado ou cancelou na fila = não cobra.**
- **Download automático:** cada vídeo pronto vai para a pasta `saidas/`, porque o Higgsfield apaga em 7 dias.
- **Saldo:** a API do Higgsfield não informa o saldo da conta. Clique no **Saldo**, no topo, e digite o valor que
  aparece no site (por exemplo, depois de uma recarga). A CENA desconta o que gerar depois disso. O saldo não trava
  a geração: se faltar dinheiro, o Higgsfield recusa o pedido sem cobrar e a CENA avisa "Saldo insuficiente".

## Onde fica cada coisa

| Pasta/arquivo | O que tem |
|---|---|
| `saidas/` | Os vídeos prontos |
| `dados-simulado/` e `saidas-simulado/` | Histórico, arquivos e MP4 dos testes locais |
| `dados/geracoes.json` | O histórico de gerações e gastos |
| `dados/erros.log` | Os erros que apareceram (para entender o que deu errado) |
| `.env.local` | A sua chave e os limites (não compartilhe) |

## Dicas para cenas de luta

- Escreva o roteiro em **fatias com tempo** (`0–5s: ...`, `5–10s: ...`), de preferência em **inglês**.
- Confira se o aviso de formato sumiu após enquadrar as imagens e se a câmera acompanha o movimento que descreveu.
- Use **o seu rosto** ou **personagens que você criou**. Rosto de outra pessoa real sem autorização, não.
- Confira o tempo e o prompt no storyboard local antes de considerar uma geração paga.

## Para quem for mexer no código

- `logica.py`: preços, modos e montagem do pedido (testes em `tests/`: `python -m unittest discover -s tests`).
- `higgsfield.py`: conversa com a API (e o modo simulado).
- `app.py`: servidor local. `static/`: a tela.
- Em `static/anime/` ficam a tela de luta e as artes. O arquivo `static/comum.js` atende às duas áreas.
