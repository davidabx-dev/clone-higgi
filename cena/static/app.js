"use strict";

// Igual ao logica.trecho_max: o Genjutsu Normal aceita trecho de até 30 s; o resto, até 15 s.
const trechoMax = () => (modoReal() === "genjutsu" ? 30 : 15);
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const MODOS = {
  imagem: {
    dica: "Anima uma foto sua ou de um personagem. A proporção segue a imagem.",
    roteiro: "opcional", duracao: true, proporcao: false, audio: true,
    slots: [
      { id: "imagem_inicial", rotulo: "Imagem inicial", aceita: "image/*", max: 1 },
      { id: "imagem_final", rotulo: "Imagem final (opcional)", aceita: "image/*", max: 1 },
    ],
  },
  referencias: {
    dica: "Rosto/personagem + vídeo de luta como referência de movimento. O trecho do vídeo também é cobrado.",
    roteiro: "opcional", duracao: true, proporcao: true, audio: true,
    slots: [
      { id: "imagens", rotulo: "Personagem / rosto e outras imagens", aceita: "image/*", max: 30, redondo: true },
      { id: "videos", rotulo: "Vídeos de referência (movimento, MP4)", aceita: "video/mp4", max: 10 },
      { id: "audios", rotulo: "Áudios de referência (WAV, opcional)", aceita: "audio/wav,.wav", max: 10 },
    ],
  },
  continuar: {
    dica: "Continua uma fatia pronta. Os segundos do vídeo de entrada também são cobrados.",
    roteiro: "obrigatório", duracao: true, proporcao: false, audio: true,
    slots: [
      { id: "video_base", rotulo: "Vídeo que vai continuar", aceita: "video/mp4", max: 1, ultimaFatia: true },
      { id: "imagens", rotulo: "Imagens de referência (opcional)", aceita: "image/*", max: 30, redondo: true },
    ],
  },
  genjutsu: {
    dica: "Copia o movimento de um vídeo para o seu personagem. Cobra pelos segundos do trecho; no Light conta 2 vezes (o vídeo que entra e o que sai).",
    roteiro: "opcional", duracao: false, proporcao: false, audio: false, versoes: true,
    slots: [
      { id: "video_base", rotulo: "Vídeo com o movimento (MP4)", aceita: "video/mp4", max: 1 },
      { id: "imagens", rotulo: "Imagens do personagem (1 a 8)", aceita: "image/*", max: 8, redondo: true },
    ],
  },
  texto: {
    dica: "Gera só a partir do roteiro, sem imagem.",
    roteiro: "obrigatório", duracao: true, proporcao: true, audio: true, slots: [],
  },
};

const estado = {
  modo: "imagem",
  genjutsuVersao: "light",
  duracao: 5,
  resolucao: "480p",
  midias: { imagem: {}, referencias: {}, continuar: {}, genjutsu: {}, texto: {} },
  servidor: null,
  preco: null,
  ultimoGasto: null,
  selecionada: null,
  cotacao: null,
};

// ---------- utilidades ----------

function textoEnviando(tipo, desde) {
  const segundos = Math.max(0, Math.floor((Date.now() - desde) / 1000));
  return `${tipo === "video" ? "Cortando e enviando…" : "Enviando…"} ${segundos} s`;
}

function atualizarTempos() {
  document.querySelectorAll(".enviando[data-desde]").forEach((aviso) => {
    aviso.textContent = textoEnviando(aviso.dataset.tipo, Number(aviso.dataset.desde));
  });
}

let temporizadorAviso;
function avisar(texto, tipo = "erro") {
  const caixa = $("#toast");
  caixa.textContent = texto;
  caixa.className = "toast " + tipo;
  caixa.hidden = false;
  clearTimeout(temporizadorAviso);
  // Mensagem longa fica mais tempo na tela, para dar tempo de ler (ou tirar print).
  temporizadorAviso = setTimeout(() => { caixa.hidden = true; }, Math.max(6000, texto.length * 70));
}

function minutos(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function tempoDesde(iso) {
  return minutos((Date.now() - new Date(iso).getTime()) / 1000);
}

function videoMudo(fonte) {
  const video = document.createElement("video");
  video.src = fonte;
  video.muted = true;
  video.preload = "metadata";
  video.playsInline = true;
  return video;
}

function modoReal() {
  if (estado.modo !== "genjutsu") return estado.modo;
  return estado.genjutsuVersao === "light" ? "genjutsu_light" : "genjutsu";
}

// ---------- preferências (ficam só neste navegador) ----------

const CHAVE_PREFERENCIAS = "cena-preferencias-v2";

function salvarPreferencias() {
  try {
    localStorage.setItem(CHAVE_PREFERENCIAS, JSON.stringify({
      modo: estado.modo, genjutsuVersao: estado.genjutsuVersao, duracao: estado.duracao, resolucao: estado.resolucao,
      roteiro: $("#roteiro").value, estilo: $("#estilo").value, sem_sangue: $("#sem-sangue").checked,
      proporcao: $("#proporcao").value, audio: $("#audio").checked, rascunho: $("#rascunho").checked,
    }));
  } catch { /* navegador sem armazenamento: tudo bem */ }
}

function carregarPreferencias() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_PREFERENCIAS)) || {};
  } catch {
    return {};
  }
}

