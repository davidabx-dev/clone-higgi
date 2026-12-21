# CENA: mini estúdio de vídeo com Seedance 2.5 (plano)

> "CENA" é um nome provisório. Este arquivo é o plano da plataforma pequena, para a gente alinhar antes de construir.

## O objetivo

Uma plataforma **pequena, rápida e só sua**, que roda no seu computador, para:

- **animar uma imagem** (você ou um personagem que você criar) com o Seedance 2.5;
- usar **vídeo de referência** (por exemplo, um vídeo de luta) para guiar o movimento;
- usar **referências de rosto/personagem** para manter a mesma cara em todas as cenas;
- montar a cena **fatia por fatia**, com cada fatia continuando a anterior;
- **mostrar o preço em dólar antes de gerar** e registrar tudo o que foi gasto do seu saldo (US$ 17).

Ela **não tem** login, banco de dados nem pagamento. Isso fica para a plataforma grande, depois.

---

## O que o Seedance 2.5 aceita (conferido no catálogo oficial do Higgsfield em 29/10/2026)

| Opção | O que existe | Observação |
|---|---|---|
| Duração | **de 4 a 30 segundos** (qualquer valor inteiro) | 10, 15 e 30 s funcionam ✅ |
| Qualidade | **480p, 720p e 1080p** | ✅ 1080p confirmado na documentação do console. **4K não existe** no 2.5 |
| Imagem inicial e final | 1 de cada | Modo "Animar imagem" |
| Referências | até 30 imagens, 10 vídeos e 10 áudios | ✅ Confirmado na documentação do console |
| Áudio gerado | ligado/desligado | Falta ver se desligar deixa mais barato |
| Proporção | 16:9, 9:16, 1:1, 21:9… | Para Reels/TikTok o ideal é 9:16 |
| **Continuar vídeo** (Extend) | Pega um vídeo e continua a cena | É assim que funciona o "fatia por fatia" ✅ |
| **Editar vídeo** (Edit) | Muda um vídeo existente com um prompt | Útil para corrigir uma fatia sem refazer tudo |

Fontes: a documentação do console que você colou (`prompts-imagem/resultado/txt.txt`), `higgsfield-ai/app-templates` e `docs.higgsfield.ai`.

### Preços reais (documentação oficial, antes de descontos)

Seedance 2.5, 16:9, sem vídeo de entrada:

| Qualidade | 5 s | 10 s | 15 s | 30 s |
|---|---|---|---|---|
| 480p | US$ 1,03 | US$ 2,06 | US$ 3,08 | US$ 6,17 |
| 720p | US$ 2,31 | US$ 4,62 | US$ 6,93 | US$ 13,87 |
| 1080p | US$ 5,69 | US$ 11,37 | US$ 17,06 | US$ 34,12 |

- Com vídeo de entrada (Referências com vídeo, Continuar vídeo), os segundos de entrada também são cobrados, a 0,6×.
- Genjutsu: por segundo do vídeo de movimento: US$ 0,318 (480p), US$ 0,681 (720p), US$ 1,632 (1080p).
- Com os seus descontos (30% Seedance, 50% Genjutsu, 15% Genjutsu Light), 5 s em 480p custam:
  Genjutsu Light US$ 0,21 · Seedance 2.5 US$ 0,72 · Genjutsu US$ 0,80.
- O caso dos US$ 20,43 que apareceu na tela: Genjutsu 720p com um vídeo de 30 s, a preço de tabela. Agora isso é bloqueado.

---

## Sobre "copiar o rosto" e o Genjutsu

- O **Genjutsu** (o "jujutsu" que você citou) é **transferência de movimento**: ele pega o **movimento de um vídeo** e aplica no personagem da sua imagem. Ele não copia o rosto.
- Para **manter o seu rosto**, o caminho é a **imagem inicial + referências de rosto** no Seedance 2.5.
- Para você **lutar seguindo um vídeo de luta**, há dois caminhos para testar (os dois baratos, em 480p e curtos):
  - **A)** Seedance 2.5 com a sua imagem + o vídeo de luta como referência;
  - **B)** Genjutsu: a sua imagem (1 a 8 imagens) + o vídeo de luta (4 a 30 s). ✅ Está na API (`higgsfield/genjutsu/motion-transfer/v1.0`).
    Existe também o **Genjutsu Light** (`higgsfield/genjutsu-light/motion-transfer/v1.0`), quase 4× mais barato e padrão na CENA.
- A gente compara os dois resultados e fica com o melhor.

---

## Controle de gastos (a parte mais importante)

> Uma coisa é **dólar**, outra é **token**. A plataforma gasta **dólar do seu saldo Higgsfield**, a cada vídeo.
> "Token" é o que eu (Claude) gasto enquanto **construo** a plataforma. Depois de pronta, ela não usa Claude nenhum.

