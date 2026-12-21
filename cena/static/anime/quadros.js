"use strict";

// Geometria dos recortes em coordenadas da página reduzida. A imagem original
// só é usada para extrair o recorte de saída. Não há upload nesta etapa.
const Quadros = (() => {
  function desenhar(imagem, x, y, largura, altura, limite) {
    const escala = Math.min(1, limite / Math.max(largura, altura));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(largura * escala));
    tela.height = Math.max(1, Math.round(altura * escala));
    const ctx = tela.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(imagem, x, y, largura, altura, 0, 0, tela.width, tela.height);
    return tela;
  }

  async function pagina(arquivo) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(arquivo.type) || !arquivo.size) {
      throw new Error("Escolha páginas JPG, PNG ou WebP com conteúdo.");
    }
    const imagem = new Image();
    imagem.src = URL.createObjectURL(arquivo);
    try {
      await imagem.decode();
      const tela = desenhar(imagem, 0, 0, imagem.naturalWidth, imagem.naturalHeight, 1200);
      return { imagem, tela, nome: arquivo.name, arquivo };
    } catch {
      throw new Error("Não foi possível abrir a página " + arquivo.name + ".");
    } finally {
      URL.revokeObjectURL(imagem.src);
    }
  }

  function recortar(quadro, limite = Infinity) {
    const { pagina: { imagem, tela }, x, y, w, h } = quadro;
    const sx = imagem.naturalWidth / tela.width;
    const sy = imagem.naturalHeight / tela.height;
    return desenhar(imagem, x * sx, y * sy, w * sx, h * sy, limite);
  }

  function arquivo(tela, nome) {
    return new Promise((resolve, reject) => tela.toBlob((blob) => {
      if (!blob) return reject(new Error("Não foi possível salvar o recorte. Tente uma página menor."));
      resolve(new File([blob], nome, { type: blob.type }));
    }, "image/png"));
  }

  // Procura corredores claros contínuos entre áreas com traço. Se uma faixa
  // separa a página em linhas, analisa as colunas dentro de cada linha.
  function detectar(tela, direitaPrimeiro) {
    const W = tela.width, H = tela.height;
    const pixels = tela.getContext("2d").getImageData(0, 0, W, H).data;
    const tinta = new Uint8Array(W * H);
    for (let i = 0; i < tinta.length; i++) {
      const p = i * 4;
      tinta[i] = pixels[p] + 2 * pixels[p + 1] + pixels[p + 2] < 4 * 222 ? 1 : 0;
    }
    const minimoX = Math.max(12, Math.round(W * .10));
    const minimoY = Math.max(12, Math.round(H * .075));
    function projecao({ x, y, w, h }, linhas) {
      const contagem = new Uint16Array(linhas ? h : w);
      for (let j = 0; j < h; j++) {
        const inicio = (y + j) * W + x;
        for (let i = 0; i < w; i++) contagem[linhas ? j : i] += tinta[inicio + i];
      }
      return contagem;
    }
    function faixas(area, linhas) {
      const valores = projecao(area, linhas);
      const comprimento = linhas ? area.w : area.h;
      const minimo = linhas ? minimoY : minimoX;
      const folga = Math.max(2, Math.round((linhas ? H : W) * .004));
      const vazio = (n) => n <= comprimento * .006;
      const borda = (p, passo) => {
        for (let d = 0; d < folga * 3; d++) {
          if (valores[p + passo * d] > comprimento * .16) return true;
        }
        return false;
      };
      const partes = [];
      let inicio = 0;
      for (let p = 0; p < valores.length;) {
        if (!vazio(valores[p])) { p++; continue; }
        const antes = p;
        while (p < valores.length && vazio(valores[p])) p++;
        if (p - antes < folga || antes - inicio < minimo || valores.length - p < minimo) continue;
        if (!borda(antes - 1, -1) || !borda(p, 1)) continue;
        partes.push([inicio, antes]);
        inicio = p;
      }
      partes.push([inicio, valores.length]);
      return partes.map(([a, b]) => linhas
        ? { ...area, y: area.y + a, h: b - a }
        : { ...area, x: area.x + a, w: b - a });
    }
    function dividir(area) {
      const linhas = faixas(area, true);
      if (linhas.length > 1) return linhas.flatMap(dividir);
      const colunas = faixas(area, false);
      if (colunas.length > 1) {
        if (direitaPrimeiro) colunas.reverse();
        return colunas.flatMap(dividir);
      }
      return [area];
    }
    // Remove só margens externas quase brancas. Se uma página não tem traço
    // suficiente, deixa a pessoa decidir os recortes manualmente.
    const toda = { x: 0, y: 0, w: W, h: H };
    const linhas = projecao(toda, true), colunas = projecao(toda, false);
    const x = colunas.findIndex((n) => n > H * .012), y = linhas.findIndex((n) => n > W * .012);
    const w = colunas.findLastIndex((n) => n > H * .012) - x + 1;
    const h = linhas.findLastIndex((n) => n > W * .012) - y + 1;
    if (x < 0 || y < 0 || w < minimoX || h < minimoY) return [toda];
    return dividir({ x, y, w, h });
  }

  // Arredonda os pontos de corte acumulados. Assim o fim de um plano é
  // exatamente o início do próximo, mesmo com sete quadros em 45 segundos.
  function sequencia(etapas, segundos) {
    const total = etapas.reduce((soma, etapa) => soma + etapa.peso, 0);
    let peso = 0;
    return etapas.map((etapa) => {
      const inicio = Math.round(segundos * peso * 100 / total) / 100;
      peso += etapa.peso;
      const fim = Math.round(segundos * peso * 100 / total) / 100;
      return { ...etapa, inicio, fim };
    });
  }

  return { pagina, detectar, recortar, arquivo, sequencia };
})();

if (typeof module !== "undefined") module.exports = Quadros;