// ---------- mídias (imagens, vídeos, áudios) ----------

function midiasDe(modo, slot) {
  const grupo = estado.midias[modo];
  return grupo[slot] || (grupo[slot] = []);
}

function prontas(modo, slot) {
  return midiasDe(modo, slot).filter((m) => !m.enviando);
}

function algumEnviando() {
  return Object.values(estado.midias[estado.modo]).some((lista) => lista.some((m) => m.enviando));
}

async function enviarArquivo(modo, slot, arquivo) {
  const tipo = tipoDoArquivo(arquivo);
  if (!TIPOS_OK.includes(tipo)) {
    const mov = /\.mov$/i.test(arquivo.name) ? " Vídeo .MOV precisa ser convertido para MP4." : "";
    avisar(`"${arquivo.name}" não é aceito pela API. Use JPG, PNG, WEBP, GIF, MP4 ou WAV.${mov}`);
    return;
  }
  const item = {
    nome: arquivo.name, previa: URL.createObjectURL(arquivo), enviando: true, desde: Date.now(),
    tipo: tipo.startsWith("image") ? "imagem" : tipo.startsWith("video") ? "video" : "audio",
  };
  midiasDe(modo, slot.id).push(item);
  renderSlots();
  try {
    const dados = await subirArquivo(arquivo);
    Object.assign(item, dados, { nome: arquivo.name, enviando: false });
    if (item.duracao_original && item.duracao_original > item.duracao + 0.1) {
      avisar(`Vídeo de ${minutos(item.duracao_original)} cortado para ${Math.round(item.duracao)} s: só esse trecho é cobrado. ` +
        "Dá para escolher outro trecho logo abaixo dele.", "ok");
    }
  } catch (erro) {
    const lista = midiasDe(modo, slot.id);
    lista.splice(lista.indexOf(item), 1);
    avisar(erro.message);
  }
  renderSlots();
  atualizarPreco();
}

async function aplicarTrecho(item, inicio, segundos) {
  item.enviando = true;
  item.desde = Date.now();
  renderSlots();
  try {
    const dados = await api("/api/cortar", { id_local: item.id_local, inicio, segundos, modo: modoReal() }, LIMITE_ENVIO_MS);
    Object.assign(item, dados);
  } catch (erro) {
    avisar(erro.message);
  }
  item.enviando = false;
  renderSlots();
  atualizarPreco();
}

function aceitaNoSlot(slot, tipo) {
  if (slot.aceita.startsWith("image")) return tipo.startsWith("image/");
  if (slot.aceita.startsWith("video")) return tipo === "video/mp4";
  return tipo.startsWith("audio/");
}

function receberArquivos(slot, arquivos) {
  const modo = estado.modo;
  const certos = arquivos.filter((arquivo) => aceitaNoSlot(slot, tipoDoArquivo(arquivo)));
  if (certos.length < arquivos.length) avisar(`Este quadro (${slot.rotulo}) não aceita esse tipo de arquivo.`);
  const vagas = slot.max - midiasDe(modo, slot.id).length;
  if (certos.length > vagas) avisar(`Cabem só mais ${vagas} arquivo(s) aqui.`);
  certos.slice(0, Math.max(0, vagas)).forEach((arquivo) => enviarArquivo(modo, slot, arquivo));
}

function escolherArquivos(slot) {
  const entrada = document.createElement("input");
  entrada.type = "file";
  entrada.accept = slot.aceita;
  entrada.multiple = slot.max > 1;
  entrada.addEventListener("change", () => receberArquivos(slot, [...entrada.files]));
  entrada.click();
}

function aceitarArrastar(bloco, slot) {
  bloco.addEventListener("dragover", (evento) => {
    evento.preventDefault();
    bloco.classList.add("soltando");
  });
  bloco.addEventListener("dragleave", () => bloco.classList.remove("soltando"));
  bloco.addEventListener("drop", (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    bloco.classList.remove("soltando");
    receberArquivos(slot, [...evento.dataTransfer.files]);
  });
}

function temMidias() {
  return Object.values(estado.midias).some((grupo) => Object.values(grupo).some((lista) => lista.length));
}

function previaDaMidia(item) {
  if (item.tipo === "video") return videoMudo(item.previa);
  if (item.tipo === "audio") return elemento("div", "cartao-audio", "♪ " + item.nome);
  const imagem = document.createElement("img");
  imagem.src = item.previa;
  imagem.alt = item.nome;
  return imagem;
}