1. **Preço antes de gerar.** A API tem um endpoint `/estimate` que diz o preço exato em US$ para aquela configuração. Consultar é **grátis**.
2. **Confirmação sempre.** Nada é gerado sem você ver o valor e clicar em "Confirmar".
3. **Tabela de qualidade × duração.** A tela mostra quanto custaria em 480p, 720p e 1080p para 5, 10, 15 e 30 s.
4. **Rascunho barato primeiro.** O padrão é testar em 480p e curto; só depois de aprovar você gera a versão final.
5. **Teto rígido e corte do vídeo.** US$ 1 por vídeo e US$ 3 por dia (no `.env.local`): acima disso a CENA bloqueia, sem botão para passar por cima. E todo vídeo enviado é cortado em 5 s antes de subir, porque vídeo de entrada é cobrado por segundo.
6. **Registro de tudo.** Cada geração é anotada (data, configuração, custo, resultado) e somada no painel "Gastos".
7. **Falhou ou foi bloqueado = não cobra.** Isso está na documentação oficial: geração com falha ou bloqueada pela moderação é reembolsada automaticamente.
8. **Download automático.** O Higgsfield apaga os vídeos **7 dias** depois de prontos, então a plataforma baixa cada vídeo para a pasta `saidas/` assim que fica pronto.
9. **O saldo vence em 1 ano.** Também está na documentação: o saldo adicionado expira um ano depois.

---

## Assistente de roteiro (para a IA entender a cena certinho)

Em vez de um texto solto, a tela pede a cena em partes, e a plataforma monta o prompt final:

- **Personagens**: quem é quem ("o homem da imagem inicial", "o oponente de moletom cinza").
- **Cenário e luz**: lugar, hora, clima.
- **Fatias com tempo**: o que acontece em cada trecho (0–5 s, 5–10 s…).
- **Câmera**: aproximação lenta, câmera acompanhando, câmera lenta, giro…
- **Estilo**: filme de ação de Hollywood, cinema chinês, anime japonês…

Exemplo do prompt que a plataforma montaria (em inglês, porque os modelos entendem melhor):

```
Cinematic action film, night, rain-soaked rooftop in a neon-lit city. The man from the start image, in a black training outfit, faces an opponent in a grey hoodie.
0–3s: slow push-in, both fighters circle each other, rain backlit by neon.
3–7s: the man blocks a punch and answers with a fast spinning kick, the camera follows in a tracking shot.
7–10s: low-angle slow motion as the opponent stumbles back, water splashing from the floor.
10–15s: the man resets to a guard stance, breathing hard, the camera orbits 180 degrees around him.
Realistic martial-arts choreography, Hollywood stunt-film lighting, 35mm film grain, shallow depth of field, no blood.
```

---

## Moderação: o que passa e o que não passa

- A moderação é do Higgsfield e do modelo; **a gente não consegue desligar**. Se bloquear, você não paga.
- **Luta cinematográfica sem sangue** costuma passar. Violência explícita (sangue, ferimentos) tende a ser bloqueada.
- **O seu rosto**: pode, é você.
- **Personagens que você criar**: podem.
- **Rosto de pessoa real** (famoso ou não) sem autorização: a gente **não faz**, e esse tipo de pedido costuma ser bloqueado.

---

## Como ela vai ser feita (simples e leve)

- Feita em **Python**, como você pediu, sem precisar instalar nada a mais. Fica na pasta `cena/` (veja `cena/LEIA-ME.md`).
- A chave fica no arquivo `cena/.env.local` **só no seu PC**, na linha `HF_KEY=key_id:key_secret`.
  **Não mande a chave no chat**: eu crio o arquivo, abro no Bloco de Notas e você cola.
- Os vídeos ficam em `cena/saidas/` e o histórico de gastos em `cena/dados/geracoes.json`.
- Abre com dois cliques em `cena/INICIAR.bat` (o navegador abre em `http://localhost:8765`).

## Etapas

| # | Etapa | Situação | Gasto no Higgsfield |
|---|---|---|---|
| 1 | Imagens de protótipo (pasta `prompts-imagem/`) | ✅ feito | US$ 0 |
| 2 | Plataforma completa: comando, confirmação de preço, limites, gastos, fatias, Genjutsu | ✅ feito e testada em modo simulado | US$ 0 |
| 3 | Colocar a chave no `.env.local` e conferir o preço real com o `/estimate` | falta | US$ 0 |
| 4 | Primeiro teste de verdade: rascunho 480p de 5 s | falta | ≈ US$ 1,03 |
| 5 | Teste A × B: Seedance com vídeo de referência × Genjutsu | falta | ≈ US$ 2 a 3 |

## Perguntas para você

1. **Nome**: fica "CENA" ou você tem outro?
2. **Formato principal**: 16:9 (YouTube) ou 9:16 (Reels/TikTok)?
3. **Limite de gasto**: qual o máximo por vídeo e por dia que a plataforma deve deixar passar sem perguntar de novo?
