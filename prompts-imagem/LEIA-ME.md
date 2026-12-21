# Prompts das imagens de protótipo

Estes prompts servem para uma IA de imagem **desenhar como a plataforma vai ficar**, antes de qualquer código.
Você gera as imagens, me manda de volta, e eu construo a plataforma seguindo o visual que você aprovar.

## Os arquivos

| Arquivo | O que a imagem mostra |
|---|---|
| `01-tela-principal.md` | A visão geral: painel de comando, o vídeo no meio, as "fatias" da cena e os gastos |
| `02-painel-de-comando.md` | O close no comando + a tela "Confirmar geração" com o preço de cada qualidade |

## Como usar

1. Abra o arquivo e copie **só o bloco de texto em inglês** (fica entre as linhas com três crases).
2. Cole numa IA de imagem que seja **boa com texto**. As melhores para tela de app hoje:
   - ChatGPT (gerador de imagem dele)
   - Nano Banana Pro ou GPT Image 2 (dá para usar dentro do próprio Higgsfield)
3. Peça no formato **16:9** (horizontal), na maior qualidade que tiver.
4. Se algum texto sair torto, tudo bem: é só uma referência de visual, não precisa ficar perfeito.
5. Salve as imagens na pasta `prompts-imagem/resultado/` (ou arraste para o chat) e me avise.

## Coisas que você pode mudar antes de colar

- **Nome "CENA"**: é provisório. Troque pelo nome que quiser em todos os lugares do prompt.
- **Cor de destaque** (`#FF4D2E`, vermelho-alaranjado): escolhi para combinar com cena de luta e para **não ficar parecido com o Higgsfield** (que usa verde-limão).
- **Proporção do vídeo**: o prompt mostra 16:9 (YouTube). Se o foco for Reels/TikTok, troque por 9:16.

## Atenção: os valores em dólar da imagem são de exemplo

Os preços que aparecem nas imagens (US$ 1,35 etc.) são **inventados só para o desenho**.
Os preços reais vêm da própria API do Higgsfield (endpoint `/estimate`, que é grátis), e a gente
vai montar a tabela real quando você configurar a chave. Veja o `PLATAFORMA.md` na raiz.