function cartaoMidia(item, slot, grande) {
  const cartao = elemento("div", grande ? "cartao-midia" : "mini-midia");
  cartao.title = item.nome;
  cartao.append(previaDaMidia(item));
  if (item.duracao) cartao.append(elemento("span", "tag-tempo", minutos(item.duracao)));
  if (item.enviando) {
    const desde = item.desde || Date.now();
    const aviso = elemento("div", "enviando", textoEnviando(item.tipo, desde));
    aviso.dataset.desde = String(desde);
    aviso.dataset.tipo = item.tipo;
    cartao.append(aviso);
  }
  const remover = elemento("button", "remover", "×");
  remover.setAttribute("aria-label", `Remover ${item.nome}`);
  remover.title = "Remover";
  remover.addEventListener("click", () => {
    const lista = midiasDe(estado.modo, slot.id);
    lista.splice(lista.indexOf(item), 1);
    renderSlots();
    atualizarPreco();
  });
  cartao.append(remover);
  return cartao;
}

function campoNumero(rotulo, valor, minimo, maximo) {
  const label = elemento("label", "numero-campo");
  const entrada = document.createElement("input");
  entrada.type = "number";
  entrada.min = String(minimo);
  entrada.max = String(maximo);
  entrada.step = "1";
  entrada.value = String(valor);
  label.append(rotulo, entrada);
  return { label, entrada };
}

function controleTrecho(item) {
  const caixa = elemento("div", "trecho");
  const inicio = item.inicio || 0;
  const total = item.duracao_original || item.duracao || 0;
  const texto = `${item.nome}: usando ${minutos(inicio)}–${minutos(inicio + (item.duracao || 0))}` +
    (total > (item.duracao || 0) + 0.1 ? ` de ${minutos(total)}` : "") + " · só esse trecho é cobrado";
  caixa.append(elemento("div", "trecho-texto", texto));
  if (item.id_local && total > 1 && !item.enviando) {
    const linha = elemento("div", "trecho-linha");
    const campoInicio = campoNumero("Início (s)", Math.floor(inicio), 0, Math.max(0, Math.floor(total - 1)));
    const minimo = estado.modo === "genjutsu" ? 4 : 1;  // o Genjutsu (normal e Light) pede pelo menos 4 s
    const campoSegundos = campoNumero(`Segundos (até ${trechoMax()})`, Math.round(item.duracao || 5), minimo,
      Math.min(trechoMax(), Math.ceil(total)));
    const aplicar = elemento("button", "botao-pequeno", "Usar este trecho");
    aplicar.addEventListener("click", () =>
      aplicarTrecho(item, Number(campoInicio.entrada.value), Number(campoSegundos.entrada.value)));
    linha.append(campoInicio.label, campoSegundos.label, aplicar);
    caixa.append(linha);
  }
  return caixa;
}

function rotuloDoSlot(slot) {
  if (estado.modo === "genjutsu" && slot.id === "video_base") {
    return estado.genjutsuVersao === "light" ? "Vídeo com o movimento (Light usa de 4 a 15 s)" : "Vídeo com o movimento (4 a 30 s)";
  }
  return slot.rotulo;
}

function renderSlots() {
  const caixa = $("#slots");
  caixa.replaceChildren();
  const slots = MODOS[estado.modo].slots;
  const unicos = slots.filter((s) => s.max === 1).length;
  for (const slot of slots) {
    const itens = midiasDe(estado.modo, slot.id);
    const bloco = elemento("div", "campo" + (slot.max > 1 || unicos === 1 ? " largo" : ""));
    aceitarArrastar(bloco, slot);
    const rotulo = elemento("div", "rotulo-linha");
    rotulo.append(elemento("span", "", rotuloDoSlot(slot)));
    if (slot.max > 1) rotulo.append(elemento("span", "muted pequeno", `${itens.length}/${slot.max}`));
    bloco.append(rotulo);

    if (slot.max === 1) {
      if (itens[0]) {
        bloco.append(cartaoMidia(itens[0], slot, true));
      } else {
        const vazio = elemento("button", "cartao-vazio");
        vazio.innerHTML = "<span><b>+</b>Enviar ou arrastar aqui</span>";
        vazio.setAttribute("aria-label", `Enviar: ${slot.rotulo}`);
        vazio.addEventListener("click", () => escolherArquivos(slot));
        bloco.append(vazio);
      }
    } else {
      const lista = elemento("div", "miniaturas" + (slot.redondo ? " redondas" : ""));
      itens.forEach((item) => lista.append(cartaoMidia(item, slot, false)));
      if (itens.length < slot.max) {
        const mais = elemento("button", "mini-mais", "+");
        mais.setAttribute("aria-label", `Adicionar: ${slot.rotulo}`);
        mais.title = "Adicionar";
        mais.addEventListener("click", () => escolherArquivos(slot));
        lista.append(mais);
      }
      bloco.append(lista);
    }
    itens.filter((item) => item.tipo === "video" && item.url).forEach((item) => bloco.append(controleTrecho(item)));
    if (slot.ultimaFatia) {
      const botao = elemento("button", "botao-texto", "↪ Usar a última fatia pronta");
      botao.addEventListener("click", () => continuarDaFatia(ultimaConcluida()?.id));
      bloco.append(botao);
    }
    caixa.append(bloco);
  }
}

// ---------- comando ----------

