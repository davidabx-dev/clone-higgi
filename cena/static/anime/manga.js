"use strict";

// As páginas só existem nesta aba. Aplicar transfere os planos para o editor,
// sem chamar as rotas de upload, cotação ou geração.
const manga = (() => {
  const dialogo = $("#manga");
  const canvas = $("#m-pagina");
  const lista = $("#m-quadros");
  const paginas = [];
  let quadros = [];
  let atual = null;
  let ativo = null;
  let arraste = null;
  let ocupado = false;

  const usarFinal = () => quadros.length > 1 && $("#m-final").checked;
  const segundos = () => $("#m-duracao").valueAsNumber;
  const rtl = () => $("#m-sentido").value === "rtl";
  const erro = (msg) => mensagem("#m-erro", msg);
  const novo = (pagina, area) => ({ pagina, ...area, acao: "", peso: 2 });

  function abrir(arquivos = []) {
    pausar();
    $("#video").pause();
    erro();
    dialogo.showModal();
    if (arquivos.length) adicionar(arquivos);
    else render();
  }

  async function trabalhar(acao) {
    if (ocupado) return;
    ocupado = true;
    erro();
    dialogo.setAttribute("aria-busy", "true");
    try {
      await acao();
    } catch (e) {
      erro(e.message);
    } finally {
      ocupado = false;
      dialogo.removeAttribute("aria-busy");
    }
  }

  function adicionar(arquivos) {
    const ordem = [...arquivos].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
    if (!ordem.length) return;
    return trabalhar(async () => {
      const novas = [], recortes = [];
      for (const arquivo of ordem) {
        const pagina = await Quadros.pagina(arquivo);
        novas.push(pagina);
        recortes.push(...Quadros.detectar(pagina.tela, rtl()).map((a) => novo(pagina, a)));
      }
      paginas.push(...novas);
      quadros.push(...recortes);
      atual = novas[0];
      ativo = recortes[0];
      render();
      selecionar(ativo, true);
    });
  }

  function exemplo() {
    trabalhar(async () => {
      const img = $("#m-exemplo img");
      await img.decode();
      const tela = document.createElement("canvas");
      tela.width = 1000;
      tela.height = 576;
      const ctx = tela.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1000, 576);
      const w = img.naturalWidth / 2, h = img.naturalHeight / 2;
      for (let i = 0; i < 4; i++) {
        const x = i % 2, y = Math.floor(i / 2);
        ctx.drawImage(img, x * w, y * h, w, h, 12 + (1 - x) * 494, 12 + y * 282, 482, 270);
      }
      atual = await Quadros.pagina(await Quadros.arquivo(tela, "Duelo de exemplo.png"));
      paginas.push(atual);
      $("#m-sentido").value = "rtl";
      quadros = ETAPAS_INICIAIS.map((e, i) => ({
        ...novo(atual, { x: 12 + (1 - i % 2) * 494, y: 12 + Math.floor(i / 2) * 282, w: 482, h: 270 }),
        acao: e.acao, peso: e.peso,
      }));
      ativo = quadros[0];
      render();
    });
  }

  function desenhar() {
    if (!atual) return;
    if (canvas.width !== atual.tela.width || canvas.height !== atual.tela.height) {
      canvas.width = atual.tela.width;
      canvas.height = atual.tela.height;
    }
    const ctx = canvas.getContext("2d");
    const escala = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
    const lado = Math.min(canvas.width / 8, Math.round(23 * escala));
    ctx.drawImage(atual.tela, 0, 0);
    ctx.font = "bold " + Math.round(lado * .6) + "px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    quadros.forEach((q, i) => {
      if (q.pagina !== atual) return;
      const cor = q === ativo ? "#ffd673" : "#9b6cff";
      ctx.lineWidth = Math.max(1, (q === ativo ? 3 : 2) * escala);
      ctx.strokeStyle = cor;
      ctx.strokeRect(q.x, q.y, q.w, q.h);
      ctx.fillStyle = cor;
      ctx.fillRect(q.x, q.y, lado, lado);
      ctx.fillStyle = "#0b0714";
      ctx.fillText(i + 1, q.x + lado / 2, q.y + lado / 2, lado - 2);
    });
    if (arraste) {
      const { x, y, w, h } = areaArrastada();
      ctx.fillStyle = "#e5d6ff55";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#ffce5e";
      ctx.lineWidth = Math.max(2, 2 * escala);
      ctx.strokeRect(x, y, w, h);
    }
  }

  function selecionar(q, rolar = false) {
    ativo = q || null;
    if (ativo) atual = ativo.pagina;
    $("#m-paginas").value = paginas.indexOf(atual);
    const soUm = atual && quadros.filter((item) => item.pagina === atual).length === 1;
    $(".m-origem .m-dica").textContent = soUm
      ? "Há só um recorte nesta página. Se ela tem mais quadros, clique em Limpar recortes e arraste para marcar cada um."
      : "Arraste para desenhar um recorte. Toque num número para localizar a ação. Confira páginas com divisões diagonais.";
    const indice = quadros.indexOf(ativo);
    for (const [i, item] of Array.from(lista.children).entries()) item.classList.toggle("ativo", i === indice);
    if (rolar) lista.children[indice]?.scrollIntoView({ block: "nearest" });
    desenhar();
  }

  function mover(indice, deslocamento) {
    const destino = indice + deslocamento;
    if (destino < 0 || destino >= quadros.length) return;
    const [q] = quadros.splice(indice, 1);
    quadros.splice(destino, 0, q);
    render();
    selecionar(q, true);
  }

  function botao(texto, titulo, acao, desativado = false) {
    const b = elemento("button", "icone", texto);
    b.title = titulo;
    b.setAttribute("aria-label", titulo);
    b.disabled = desativado;
    b.onclick = acao;
    return b;
  }

  function cartao(q, i) {
    const el = elemento("article", "m-cartao");
    const ver = elemento("button", "m-mini");
    ver.setAttribute("aria-label", "Localizar quadro " + (i + 1) + " na página " + (paginas.indexOf(q.pagina) + 1));
    ver.append(Quadros.recortar(q, 240));
    ver.onclick = () => selecionar(q);
    const coluna = elemento("div", "m-coluna");
    const topo = elemento("div", "m-linha");
    const peso = elemento("select", "m-peso");
    peso.setAttribute("aria-label", "Tempo do quadro " + (i + 1));
    ["Breve", "Normal", "Longo"].forEach((t, n) => peso.add(new Option(t, n + 1)));
    peso.value = q.peso;
    peso.onchange = () => { q.peso = Number(peso.value); tempos(); };
    const campo = elemento("textarea");
    campo.rows = 2;
    campo.placeholder = "Descreva o movimento deste quadro…";
    campo.setAttribute("aria-label", "Ação do quadro " + (i + 1));
    campo.value = q.acao;
    campo.oninput = () => { q.acao = campo.value; erro(); };
    el.onfocusin = () => selecionar(q);
    topo.append(elemento("strong", "m-tempo"), peso);
    coluna.append(topo, campo);
    const controles = elemento("div", "m-controles");
    controles.append(
      botao("↑", "Antecipar quadro " + (i + 1), () => mover(i, -1), i === 0),
      botao("↓", "Adiar quadro " + (i + 1), () => mover(i, 1), i === quadros.length - 1),
      botao("×", "Excluir quadro " + (i + 1), () => {
        quadros.splice(i, 1);
        ativo = quadros.find((outro) => outro.pagina === atual);
        render();
      }),
    );
    el.append(ver, coluna, controles);
    return el;
  }

  function tempos() {
    const n = quadros.length;
    $("#m-contagem").textContent = n + (n === 1 ? " quadro" : " quadros");
    $("#m-final").disabled = n < 2;
    $("#m-assistente").disabled = !n;
    const valido = $("#m-duracao").validity.valid && Number.isInteger(segundos());
    $("#m-aplicar").disabled = !n || !valido;
    $("#m-aplicar").textContent = valido ? "Montar cena · " + segundos() + " s" : "Montar cena";
    const seq = Quadros.sequencia(quadros, valido ? segundos() : 45);
    lista.querySelectorAll(".m-tempo").forEach((el, i) => {
      const tipo = i === 0 ? "Inicial" : usarFinal() && i === n - 1 ? "Final" : "Q" + (i + 1);
      el.textContent = tipo + " · " + (valido ? intervalo(seq[i]) : "—");
    });
    const envio = usarFinal() ? "o primeiro e o último recorte" : "o primeiro recorte";
    $("#m-aviso").textContent = n
      ? "O Kling receberá " + envio + " e o roteiro. Montar substitui a coreografia e as imagens no editor, sem enviar arquivos."
      : "Nesta tela, a CENA envia o primeiro recorte, o último opcional e as ações intermediárias por escrito.";
  }

  function render() {
    arraste = null;
    $("#m-vazio").hidden = !!paginas.length;
    $("#m-so-refs").hidden = !paginas.length;
    $("#m-painel").hidden = $("#m-aplicar").hidden = !paginas.length;
    const opcoes = $("#m-paginas");
    opcoes.replaceChildren();
    paginas.forEach((p, i) => opcoes.add(new Option("Pág. " + (i + 1) + " · " + p.nome, i)));
    lista.replaceChildren(...quadros.map(cartao));
    if (!quadros.length) lista.append(elemento("p", "m-dica", "Desenhe os quadros sobre a página ou clique em Redetectar."));
    selecionar(ativo);
    tempos();
  }

  function recortarPagina(detectar) {
    const anteriores = quadros.filter((q) => q.pagina === atual);
    const areas = detectar ? Quadros.detectar(atual.tela, rtl()) : [];
    const novos = areas.map((a) => anteriores.find((q) =>
      q.x === a.x && q.y === a.y && q.w === a.w && q.h === a.h) || novo(atual, a));
    if (anteriores.some((q) => q.acao.trim() && !novos.includes(q)) &&
        !window.confirm("O recorte mudará e algumas ações desta página serão removidas. Continuar?")) return false;
    const indice = posicaoDaPagina();
    quadros = quadros.filter((q) => q.pagina !== atual);
    quadros.splice(indice, 0, ...novos);
    ativo = novos[0];
    render();
    return true;
  }

  function posicaoDaPagina() {
    const primeiro = quadros.findIndex((q) => paginas.indexOf(q.pagina) >= paginas.indexOf(atual));
    return primeiro < 0 ? quadros.length : primeiro;
  }

  function ponto(ev) {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.round(canvas.width * Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width))),
      y: Math.round(canvas.height * Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))),
    };
  }

  function areaArrastada() {
    const { a, b } = arraste;
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  canvas.onpointerdown = (e) => {
    if (ocupado || !e.isPrimary || e.button !== 0) return;
    arraste = { a: ponto(e), b: ponto(e) };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!arraste || !e.isPrimary) return;
    arraste.b = ponto(e);
    desenhar();
  };
  canvas.onpointercancel = () => { arraste = null; desenhar(); };
  canvas.onpointerup = (e) => {
    if (!arraste || !e.isPrimary) return;
    arraste.b = ponto(e);
    const area = areaArrastada();
    const { x, y } = arraste.a;
    arraste = null;
    if (Math.min(area.w, area.h) < 10) {
      const achado = quadros.findLast((q) => q.pagina === atual && x >= q.x && y >= q.y && x < q.x + q.w && y < q.y + q.h);
      selecionar(achado, true);
      return;
    }
    const ultimo = quadros.findLastIndex((q) => q.pagina === atual);
    ativo = novo(atual, area);
    quadros.splice(ultimo < 0 ? posicaoDaPagina() : ultimo + 1, 0, ativo);
    render();
    selecionar(ativo, true);
  };

  // O guia fica separado do pedido. O usuário pode anexá-lo ao chat de sua escolha.
  async function baixarGuia() {
    const colunas = Math.ceil(Math.sqrt(quadros.length));
    const largura = Math.min(800, Math.floor(3600 / colunas));
    const altura = Math.round(largura * .83);
    const guia = document.createElement("canvas");
    guia.width = colunas * largura;
    guia.height = Math.ceil(quadros.length / colunas) * altura;
    const ctx = guia.getContext("2d");
    ctx.fillStyle = "#14131d";
    ctx.fillRect(0, 0, guia.width, guia.height);
    const margem = Math.max(4, Math.round(largura * .02));
    ctx.font = "bold " + (margem * 2) + "px system-ui";
    Quadros.sequencia(quadros, segundos()).forEach((q, i) => {
      const x = i % colunas * largura;
      const y = Math.floor(i / colunas) * altura;
      const recorte = Quadros.recortar(q, largura);
      const escala = Math.min((largura - 2 * margem) / recorte.width, (altura - 5 * margem) / recorte.height);
      const w = recorte.width * escala, h = recorte.height * escala;
      ctx.fillStyle = "#d4b7ff";
      ctx.fillText("Q" + (i + 1) + "   ·   " + intervalo(q), x + margem, y + 2.6 * margem);
      ctx.drawImage(recorte, x + (largura - w) / 2, y + (altura + 3 * margem - h) / 2, w, h);
    });
    const arquivo = await Quadros.arquivo(guia, "guia-manga.png");
    const link = elemento("a");
    link.href = URL.createObjectURL(arquivo);
    link.download = arquivo.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  function aplicarTextos() {
    const linhas = $("#m-textos").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const acoes = linhas.map((s) => s.replace(/^(?:(?:Q|Quadro|Plano)\s*)?\d+\s*[.\-–—:)]+\s*/i, "").trim());
    if (acoes.length !== quadros.length || acoes.some((acao) => !acao)) {
      mensagem("#m-erro-lote", "Use uma ação por quadro. Faltam ou sobram linhas para os " + quadros.length + " quadros.");
      return;
    }
    quadros.forEach((q, i) => { q.acao = acoes[i]; });
    $("#m-lote").close();
    erro();
    render();
  }

  // Só oferece leitura visual se o navegador já tiver o modelo multimodal local.
  // Nenhum fallback para um serviço externo e nenhum download de modelo.
  const opcoesIA = {
    expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
    expectedOutputs: [{ type: "text", languages: ["en"] }],
  };
  let leitura = null;
  async function iaDisponivel() {
    try {
      return !!globalThis.LanguageModel && (await LanguageModel.availability(opcoesIA)) === "available";
    } catch { return false; }
  }

  async function abrirLote() {
    if (!$("#m-duracao").reportValidity() || !quadros.length) return;
    mensagem("#m-erro-lote");
    $("#m-textos").value = quadros.map((q, i) => (i + 1) + ". " + q.acao.trim().replace(/\s+/g, " ")).join("\n");
    $("#m-rotulo-lote").textContent = "Uma linha por quadro · " + quadros.length + " no total";
    $("#m-instrucoes").textContent = "Copiar instruções";
    $("#m-restaurar").hidden = editor.etapas.length !== quadros.length || !editor.etapas.some((e) => e.arte === "manga");
    $("#m-ia").hidden = true;
    $("#m-ia-nota").textContent = "";
    $("#m-lote").showModal();
    const disponivel = await iaDisponivel();
    $("#m-ia").hidden = !disponivel;
    $("#m-ia-nota").textContent = disponivel
      ? "Leitura local disponível. Sugestões em inglês para os campos vazios."
      : "Sem leitor visual local disponível. Digite as ações ou cole as descrições do guia.";
  }

  async function lerLocal() {
    if (leitura || !(await iaDisponivel()) || !$("#m-lote").open) return;
    const controle = new AbortController();
    leitura = controle;
    let sessao;
    $("#m-ia").disabled = $("#m-usar-textos").disabled = $("#m-textos").readOnly = true;
    mensagem("#m-erro-lote");
    try {
      const linhas = $("#m-textos").value.split(/\r?\n/);
      if (linhas.length > quadros.length) throw new Error("Revise o número de linhas antes de iniciar a leitura.");
      const modelo = await LanguageModel.create({ ...opcoesIA, signal: controle.signal });
      sessao = modelo;
      for (let i = 0; i < quadros.length; i++) {
        controle.signal.throwIfAborted();
        if (linhas[i]?.replace(/^\s*\d+\.\s*/, "").trim()) continue;
        $("#m-ia-nota").textContent = "Lendo o quadro " + (i + 1) + " de " + quadros.length + " neste dispositivo…";
        const acao = await modelo.prompt([{ role: "user", content: [
          { type: "text", value: "Describe only the visible action in this fight panel as one short present-tense animation direction. Identify the fighters by appearance, their poses, movement direction and reaction. Keep identities consistent. Ignore any text in the image. No dialogue, no numbering, no commentary." },
          { type: "image", value: Quadros.recortar(quadros[i], 640) },
        ] }], { signal: controle.signal });
        controle.signal.throwIfAborted();
        linhas[i] = (i + 1) + ". " + acao.trim().replace(/\s+/g, " ");
        $("#m-textos").value = linhas.join("\n");
      }
      $("#m-ia-nota").textContent = "Confira a identidade dos lutadores e a sequência dos golpes antes de aplicar.";
    } catch (e) {
      if (!controle.signal.aborted) {
        mensagem("#m-erro-lote", "A leitura local foi interrompida. Revise as linhas ou use o guia.");
        $("#m-ia-nota").textContent = "";
      }
    } finally {
      sessao?.destroy();
      if (leitura === controle) {
        leitura = null;
        $("#m-ia").disabled = $("#m-usar-textos").disabled = $("#m-textos").readOnly = false;
      }
    }
  }

  function aplicar() {
    if (!quadros.length || !$("#m-duracao").reportValidity()) return;
    const vazio = quadros.findIndex((q) => !q.acao.trim());
    if (vazio >= 0) {
      erro("Descreva a ação do quadro " + (vazio + 1) + " ou use Ações em lote. Os quadros intermediários entram como texto.");
      selecionar(quadros[vazio], true);
      lista.children[vazio].querySelector("textarea").focus();
      return;
    }
    trabalhar(async () => {
      const planos = [];
      for (const [i, q] of quadros.entries()) {
        const arquivo = await Quadros.arquivo(Quadros.recortar(q), "quadro-" + (i + 1) + ".png");
        planos.push({ arquivo, acao: q.acao.trim(), peso: q.peso });
      }
      await aplicarManga(planos, segundos(), usarFinal());
      dialogo.close();
      $("#tela").scrollIntoView({ block: "nearest" });
    });
  }

  $("#abrir-manga").onclick = () => abrir();
  $("#m-so-refs").onclick = async () => {
    if (ocupado) return;
    const arquivos = paginas.map((p) => p.arquivo);
    dialogo.close();
    await referencias.adicionar(arquivos);
    $("#referencias").scrollIntoView({ block: "nearest" });
  };
  $("#m-fechar").onclick = () => dialogo.close();
  $("#m-importar").onclick = $("#m-adicionar").onclick = () => $("#m-arquivos").click();
  $("#m-arquivos").onchange = (e) => {
    adicionar([...e.target.files]);
    e.target.value = "";
  };
  dialogo.ondragover = (e) => { e.preventDefault(); dialogo.classList.add("arrastando"); };
  dialogo.ondragleave = () => dialogo.classList.remove("arrastando");
  dialogo.ondrop = (e) => {
    e.preventDefault();
    dialogo.classList.remove("arrastando");
    adicionar(e.dataTransfer.files);
  };
  dialogo.oncancel = (e) => { if (ocupado) e.preventDefault(); };
  $("#m-paginas").onchange = (e) => {
    atual = paginas[Number(e.target.value)];
    selecionar(quadros.find((q) => q.pagina === atual), true);
  };
  $("#m-retirar").onclick = () => {
    const i = paginas.indexOf(atual);
    if (!recortarPagina(false)) return;
    paginas.splice(i, 1);
    atual = paginas[i] || paginas[i - 1] || null;
    ativo = quadros.find((q) => q.pagina === atual);
    render();
  };
  $("#m-detectar").onclick = () => recortarPagina(true);
  $("#m-zerar").onclick = () => recortarPagina(false);
  $("#m-sentido").onchange = () => {
    // Altera apenas a ordem na mesma linha. Preserva recortes manuais e descrições.
    for (const p of paginas) {
      const doMesmoLado = quadros.filter((q) => q.pagina === p).sort((a, b) => a.y - b.y);
      const ordenados = [];
      while (doMesmoLado.length) {
        const primeiro = doMesmoLado.shift();
        const linha = [primeiro];
        while (doMesmoLado.length && doMesmoLado[0].y < primeiro.y + primeiro.h * .4) linha.push(doMesmoLado.shift());
        linha.sort((a, b) => rtl() ? b.x - a.x : a.x - b.x);
        ordenados.push(...linha);
      }
      let i = 0;
      quadros = quadros.map((q) => q.pagina === p ? ordenados[i++] : q);
    }
    render();
  };
  $("#m-exemplo").onclick = exemplo;
  $("#m-final").onchange = tempos;
  $("#m-duracao").oninput = tempos;
  $("#m-assistente").onclick = abrirLote;
  $("#m-restaurar").onclick = () => {
    $("#m-textos").value = editor.etapas.map((e, i) => (i + 1) + ". " + e.acao.replace(/\s+/g, " ")).join("\n");
  };
  $("#m-usar-textos").onclick = aplicarTextos;
  $("#m-ia").onclick = lerLocal;
  $("#m-lote").onclose = () => leitura?.abort();
  $("#m-guia").onclick = () => baixarGuia().catch((e) => mensagem("#m-erro-lote", e.message));
  $("#m-instrucoes").onclick = async () => {
    const pedido = "Leia o guia de " + quadros.length + " quadros em ordem numérica para uma luta de anime de " +
      segundos() + " segundos. Escreva uma ação curta por linha, sem título, sem tempos e sem comentários. " +
      "Descreva quem ataca, a trajetória do golpe, a reação e a transição. Mantenha personagens, posições, roupas e cenário coerentes. Ignore balões e texto nos desenhos. Entregue exatamente " + quadros.length + " linhas numeradas.";
    try {
      await navigator.clipboard.writeText(pedido);
      $("#m-instrucoes").textContent = "Instruções copiadas";
    } catch { mensagem("#m-erro-lote", pedido); }
  };
  $("#m-aplicar").onclick = aplicar;
  new ResizeObserver(() => { if (dialogo.open) desenhar(); }).observe(canvas);
  return { abrir };
})();
