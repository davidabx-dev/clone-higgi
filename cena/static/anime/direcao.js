"use strict";

// A direção é texto opcional. As mesmas frases vão para a revisão e para o pedido.
const Direcao = (() => {
  const opcoes = {
    estilo: {
      hibrido: ["Anime 2D + 3D", "Anime cinematográfico em cores. Desenhe rostos, silhuetas e impactos à mão em 2D. Use 3D com cel shading para dar volume ao cenário, aos metais e aos destroços. Unifique contornos, sombras e luz refletida. Preserve o traço de anime em todos os ângulos."],
      realista: ["Anime realista", "Anime 2D com anatomia natural, musculatura sob tensão, expressão nos olhos, tecido com inércia e luz refletida pelo ambiente. Dê peso ao corpo e profundidade à paisagem com sombras desenhadas."],
      sakuga: ["Sakuga", "Animação 2D fluida, com poses fortes, desenhos intermediários expressivos, rastros desenhados nos movimentos rápidos e um quadro de impacto nos contatos decisivos."],
      shonen: ["Shōnen", "Anime shōnen desenhado à mão, contornos firmes e sombras bem recortadas."],
      retro: ["Retrô anos 90", "Anime dos anos 90, pintura em acetato, cenários detalhados e granulação de filme."],
      manga: ["Mangá P&B", "Mangá em preto e branco, tinta expressiva, retículas e linhas de velocidade."],
      cyber: ["Cyberpunk", "Anime cyberpunk, luzes de néon, reflexos coloridos e sombras profundas."],
    },
    camera: {
      flutuante: ["Flutuante", "A câmera flutua à altura do ombro e acompanha o lutador em arco, mantendo o oponente à vista. Desce junto ao pé de apoio e sobe com o golpe. Ao recuar, revela a paisagem em profundidade. Detritos passam rente à lente enquanto o horizonte se move devagar."],
      volta: ["Órbita 360°", "Complete uma volta de 360 graus em torno da luta em movimento. Comece e termine do mesmo lado. Preserve as posições relativas, o olhar dos adversários e a direção dos golpes."],
      rasante: ["Rasante", "Deslize perto do chão seguindo os pés, desvie dos destroços e suba para enquadrar o contato de corpo inteiro."],
      aerea: ["Perseguição aérea", "Persiga por cima do ombro, mergulhe entre os destroços e suba para revelar a trajetória dos lutadores em plano geral."],
      dinamica: ["Dinâmica", "A câmera acompanha os deslocamentos e se aproxima no instante do impacto."],
      lateral: ["Travelling lateral", "Travelling lateral contínuo com os lutadores em quadro."],
      orbital: ["Orbital", "A câmera descreve um arco ao redor dos lutadores, mantendo a ação visível."],
      fixa: ["Plano fixo", "Plano geral fixo, sem cortes, com os personagens de corpo inteiro."],
    },
    golpes: {
      ascendente: ["Chute ascendente", "No corpo a corpo, o lutador desvia de um direto, prende o pulso e baixa o centro de gravidade. Gira sobre o pé de apoio e lança um chute ascendente sob a guarda. O adversário bloqueia com os antebraços, perde o apoio e reage no ar. Mostre a recuperação e o pouso."],
      tecnica: ["Trocação técnica", "Encadeie fintas, desvios curtos, aparos de pulso, cotoveladas e joelhadas. Mostre a transferência de peso dos pés ao quadril e ao punho. Cada defesa abre o ângulo do próximo contra-ataque."],
      aerea: ["Combate aéreo", "Um impacto lança o rival pelos ares. Ele recupera o eixo em rotação, bloqueia o ataque seguinte no ar e devolve um chute giratório. Ambos amortecem o pouso antes de acelerar outra vez."],
      dupla: ["Dois contra um", "O parceiro sinaliza e entra por baixo enquanto o outro ataca por cima. O defensor intercepta o golpe baixo, protege a têmpora com o antebraço livre, salta a rasteira e gira para escapar. Os três reagem ao mesmo tempo."],
      fisica: ["Peso e reação", "Dê peso a cada gesto do roteiro. Mostre o pé de apoio, a rotação dos quadris, a reação ao contato e a recuperação do equilíbrio. O adversário lê a ação e responde sem esperar parado."],
    },
    ritmo: {
      explosivo: ["Explosivo", "Comece em movimento. Alterne rajadas supersônicas com breves desacelerações no instante do contato. Retome a velocidade no recuo e ligue os movimentos sem interromper a ação."],
      rapido: ["Acelerado", "Movimentos rápidos e pausas breves nas poses de impacto."],
      crescente: ["Crescente", "O ritmo começa contido e acelera até o clímax."],
      preciso: ["Cadenciado", "Movimentos cadenciados, com antecipação e recuperação visíveis."],
      lento: ["Câmera lenta", "Câmera lenta contínua, destacando as expressões e o movimento dos tecidos."],
    },
    cenario: {
      devastacao: ["Devastação", "Amplie a destruição a cada choque. Rachaduras viram crateras, blocos inteiros se desprendem e uma frente de pressão percorre a paisagem até o horizonte. Mantenha os danos e a trajetória dos fragmentos entre planos. Poeira e destroços passam à frente e atrás da luta sem esconder os golpes."],
      montanha: ["Montanhas", "Os impactos escavam a encosta. Rochas giram, colidem e se partem. Avalanches percorrem os vales ao fundo enquanto a pressão abre as nuvens sobre as cristas. Preserve as crateras anteriores."],
      cidade: ["Cidade", "Os impactos trincam o asfalto, quebram vidraças em sequência e vergam vigas. Estilhaços refletem a ação e continuam caindo. Os danos se propagam pela avenida."],
      local: ["Danos locais", "Faça poeira, terra e pequenos fragmentos reagirem aos apoios e aos impactos. Preserve as marcas deixadas no chão e a estrutura da paisagem."],
    },
    efeito: {
      impacto: ["Impacto e som", "Ondas de pressão deformam o ar. Sincronize respiração, vento, pancadas secas e o som dos materiais se rompendo. Antes do maior impacto, abafe o ambiente por um instante e faça o grave chegar com a onda de choque."],
      aura: ["Aura de energia", "Auras luminosas seguem a trajetória dos personagens e iluminam as superfícies próximas."],
      raios: ["Relâmpagos", "Arcos elétricos curtos iluminam o cenário a cada choque."],
      vento: ["Ondas de ar", "Ondas de pressão deslocam o ar ao redor dos personagens."],
      natural: ["Naturais", "Apenas efeitos físicos do ambiente, sem poderes luminosos."],
    },
  };
  const cinema = {
    estilo: "hibrido", camera: "flutuante", golpes: "ascendente",
    ritmo: "explosivo", cenario: "devastacao", efeito: "impacto",
  };

  function montar({ texto, ajustes, etapas = [], semSangue = false }) {
    const partes = [texto.trim()];
    if (ajustes) {
      const frases = Object.entries(opcoes).map(([id, grupo]) => grupo[ajustes[id]]?.[1]).filter(Boolean);
      if (frases.length) {
        partes.push(...frases, "Preserve a identidade, o figurino e as proporções de cada personagem. Mantenha a ação em tela cheia, sem legendas, balões ou divisórias.");
      }
      if (semSangue) partes.push("Luta coreografada sem sangue.");
    }
    if (etapas.some((etapa) => etapa.arte === "manga")) {
      partes.push("Anime de luta em movimento contínuo. Mostre um plano por vez, sem bordas de quadrinhos, balões ou texto. Mantenha os lutadores, o cenário e a direção dos golpes coerentes entre os planos.");
    }
    for (const etapa of etapas) {
      partes.push(`${intervalo(etapa)} — ${etapa.nome}. ${etapa.acao}`);
    }
    return partes.filter(Boolean).join("\n");
  }

  function intervalo(etapa) {
    return `${etapa.inicio}–${etapa.fim} s`.replaceAll(".", ",");
  }

  return { opcoes, cinema, montar, intervalo };
})();

if (typeof module !== "undefined") module.exports = Direcao;