function entradaAtual() {
  const modo = estado.modo;
  const uma = (slot) => {
    const item = prontas(modo, slot)[0];
    return item ? { url: item.url, duracao: item.duracao } : null;
  };
  const varias = (slot) => prontas(modo, slot).map((item) => ({ url: item.url, duracao: item.duracao }));
  return {
    modo: modoReal(),
    roteiro: $("#roteiro").value,
    estilo: $("#estilo").value,
    sem_sangue: $("#sem-sangue").checked,
    duracao: estado.duracao,
    resolucao: estado.resolucao,
    proporcao: $("#proporcao").value,
    audio: $("#audio").checked,
    rascunho: $("#rascunho").checked,
    imagem_inicial: uma("imagem_inicial"),
    imagem_final: uma("imagem_final"),
    video_base: uma("video_base"),
    imagens: varias("imagens"),
    videos: varias("videos"),
    audios: varias("audios"),
  };
}

function nomeDoModelo() {
  if (estado.modo !== "genjutsu") return "Seedance 2.5";
  return estado.genjutsuVersao === "light" ? "Genjutsu Light" : "Genjutsu";
}

function trocarModo(modo) {
  estado.modo = modo;
  const config = MODOS[modo];
  document.querySelectorAll("#abas button").forEach((botao) => {
    const ativa = botao.dataset.modo === modo;
    botao.classList.toggle("ativa", ativa);
    botao.setAttribute("aria-selected", String(ativa));
  });
  $("#dica-modo").textContent = config.dica;
  $("#roteiro-obrig").textContent = config.roteiro;
  $("#campo-versao").hidden = !config.versoes;
  $("#caixa-duracao").hidden = !config.duracao;
  $("#campo-proporcao").hidden = !config.proporcao;
  $("#campo-audio").hidden = !config.audio;
  $("#chip-modelo").textContent = nomeDoModelo();
  renderSlots();
  atualizarPreco();
  salvarPreferencias();
}

function definirVersao(valor) {
  estado.genjutsuVersao = valor === "normal" ? "normal" : "light";
  document.querySelectorAll("#versao-botoes button").forEach((botao) =>
    botao.classList.toggle("ativo", botao.dataset.valor === estado.genjutsuVersao));
  $("#chip-modelo").textContent = nomeDoModelo();
  renderSlots();
  atualizarPreco();
  salvarPreferencias();
}

function definirDuracao(valor) {
  estado.duracao = Math.max(4, Math.min(30, Math.round(Number(valor)) || 5));
  $("#duracao").value = estado.duracao;
  $("#duracao-rotulo").textContent = estado.duracao + "s";
  document.querySelectorAll("#duracao-botoes button").forEach((botao) =>
    botao.classList.toggle("ativo", Number(botao.dataset.valor) === estado.duracao));
  atualizarPreco();
  salvarPreferencias();
}

function definirQualidade(valor) {
  estado.resolucao = ["480p", "720p", "1080p"].includes(valor) ? valor : "480p";
  $("#qualidade-rotulo").textContent = estado.resolucao;
  document.querySelectorAll("#qualidade-botoes button").forEach((botao) =>
    botao.classList.toggle("ativo", botao.dataset.valor === estado.resolucao));
  atualizarPreco();
  salvarPreferencias();
}

function atualizarRascunho() {
  const ligado = $("#rascunho").checked;
  $("#ajustes").classList.toggle("travado", ligado);
  $("#aviso-rascunho").hidden = !ligado;
}

function renderCusto(erro) {
  const preco = erro ? null : estado.preco;
  const valor = preco ? preco.aproximado : null;
  const gasto = estado.servidor ? estado.servidor.gasto_hoje : null;
  const bloqueado = Boolean(preco && preco.bloqueado);
  $("#custo").classList.toggle("bloqueado", bloqueado);
  $("#custo-rotulo").textContent = preco && preco.desconto
    ? `Estimativa com o seu desconto de ${preco.desconto}%` : "Estimativa (preço de tabela)";
  $("#custo-valor").textContent = valor === null ? "—" : "≈ " + dinheiro(valor);
  $("#custo-cobranca").textContent = preco && preco.cobranca
    ? preco.cobranca + (preco.maximo ? ` · sem o desconto: ${dinheiro(preco.maximo)} (é o que o teto confere)` : "") : "";
  $("#custo-depois").textContent = erro || (valor === null
    ? (estado.modo === "genjutsu" ? "Envie o vídeo para ver o preço." : "")
    : gasto === null ? "" : "Gasto de hoje com esta: " + dinheiro(gasto + valor));
  const motivos = $("#custo-motivos");
  motivos.replaceChildren();
  if (bloqueado) {
    preco.motivos.forEach((texto) => motivos.append(elemento("p", "", "⛔ " + texto)));
    motivos.append(elemento("p", "dica-baixar",
      "Para baixar: use 480p, menos segundos ou um trecho menor do vídeo. O teto fica no arquivo .env.local."));
  }
  renderPrecos(preco);
  const botao = $("#gerar");
  const versaoAntiga = Boolean(estado.servidor && estado.servidor.versao !== VERSAO_DA_TELA);
  botao.disabled = bloqueado || versaoAntiga;
  botao.textContent = versaoAntiga ? "REABRA A CENA" : bloqueado ? "ACIMA DO TETO"
    : valor === null ? "GERAR" : `GERAR · ≈ ${dinheiro(valor)}`;
}

