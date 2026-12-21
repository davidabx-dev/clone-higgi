"use strict";

// Leitura e enquadramento no navegador. Nenhum destes controles faz upload.
const Imagens = (() => {
  const formatos = [[16, 9], [9, 16], [1, 1], [4, 3], [3, 4], [21, 9], [3, 2], [2, 3], [4, 5], [5, 4]];
  const razao = (foto) => foto.largura / foto.altura;

  function formato(foto) {
    if (!foto) return "Da imagem";
    const par = formatos.find(([w, h]) => Math.abs(razao(foto) * h / w - 1) < .01);
    return par ? par.join(":") : foto.largura > foto.altura ? "Paisagem" : "Vertical";
  }

  function aviso(inicio, fim) {
    if (!inicio) return fim ? "Falta a imagem inicial." : "";
    const avisos = [];
    if (inicio.altura > inicio.largura) {
      avisos.push("O início é vertical. Para paisagem, enquadre em 16:9 ou use uma imagem horizontal.");
    }
    if (fim && Math.abs(razao(fim) / razao(inicio) - 1) > .01) {
      avisos.push("Os formatos são diferentes. O fim pode sofrer cortes.");
    }
    return avisos.join(" ");
  }

  async function ler(arquivo) {
    if (!arquivo) return null;
    if (!TIPOS_OK.includes(arquivo.type) || !arquivo.type.startsWith("image/")) {
      throw new Error("Escolha um arquivo JPG, PNG, WebP ou GIF.");
    }
    if (!arquivo.size || arquivo.size > 300 * 1024 * 1024) {
      throw new Error("Escolha uma imagem válida de até 300 MB.");
    }
    const previa = URL.createObjectURL(arquivo);
    const foto = new Image();
    foto.src = previa;
    try {
      await foto.decode();
      return { arquivo, previa, largura: foto.naturalWidth, altura: foto.naturalHeight, url: null };
    } catch {
      URL.revokeObjectURL(previa);
      throw new Error("Não foi possível abrir " + arquivo.name + ". Confira se a imagem está íntegra.");
    }
  }

  // O centro fica em coordenadas do original. Mesmo após vários ajustes, há só um recorte.
  function area(largura, altura, zoom, centroX, centroY) {
    const escala = Math.floor(Math.min(largura / 16, altura / 9) / zoom);
    if (escala < 1) throw new Error("A imagem é pequena demais para esse enquadramento.");
    const w = escala * 16, h = escala * 9;
    const x = Math.round(Math.max(0, Math.min(largura - w, centroX - w / 2)));
    const y = Math.round(Math.max(0, Math.min(altura - h, centroY - h / 2)));
    return { x, y, w, h };
  }

  function ligarCorte(aplicar) {
    const dialogo = $("#enquadramento");
    const tela = $("#area-corte");
    const zoom = $("#zoom-corte");
    const salvar = $("#aplicar-corte");
    const restaurar = $("#original");
    let fonte, original, chave, recorte, arraste;

    function desenhar(cx, cy) {
      recorte = area(fonte.naturalWidth, fonte.naturalHeight, zoom.valueAsNumber, cx, cy);
      const { x, y, w, h } = recorte;
      const ctx = tela.getContext("2d");
      ctx.clearRect(0, 0, tela.width, tela.height);
      ctx.drawImage(fonte, x, y, w, h, 0, 0, tela.width, tela.height);
      $("#tamanho-corte").textContent = w + " × " + h;
      zoom.style.setProperty("--progresso", (zoom.value - 1) / Math.max(1, zoom.max - 1) * 100 + "%");
    }
    function mover(dx, dy) {
      desenhar(recorte.x + recorte.w / 2 - dx, recorte.y + recorte.h / 2 - dy);
    }
    zoom.oninput = () => mover(0, 0);
    tela.onpointerdown = (e) => {
      tela.setPointerCapture(e.pointerId);
      arraste = { x: e.clientX, y: e.clientY };
    };
    tela.onpointermove = (e) => {
      if (!arraste || !tela.hasPointerCapture(e.pointerId)) return;
      mover((e.clientX - arraste.x) * recorte.w / tela.clientWidth,
        (e.clientY - arraste.y) * recorte.h / tela.clientHeight);
      arraste = { x: e.clientX, y: e.clientY };
    };
    tela.onlostpointercapture = () => { arraste = null; };
    tela.onkeydown = (e) => {
      const passo = e.shiftKey ? 1 : Math.max(1, Math.round(recorte.w * .025));
      const setas = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] };
      if (!Object.hasOwn(setas, e.key)) return;
      e.preventDefault();
      mover(...setas[e.key]);
    };

    async function confirmar(recortar) {
      const fechar = dialogo.querySelector("[data-fechar]");
      salvar.disabled = restaurar.disabled = fechar.disabled = true;
      try {
        let arquivo = original;
        let ajuste = null;
        if (recortar) {
          const saida = document.createElement("canvas");
          const { x, y, w, h } = recorte;
          saida.width = w;
          saida.height = h;
          saida.getContext("2d").drawImage(fonte, x, y, w, h, 0, 0, w, h);
          arquivo = await Quadros.arquivo(saida, original.name.replace(/\.[^.]*$/, "") + "-16x9.png");
          ajuste = { original, zoom: zoom.valueAsNumber, cx: x + w / 2, cy: y + h / 2 };
        }
        await aplicar(chave, arquivo, ajuste);
        dialogo.close();
      } catch (erro) {
        mensagem("#erro-corte", erro.message);
      } finally {
        salvar.disabled = restaurar.disabled = fechar.disabled = false;
      }
    }
    salvar.onclick = () => confirmar(true);
    restaurar.onclick = () => confirmar(false);
    dialogo.oncancel = (e) => { if (salvar.disabled) e.preventDefault(); };
    dialogo.onclose = () => {
      fonte = original = arraste = null;
      tela.getContext("2d").clearRect(0, 0, tela.width, tela.height);
    };

    return async function abrir(posicao, foto) {
      const anterior = foto.ajuste;
      const arquivo = anterior?.original || foto.arquivo;
      const img = new Image();
      const link = URL.createObjectURL(arquivo);
      img.src = link;
      try {
        await img.decode();
        if (editor[posicao] !== foto || document.querySelector("dialog[open]") || !porImagem()) return;
        chave = posicao;
        original = arquivo;
        fonte = img;
        const largura = img.naturalWidth, altura = img.naturalHeight;
        zoom.max = Math.max(1, Math.min(8, Math.floor(Math.min(largura / 16, altura / 9))));
        zoom.value = anterior?.zoom || 1;
        restaurar.hidden = !anterior;
        $("#titulo-corte").textContent = (posicao === "imagem" ? "Início" : "Fim") + " em 16:9";
        mensagem("#erro-corte");
        desenhar(anterior?.cx ?? largura / 2, anterior?.cy ?? altura / 2);
        dialogo.showModal();
        tela.focus();
      } catch (erro) {
        mensagem("#erro-editor", erro.message);
      } finally {
        URL.revokeObjectURL(link);
      }
    };
  }

  return { formato, aviso, ler, area, ligarCorte };
})();

if (typeof module !== "undefined") module.exports = Imagens;