// Tabelinha "Quanto cobra cada qualidade": o preço por segundo e o total desta cena em 480p, 720p e 1080p.
function renderPrecos(preco) {
  const dados = preco && preco.precos;
  $("#precos").hidden = !dados;
  if (!dados) return;
  const rascunho = $("#rascunho").checked;
  const escolhida = rascunho ? "480p" : estado.resolucao;
  const segundos = dados.segundos;
  $("#precos-cena").textContent = segundos === null || segundos === undefined
    ? "esta cena" : `esta cena (${String(Number(segundos.toFixed(1))).replace(".", ",")} s)`;
  const corpo = $("#precos-linhas");
  corpo.replaceChildren();
  for (const linha of dados.linhas) {
    const ativa = linha.resolucao === escolhida;
    const tr = elemento("tr", ativa ? "escolhida" : "");
    const qualidade = elemento("td");
    const botao = elemento("button", "", linha.resolucao);
    botao.type = "button";
    botao.disabled = rascunho;
    botao.title = rascunho ? "Rascunho ligado: sempre 480p" : `Usar ${linha.resolucao}`;
    botao.setAttribute("aria-pressed", String(ativa));
    botao.addEventListener("click", () => definirQualidade(linha.resolucao));
    qualidade.append(botao);
    const porSegundo = elemento("td", "", "US$ " + Number(linha.por_segundo).toFixed(3).replace(".", ","));
    const total = elemento("td", linha.cabe ? "" : "acima", dinheiro(linha.cena));
    if (!linha.cabe) total.title = "Passa do teto por vídeo ou do dia";
    tr.append(qualidade, porSegundo, total);
    corpo.append(tr);
  }
  const partes = [dados.o_que_conta];
  if (preco.desconto) partes.push(`Já com o seu desconto de ${preco.desconto}%.`);
  if (segundos === null || segundos === undefined) partes.push("Envie o vídeo para ver o total.");
  if (dados.linhas.some((linha) => !linha.cabe)) partes.push("Riscado = passa do teto por vídeo ou do dia.");
  $("#precos-nota").textContent = partes.join(" ");
}

let temporizadorPreco;
let ultimoPedidoPreco = 0;
function atualizarPreco() {
  clearTimeout(temporizadorPreco);
  temporizadorPreco = setTimeout(async () => {
    const numero = ++ultimoPedidoPreco;
    try {
      const dados = await api("/api/tabela", entradaAtual());
      if (numero !== ultimoPedidoPreco) return;
      estado.preco = dados;
      renderCusto();
      $("#prompt-previa").textContent = dados.prompt || "(sem roteiro: a IA só anima o que estiver nas imagens e vídeos)";
    } catch (erro) {
      if (numero !== ultimoPedidoPreco) return;
      estado.preco = null;
      renderCusto(erro.message);
    }
  }, 250);
}

// ---------- confirmação ----------

async function abrirConfirmacao() {
  if (algumEnviando()) {
    avisar("Espere os arquivos terminarem de enviar.");
    return;
  }
  const botao = $("#gerar");
  const texto = botao.textContent;
  botao.disabled = true;
  botao.textContent = "CONSULTANDO PREÇO…";
  try {
    const entrada = { ...entradaAtual(), simulado: simuladoAoAbrir };
    const cotacao = await api("/api/estimar", entrada);
    estado.cotacao = { ...cotacao, entrada };
    preencherModal(estado.cotacao);
    $("#modal").hidden = false;
    $(estado.cotacao.bloqueado ? "#modal-cancelar" : "#modal-confirmar").focus();
  } catch (erro) {
    avisar(erro.message);
  } finally {
    botao.disabled = false;
    botao.textContent = texto;
    renderCusto();
  }
}

function preencherModal(cotacao) {
  const resumo = $("#modal-resumo");
  resumo.replaceChildren();
  for (const [rotulo, valor] of cotacao.resumo) resumo.append(elemento("dt", "", rotulo), elemento("dd", "", valor));

  const tabela = $("#modal-tabela");
  tabela.replaceChildren();
  const { duracoes, linhas, selecionado } = cotacao.tabela;
  const cabecalho = elemento("tr");
  cabecalho.append(elemento("th", "", "Qualidade"));
  duracoes.forEach((d) => cabecalho.append(elemento("th", "", d ? `${d}s` : "—")));
  const thead = elemento("thead");
  thead.append(cabecalho);
  const tbody = elemento("tbody");
  for (const linha of linhas) {
    const tr = elemento("tr", linha.resolucao === selecionado.resolucao ? "escolhida" : "");
    tr.append(elemento("td", "", linha.resolucao));
    for (const valor of linha.valores) {
      const escolhida = linha.resolucao === selecionado.resolucao && valor.duracao === selecionado.duracao;
      const celula = elemento("td", escolhida ? "escolhida" : "", dinheiro(valor.usd));
      if (valor.usd > cotacao.teto_video) celula.classList.add("acima");
      tr.append(celula);
    }
    tbody.append(tr);
  }
  tabela.append(thead, tbody);
  $("#modal-nota").textContent = (cotacao.desconto
    ? `Tabela aproximada, já com o seu desconto de ${cotacao.desconto}%.`
    : "Tabela aproximada pelo preço de tabela.") +
    ` Valores riscados passam do teto (${dinheiro(cotacao.teto_video)}). O valor do botão é o que vale.`;

  const fonte = $("#modal-fonte");
  if (cotacao.fonte === "api") {
    fonte.className = "fonte api";
    const diferente = cotacao.aproximado !== null && Math.abs(cotacao.aproximado - cotacao.usd) > 0.01;
    fonte.textContent = "Preço consultado na API agora (estimate)" +
      (diferente ? ` · a estimativa da tela era ${dinheiro(cotacao.aproximado)}` : "");
  } else if (cotacao.fonte === "regra") {
    fonte.className = "fonte api";
    const comDesconto = cotacao.esperado !== null && cotacao.esperado < cotacao.usd - 0.005
      ? ` Com o seu desconto de ${cotacao.desconto}%, deve sair ≈ ${dinheiro(cotacao.esperado)}.` : "";
    fonte.textContent = "O Higgsfield não dá o valor exato deste modelo antes de gerar, só a regra de cobrança. " +
      `A CENA calculou pela regra (a taxa foi conferida na API agora): até ${dinheiro(cotacao.usd)} sem desconto.` +
      comDesconto + (cotacao.simulado ? " Modo simulado: nada é cobrado." : "");
  } else {
    fonte.className = "fonte";
    fonte.textContent = "Modo simulado: preço pela fórmula. Nada é cobrado.";
  }
  $("#modal-gasto").textContent = dinheiro(cotacao.gasto_hoje);
  $("#modal-depois").textContent = dinheiro(cotacao.gasto_depois);

  const avisos = $("#modal-avisos");
  avisos.replaceChildren(...cotacao.motivos.map((texto) => elemento("p", "bloqueio", "⛔ " + texto)));
  $("#modal-prompt").textContent = cotacao.prompt || "(sem roteiro)";
  const confirmar = $("#modal-confirmar");
  confirmar.disabled = cotacao.bloqueado;
  confirmar.textContent = cotacao.bloqueado ? "BLOQUEADO · ACIMA DO TETO" : `CONFIRMAR · ${precoDoBotao(cotacao)}`;
}

function precoDoBotao(cotacao) {
  return (cotacao.fonte === "regra" ? "até " : "") + dinheiro(cotacao.usd);
}

function fecharModal() {
  $("#modal").hidden = true;
  estado.cotacao = null;
}

async function confirmarGeracao() {
  const cotacao = estado.cotacao;
  if (!cotacao || cotacao.bloqueado) return;
  const botao = $("#modal-confirmar");
  botao.disabled = true;
  botao.textContent = "ENVIANDO…";
  try {
    const resposta = await api("/api/gerar", {
      ...cotacao.entrada, usd_confirmado: cotacao.usd, simulado: cotacao.simulado,
    });
    fecharModal();
    estado.selecionada = resposta.id;
    avisar("Geração enviada. Acompanhe o andamento no player.", "ok");
    await carregarEstado();
  } catch (erro) {
    avisar(erro.message);
    botao.disabled = false;
    botao.textContent = `CONFIRMAR · ${precoDoBotao(cotacao)}`;
  }
}

// ---------- gerações, fatias e gastos ----------

function ultimaConcluida() {
  const geracoes = estado.servidor ? estado.servidor.geracoes : [];
  return [...geracoes].reverse().find((g) => g.status === "completed");
}

async function continuarDaFatia(id) {
  if (!id) {
    avisar("Ainda não tem nenhuma fatia pronta para continuar.");
    return;
  }
  try {
    const base = await api("/api/fatia-base", { id });
    estado.midias.continuar.video_base = [{
      nome: base.nome, previa: base.previa, url: base.url, duracao: base.duracao, tipo: "video", enviando: false,
    }];
    trocarModo("continuar");
    $("#roteiro").focus();
  } catch (erro) {
    avisar(erro.message);
  }
}

async function cancelarGeracao(id) {
  try {
    await api("/api/cancelar", { id });
    avisar("Cancelado. Não foi cobrado.", "ok");
    await carregarEstado();
  } catch (erro) {
    avisar(erro.message);
  }
}

function selecionar(id) {
  estado.selecionada = id;
  renderGeracoes();
}

function descricao(g) {
  return `${NOME_CURTO[g.modo] || g.modo} · ${g.duracao ? g.duracao + "s" : "—"} · ${g.resolucao}`;
}

function renderPlayer(geracoes) {
  const andando = [...geracoes].reverse().find((g) => EM_ANDAMENTO.has(g.status));
  $("#chip-status").hidden = !andando;
  if (andando) $("#status-texto").textContent = `${STATUS[andando.status][0]} ${tempoDesde(andando.criado_em)}`;

  const escolhida = geracoes.find((g) => g.id === estado.selecionada) ||
    [...geracoes].reverse().find((g) => g.status === "completed");
  const fonte = escolhida && escolhida.status === "completed"
    ? escolhida.video_local || urlTocavel(escolhida.video_url) : "";
  const video = $("#player");
  if (fonte) {
    if (video.dataset.fonte !== fonte) {
      video.src = fonte;
      video.dataset.fonte = fonte;
    }
    video.hidden = false;
    $("#player-vazio").hidden = true;
    return;
  }
  video.hidden = true;
  $("#player-vazio").hidden = false;
  const falhou = escolhida && !EM_ANDAMENTO.has(escolhida.status) && escolhida.erro;
  const gerando = escolhida && EM_ANDAMENTO.has(escolhida.status);
  $("#vazio-titulo").textContent = falhou ? "ESTA GERAÇÃO NÃO SAIU" : gerando ? "GERANDO SUA CENA…" : "CRIE SUA PRIMEIRA CENA";
  $("#vazio-texto").textContent = falhou ? escolhida.erro
    : gerando ? "Pode levar de 20 segundos a alguns minutos, dependendo da fila."
      : "Escolha um modo, envie sua imagem ou vídeo, escreva o roteiro e confira o preço antes de gerar.";
  $("#vazio-passos").hidden = Boolean(falhou || gerando);
}

function renderFatias(geracoes) {
  const caixa = $("#fatias");
  caixa.replaceChildren();
  const fatias = geracoes.filter((g) => g.status === "completed" || EM_ANDAMENTO.has(g.status));
  fatias.forEach((g, indice) => {
    const cartao = elemento("button", "fatia" + (g.id === estado.selecionada ? " selecionada" : ""));
    const titulo = elemento("div", "fatia-titulo");
    titulo.append(`Fatia ${indice + 1} · `);
    if (g.status === "completed") {
      titulo.append(`${g.duracao ? g.duracao + "s · " : ""}`, elemento("strong", "", dinheiro(g.custo_usd)));
    } else {
      titulo.append(STATUS[g.status][0].toLowerCase());
    }
    const previa = elemento("div", "fatia-previa");
    const fonte = g.video_local || urlTocavel(g.video_url);
    previa.append(g.status === "completed" && fonte ? videoMudo(fonte + "#t=0.5") : elemento("div", "brilho"));
    cartao.append(titulo, previa);
    if (g.status === "completed") {
      const acao = elemento("span", "fatia-acao", "↪ Continuar daqui");
      acao.addEventListener("click", (evento) => {
        evento.stopPropagation();
        continuarDaFatia(g.id);
      });
      cartao.append(acao);
    }
    cartao.addEventListener("click", () => selecionar(g.id));
    caixa.append(cartao);
  });
  const nova = elemento("button", "fatia nova");
  nova.append(elemento("span", "", "+"), "Continuar");
  nova.addEventListener("click", () => continuarDaFatia(ultimaConcluida()?.id));
  caixa.append(nova);
}

function renderLista(geracoes) {
  const lista = $("#lista-geracoes");
  lista.replaceChildren();
  const recentes = [...geracoes].reverse().slice(0, 12);
  if (!recentes.length) {
    lista.append(elemento("li", "lista-vazia", "Nenhuma geração ainda."));
    return;
  }
  for (const g of recentes) {
    const item = elemento("li", "geracao" + (g.id === estado.selecionada ? " selecionada" : ""));
    if (g.erro) item.title = g.erro;
    const mini = elemento("div", "geracao-mini");
    const fonte = g.video_local || urlTocavel(g.video_url);
    if (g.status === "completed" && fonte) mini.append(videoMudo(fonte + "#t=0.5"));
    const texto = elemento("div", "geracao-texto");
    const [rotulo, cor] = STATUS[g.status] || [g.status, ""];
    const situacao = elemento("div", "geracao-status");
    situacao.append(elemento("span", "ponto " + cor), rotulo);
    texto.append(elemento("div", "", descricao(g)), situacao);
    const valor = elemento("div", "geracao-valor", valorDaGeracao(g));
    if (g.status === "queued") {
      const cancelar = elemento("button", "", "Cancelar");
      cancelar.addEventListener("click", (evento) => {
        evento.stopPropagation();
        cancelarGeracao(g.id);
      });
      valor.append(cancelar);
    }
    item.append(mini, texto, valor);
    item.addEventListener("click", () => selecionar(g.id));
    lista.append(item);
  }
}

function renderGrafico(dias) {
  const caixa = $("#grafico");
  caixa.replaceChildren();
  const maior = Math.max(...dias.map((d) => d.usd), 0.01);
  dias.forEach((dia, indice) => {
    const coluna = elemento("div", "barra-col" + (indice === dias.length - 1 ? " hoje" : ""));
    const trilho = elemento("div", "barra-trilho");
    const barra = elemento("div", "barra-valor");
    barra.style.height = `${(dia.usd / maior) * 100}%`;
    barra.title = `${dia.dia}: ${dinheiro(dia.usd)}`;
    trilho.append(barra);
    coluna.append(trilho, elemento("span", "", SEMANA[new Date(dia.dia + "T12:00:00").getDay()]));
    caixa.append(coluna);
  });
}

function renderGeracoes() {
  const geracoes = estado.servidor ? estado.servidor.geracoes : [];
  renderPlayer(geracoes);
  renderFatias(geracoes);
  renderLista(geracoes);
}

function renderServidor() {
  const s = estado.servidor;
  $("#faixa-versao").hidden = s.versao === VERSAO_DA_TELA;
  $("#faixa-simulado").hidden = !s.simulado;
  $("#topo-saldo").textContent = s.saldo ? dinheiro(s.saldo.atual) : "informar";
  $("#topo-gasto").textContent = dinheiro(s.gasto_hoje);
  $("#gasto-hoje").textContent = dinheiro(s.gasto_hoje);
  $("#tetos").textContent = `Teto: ${dinheiro(s.teto_video)} por vídeo · ${dinheiro(s.teto_dia)} por dia`;
  renderGrafico(s.ultimos7);
  renderGeracoes();
  if (estado.ultimoGasto !== s.gasto_hoje) {
    estado.ultimoGasto = s.gasto_hoje;
    atualizarPreco();  // o gasto do dia mudou: confere o teto de novo
  }
}

$("#topo-saldo-botao").addEventListener("click", async () => {
  if (await atualizarSaldo(estado.servidor?.saldo?.atual)) carregarEstado();
});

let temporizadorEstado;
async function carregarEstado() {
  clearTimeout(temporizadorEstado);
  try {
    estado.servidor = await api("/api/estado");
    renderServidor();
  } catch (erro) {
    $("#topo-gasto").textContent = erro.message === MODO_MUDOU ? "Recarregue a página" : "CENA fechada";
  }
  const andando = (estado.servidor?.geracoes || []).some((g) => EM_ANDAMENTO.has(g.status));
  temporizadorEstado = setTimeout(carregarEstado, andando ? 3000 : 15000);
}

// ---------- início ----------

function ligarEventos() {
  document.querySelectorAll("#abas button").forEach((botao) =>
    botao.addEventListener("click", () => trocarModo(botao.dataset.modo)));
  document.querySelectorAll("#versao-botoes button").forEach((botao) =>
    botao.addEventListener("click", () => definirVersao(botao.dataset.valor)));
  document.querySelectorAll("#duracao-botoes button").forEach((botao) =>
    botao.addEventListener("click", () => definirDuracao(botao.dataset.valor)));
  $("#duracao").addEventListener("input", (evento) => definirDuracao(evento.target.value));
  document.querySelectorAll("#qualidade-botoes button").forEach((botao) =>
    botao.addEventListener("click", () => definirQualidade(botao.dataset.valor)));
  $("#roteiro").addEventListener("input", () => {
    atualizarPreco();
    salvarPreferencias();
  });
  for (const id of ["#estilo", "#sem-sangue", "#proporcao", "#audio", "#rascunho"]) {
    $(id).addEventListener("change", () => {
      atualizarRascunho();
      atualizarPreco();
      salvarPreferencias();
    });
  }
  $("#gerar").addEventListener("click", abrirConfirmacao);
  $("#modal-confirmar").addEventListener("click", confirmarGeracao);
  $("#modal-cancelar").addEventListener("click", fecharModal);
  $("#modal-fechar").addEventListener("click", fecharModal);
  $("#modal").addEventListener("click", (evento) => {
    if (evento.target === $("#modal")) fecharModal();
  });
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && !$("#modal").hidden) fecharModal();
  });
  // Soltar um arquivo fora dos quadros fazia o Chrome abrir o arquivo e sair da CENA.
  window.addEventListener("dragover", (evento) => evento.preventDefault());
  window.addEventListener("drop", (evento) => {
    evento.preventDefault();
    if (evento.dataTransfer && evento.dataTransfer.files.length) {
      avisar("Solte o arquivo em cima de um dos quadros (imagem, vídeo ou personagem).");
    }
  });
  window.addEventListener("beforeunload", (evento) => {
    if (temMidias()) {
      evento.preventDefault();
      evento.returnValue = "";
    }
  });
}

function iniciar() {
  const preferencias = carregarPreferencias();
  if (preferencias.roteiro) $("#roteiro").value = preferencias.roteiro;
  if (preferencias.estilo) $("#estilo").value = preferencias.estilo;
  if (preferencias.proporcao) $("#proporcao").value = preferencias.proporcao;
  if (typeof preferencias.sem_sangue === "boolean") $("#sem-sangue").checked = preferencias.sem_sangue;
  if (typeof preferencias.audio === "boolean") $("#audio").checked = preferencias.audio;
  if (typeof preferencias.rascunho === "boolean") $("#rascunho").checked = preferencias.rascunho;
  ligarEventos();
  atualizarRascunho();
  definirVersao(preferencias.genjutsuVersao || "light");
  definirDuracao(preferencias.duracao || 5);
  definirQualidade(preferencias.resolucao || "480p");
  trocarModo(MODOS[preferencias.modo] ? preferencias.modo : "imagem");
  carregarEstado();
  setInterval(atualizarTempos, 1000);
}

iniciar();
