"use strict";

const ARTE = "/static/anime/duelo.webp";
const CHAVE_EDITOR = "cena-anime-v1";
const EXEMPLO = "Num terraço sob a chuva, uma lutadora de aura violeta enfrenta um rival de cabelos brancos envolto em chamas laranja.";
const ETAPAS_INICIAIS = [
  { nome: "Encarada", arte: "0", peso: 2, acao: "Os dois se encaram à distância. A tensão cresce enquanto o vento agita as roupas." },
  { nome: "Investida", arte: "1", peso: 3, acao: "Os dois disparam um contra o outro, deixando rastros no ar." },
  { nome: "Impacto", arte: "2", peso: 3, acao: "Os punhos se encontram no centro do quadro. O tempo para por um instante." },
  { nome: "Desfecho", arte: "3", peso: 2, acao: "Os dois se afastam, deslizando pelo chão. O rival recupera o equilíbrio e ergue o olhar." },
];
const intervalo = Direcao.intervalo;

const editor = {
  modo: "kling_imagem",
  entradas: {
    kling_texto: { roteiro: "", dirigir: false, incluir: false },
    kling_imagem: { roteiro: "", dirigir: false, incluir: false },
  },
  etapas: ETAPAS_INICIAIS.slice(),
  sequencia: [],
  imagem: null,
  imagemFinal: null,
  servidor: null,
  preco: null,
  selecionada: null,
  confirmacao: null,
  enviando: false,
  lendo: 0,
};

function porImagem() {
  return editor.modo === "kling_imagem";
}

function duracao() {
  return $("#duracao").valueAsNumber;
}

function mensagem(seletor, texto = "") {
  const campo = $(seletor);
  campo.textContent = texto;
  campo.hidden = !texto;
}

let tempoToast;
function avisar(texto) {
  mensagem("#toast", texto);
  clearTimeout(tempoToast);
  tempoToast = setTimeout(() => mensagem("#toast"), 3800);
}

// Guarda o trabalho escrito no navegador. Arquivos e links de upload vivem só na página.
function salvarEditor() {
  editor.entradas[editor.modo] = {
    roteiro: $("#roteiro").value, dirigir: $("#dirigir").checked, incluir: $("#incluir").checked,
  };
  atualizarResumo();
  const ajustes = { semSangue: $("#sem-sangue").checked };
  for (const seletor of document.querySelectorAll("#proporcao, #qualidade, #controles-direcao select, #duracao")) {
    ajustes[seletor.id] = seletor.value;
  }
  try {
    localStorage.setItem(CHAVE_EDITOR, JSON.stringify({
      modo: editor.modo, entradas: editor.entradas, ajustes,
      etapas: editor.etapas.map(({ nome, acao, peso, arte }) => ({ nome, acao, peso, arte })),
    }));
  } catch { /* O editor também funciona quando o navegador bloqueia o armazenamento. */ }
}

function restaurarEditor() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_EDITOR));
    if (!salvo) return;
    for (const modo of Object.keys(editor.entradas)) {
      const entrada = salvo.entradas?.[modo];
      if (typeof entrada?.roteiro === "string") editor.entradas[modo] = entrada;
    }
    if (Object.hasOwn(editor.entradas, salvo.modo)) editor.modo = salvo.modo;
    if (Array.isArray(salvo.etapas) && salvo.etapas.length &&
        salvo.etapas.every((e) => e && typeof e.acao === "string" && typeof e.nome === "string" && [1, 2, 3].includes(e.peso))) {
      editor.etapas = salvo.etapas.map(({ nome, acao, peso, arte }) => ({ nome, acao, peso, arte }));
    }
    // Não introduza chutes ou destruição nos roteiros anteriores à versão 10.
    for (const select of document.querySelectorAll("#proporcao, #qualidade, #controles-direcao select")) {
      const valor = salvo.ajustes?.[select.id];
      if ([...select.options].some((o) => o.value === valor)) select.value = valor;
      else if (["golpes", "cenario"].includes(select.id)) select.value = "";
    }
    $("#sem-sangue").checked = salvo.ajustes?.semSangue ?? Boolean(salvo.entradas?.[editor.modo]?.dirigir);
    if (salvo.ajustes?.duracao) $("#duracao").value = salvo.ajustes.duracao;
  } catch { /* Ignora preferências corrompidas. */ }
}

function trocarModo(modo) {
  editor.modo = modo;
  $("#modo-texto").setAttribute("aria-pressed", String(!porImagem()));
  $("#modo-imagem").setAttribute("aria-pressed", String(porImagem()));
  $("#quadro-inicial").hidden = !porImagem();
  $("#opcional").hidden = !porImagem();
  $("#proporcao").hidden = porImagem();
  $("#formato-imagem").hidden = !porImagem();
  const entrada = editor.entradas[modo];
  $("#roteiro").value = entrada.roteiro;
  $("#roteiro").placeholder = porImagem()
    ? "Descreva a luta entre os dois quadros. Quem ataca, como o rival responde e onde a cena termina?"
    : "Descreva os lutadores, o cenário e a sequência de golpes…";
  $("#dirigir").checked = entrada.dirigir;
  $("#incluir").checked = entrada.incluir;
  avisoEnvio();
  mensagem("#erro-editor");
  mostrarStoryboard();
  if (editor.servidor) atualizarPreco();
  salvarEditor();
}

function montarRoteiro() {
  const ajustes = {};
  for (const select of document.querySelectorAll("#controles-direcao select")) ajustes[select.id] = select.value;
  return Direcao.montar({
    texto: $("#roteiro").value,
    ajustes: $("#dirigir").checked ? ajustes : null,
    etapas: $("#incluir").checked ? editor.sequencia : [],
    semSangue: $("#sem-sangue").checked,
  });
}

function atualizarResumo() {
  const direcao = $("#dirigir").checked;
  const etapas = $("#incluir").checked;
  const partes = [];
  if ($("#roteiro").value.trim()) partes.push("Meu texto");
  if (direcao) partes.push("Direção");
  if (etapas) partes.push("Coreografia");
  $("#partes-prompt").textContent = partes.join(" + ") || "Sem instruções extras";
  $("#ir-direcao").hidden = direcao || etapas;
  $("#so-meu").hidden = !direcao && !etapas;
  $("#ajuda-direcao").textContent = direcao
    ? "Confira os ajustes em Ver prompt."
    : "Mudar uma opção ativa os ajustes selecionados.";
  const numero = Array.from(montarRoteiro()).length;
  $("#contagem").textContent = numero.toLocaleString("pt-BR") + " / 52.000";
  $("#contagem").classList.toggle("limite", numero > 52000);
  const marcacoes = porImagem() && /(^|\s)@[\p{L}\p{N}_-]+/u.test($("#roteiro").value);
  mensagem("#aviso-marcas", marcacoes
    ? "Aqui, @ é apenas texto. Use os campos de início e fim e descreva o que acontece entre eles." : "");
}

function soMeuTexto() {
  $("#dirigir").checked = $("#incluir").checked = false;
  reiniciarPrevia();
  salvarEditor();
}

function carregarOpcoes() {
  for (const [id, grupo] of Object.entries(Direcao.opcoes)) {
    const select = $("#" + id);
    select.add(new Option("Sem ajuste", ""));
    for (const [valor, [rotulo, texto]] of Object.entries(grupo)) {
      const opcao = new Option(rotulo, valor);
      opcao.title = texto;
      select.add(opcao);
    }
    select.value = Direcao.cinema[id];
  }
}

function avisoEnvio() {
  mensagem("#aviso-envio", simuladoAoAbrir === false
    ? "Consultar preço envia " + (porImagem() ? "as imagens escolhidas e o prompt" : "o prompt") +
      " à Higgsfield. A geração exige confirmação."
    : simuladoAoAbrir === true ? "Simulação local. Nenhum envio à Higgsfield." : "");
}

function parametros() {
  const resolucao = $("#qualidade").value;
  const entrada = { modo: editor.modo, duracao: duracao(), resolucao, rascunho: resolucao === "480p" };
  if (!porImagem()) entrada.proporcao = $("#proporcao").value;
  return entrada;
}

function definirDuracao(valor) {
  $("#duracao").value = valor;
  $("#segundos").value = duracao();
  $("#duracao").style.setProperty("--progresso", (duracao() - 3) * 100 / 42 + "%");
  $("#duracao").setAttribute("aria-valuetext", duracao() + " segundos");
  $("#posicao").max = duracao();
  renderEtapas();
  reiniciarPrevia();
  if (editor.servidor) atualizarPreco();
  salvarEditor();
}

function renderEtapas() {
  const lista = $("#etapas");
  lista.replaceChildren();
  editor.sequencia = Quadros.sequencia(editor.etapas, duracao());
  editor.sequencia.forEach((etapa, indice) => {
    const botao = elemento("button", "etapa");
    botao.title = etapa.acao;
    botao.setAttribute("aria-label", `Editar ${etapa.nome}, ${intervalo(etapa)}`);
    const quadro = elemento("span", "quadro");
    quadro.dataset.arte = etapa.arte;
    if (etapa.recorte) {
      const foto = elemento("img");
      foto.src = etapa.recorte.previa;
      foto.alt = "";
      quadro.append(foto);
    }
    const titulo = elemento("span", "titulo");
    titulo.append(elemento("strong", "", etapa.nome), $("#icone-editar").content.cloneNode(true));
    botao.append(quadro, elemento("span", "intervalo", intervalo(etapa)), titulo);
    botao.addEventListener("click", () => abrirEtapa(indice));
    lista.append(botao);
  });
  const manga = editor.etapas.some((etapa) => etapa.arte === "manga");
  const comRecortes = editor.etapas.some((etapa) => etapa.recorte);
  mensagem("#nota-manga", !manga ? "" : comRecortes
    ? "Os recortes desta prévia ficam no navegador. Só as imagens selecionadas no painel e o roteiro vão para o Kling."
    : "O roteiro foi salvo. Importe as páginas novamente para recuperar os recortes da prévia.");
}

let indiceEdicao;
function abrirEtapa(indice) {
  pausar();
  indiceEdicao = indice;
  const etapa = editor.etapas[indice];
  $("#titulo-editar").textContent = etapa ? "Editar etapa" : "Nova etapa";
  $("#nome-etapa").value = etapa?.nome || "";
  $("#acao-etapa").value = etapa?.acao || "";
  $("#peso-etapa").value = etapa?.peso || 2;
  $("#excluir").hidden = !etapa || editor.etapas.length === 1;
  const ordem = $("#ordem-etapa");
  ordem.replaceChildren();
  const quantidade = editor.etapas.length + (etapa ? 0 : 1);
  for (let i = 0; i < quantidade; i++) ordem.add(new Option(`${i + 1}ª etapa`, i));
  ordem.value = indice;
  $("#editar").showModal();
  $("#nome-etapa").focus();
}

function aplicarEdicao(remover) {
  const nome = $("#nome-etapa").value.trim();
  const acao = $("#acao-etapa").value.trim();
  if (!remover && (!nome || !acao)) {
    $(nome ? "#acao-etapa" : "#nome-etapa").focus();
    return;
  }
  const [anterior] = editor.etapas.splice(indiceEdicao, 1);
  if (!remover) {
    const etapa = { ...anterior, nome, acao, peso: Number($("#peso-etapa").value), arte: anterior?.arte ?? "livre" };
    editor.etapas.splice(Number($("#ordem-etapa").value), 0, etapa);
    $("#incluir").checked = true;
  } else if (anterior.recorte) {
    URL.revokeObjectURL(anterior.recorte.previa);
  }
  sincronizarRecortes();
  $("#editar").close();
  renderEtapas();
  reiniciarPrevia();
  salvarEditor();
}

// As ilustrações servem de guia de tempo. Apenas o botão de geração chama o modelo.
let animacao = 0;
let instanteInicial = 0;
let etapaVisivel = -1;

function tempo(segundos) {
  return "0:" + String(Math.floor(segundos)).padStart(2, "0");
}

function posicionar(segundos) {
  $("#posicao").value = segundos;
  $("#posicao").style.setProperty("--progresso", segundos * 100 / duracao() + "%");
  $("#tempo").textContent = tempo(segundos) + " / " + tempo(duracao());
  const fim = porImagem() && editor.imagemFinal && segundos >= duracao();
  const etapas = editor.sequencia;
  const indice = etapas.findIndex((etapa, i) => segundos < etapa.fim || i === etapas.length - 1);
  const chave = fim ? "fim" : indice;
  if (etapaVisivel === chave) return;
  etapaVisivel = chave;
  const etapa = etapas[indice];
  const incluir = $("#incluir").checked;
  const guia = incluir ? etapa.recorte : null;
  const foto = fim ? editor.imagemFinal : guia || (porImagem() && editor.imagem);
  const exemplo = !foto && !incluir;
  $("#capa").hidden = !foto && !exemplo;
  $("#ilustracao").hidden = Boolean(foto || exemplo);
  if (foto || exemplo) {
    $("#capa").src = foto?.previa || ARTE;
    $("#capa").alt = fim ? "Imagem final" : guia ? etapa.acao : exemplo ? "Arte de exemplo" : "Imagem inicial";
  }
  $("#ilustracao").dataset.arte = etapa.arte;
  $("#legenda").textContent = fim ? "Imagem final" : incluir ? "Storyboard · " + etapa.nome :
    exemplo ? "Arte de exemplo" : "Imagem inicial";
  estadoPontas(Boolean(fim));
  mensagem("#acao-previa", incluir && !fim ? etapa.acao : "");
  document.querySelectorAll(".etapa").forEach((cartao, i) => cartao.classList.toggle("atual", incluir && i === indice));
}

function estadoPontas(fim) {
  $("#alternar-ponta").hidden = !porImagem() || !editor.imagem || !editor.imagemFinal;
  $("#ver-inicio").setAttribute("aria-pressed", String(!fim));
  $("#ver-fim").setAttribute("aria-pressed", String(fim));
}

function botaoReproducao(tocando) {
  const botao = $("#reproduzir");
  botao.title = tocando ? "Pausar storyboard" : "Reproduzir storyboard";
  botao.setAttribute("aria-label", botao.title);
  botao.querySelector("use").setAttribute("href", tocando ? "#i-pausa" : "#i-play");
}

function pausar() {
  cancelAnimationFrame(animacao);
  animacao = 0;
  botaoReproducao(false);
}

function reiniciarPrevia() {
  pausar();
  etapaVisivel = -1;
  $("#posicao").value = 0;
  $("#posicao").style.setProperty("--progresso", "0%");
  $("#tempo").textContent = "0:00 / " + tempo(duracao());
  estadoPontas(false);
  const foto = (porImagem() && editor.imagem) || ($("#incluir").checked && editor.etapas[0]?.recorte);
  $("#capa").src = foto ? foto.previa : ARTE;
  $("#capa").alt = foto ? "Imagem inicial escolhida para animar" : "Dois lutadores em um terraço sob a chuva, entre raios violetas e faíscas laranja.";
  $("#capa").hidden = false;
  $("#ilustracao").hidden = true;
  $("#legenda").textContent = foto ? (foto === editor.imagem ? "Imagem inicial" : "Prévia local do mangá") : "Storyboard de exemplo";
  mensagem("#acao-previa");
  document.querySelector(".etapa.atual")?.classList.remove("atual");
}

function reproduzir() {
  if (animacao) return pausar();
  const inicio = $("#posicao").valueAsNumber;
  instanteInicial = performance.now() - (inicio >= duracao() ? 0 : inicio * 1000);
  botaoReproducao(true);
  function quadro(agora) {
    const segundos = Math.min(duracao(), Math.max(0, (agora - instanteInicial) / 1000));
    posicionar(segundos);
    if (segundos >= duracao()) pausar();
    else animacao = requestAnimationFrame(quadro);
  }
  animacao = requestAnimationFrame(quadro);
}

function mostrarStoryboard() {
  editor.selecionada = null;
  $("#titulo-previa").textContent = "Prévia da cena";
  $("#video").pause();
  $("#video").hidden = $("#baixar").hidden = $("#voltar").hidden = $("#andamento").hidden = true;
  $("#abrir-manga").hidden = false;
  $("#previa").hidden = false;
  reiniciarPrevia();
}

function atualizarImagens() {
  for (const [chave, sufixo, id, titulo] of [
    ["imagem", "", "imagem", "Início"], ["imagemFinal", "-final", "final", "Fim"],
  ]) {
    const foto = editor[chave];
    const miniatura = $("#miniatura" + sufixo);
    miniatura.hidden = $("#remover-" + id).hidden = $("#recorte" + sufixo).hidden = !foto;
    if (foto) miniatura.src = foto.previa;
    else miniatura.removeAttribute("src");
    $("#escolher-" + id).title = foto ? foto.arquivo.name + " · " + foto.largura + " × " + foto.altura : "Escolher imagem";
    $("#nome-" + id).textContent = foto ? titulo + " · " + Imagens.formato(foto) :
      chave === "imagem" ? titulo : "Fim · opcional";
  }
  $("#inverter").hidden = !editor.imagem || !editor.imagemFinal;
  $("#formato-imagem").textContent = Imagens.formato(editor.imagem);
  mensagem("#aviso-imagens", Imagens.aviso(editor.imagem, editor.imagemFinal));
  $("#dica-imagens").textContent = editor.imagem || editor.imagemFinal
    ? "O quadro inicial define o formato. Páginas inteiras podem aparecer no vídeo."
    : "Arraste uma imagem por vez ou escolha as duas juntas.";
  mensagem("#erro-editor");
  mostrarStoryboard();
}

// Só troca o par depois de decodificar todos os arquivos. Uma leitura antiga
// não pode sobrescrever uma escolha nova nem misturar dois pares.
const versoes = { imagem: 0, imagemFinal: 0 };
async function substituir(trocas, vinculada = false, ajuste = null) {
  const chaves = Object.keys(trocas);
  const versao = chaves.map((chave) => ++versoes[chave]);
  editor.lendo++;
  renderPreco();
  try {
    const resultados = await Promise.allSettled(chaves.map((chave) => Imagens.ler(trocas[chave])));
    const falha = resultados.find((r) => r.status === "rejected");
    const desatualizado = chaves.some((chave, i) => versoes[chave] !== versao[i]);
    if (falha || desatualizado) {
      for (const r of resultados) if (r.value) URL.revokeObjectURL(r.value.previa);
      if (!desatualizado) throw falha.reason;
      return;
    }
    chaves.forEach((chave, i) => {
      if (editor[chave]) URL.revokeObjectURL(editor[chave].previa);
      const foto = resultados[i].value;
      editor[chave] = foto && { ...foto, vinculada, ajuste };
    });
    atualizarImagens();
  } finally {
    editor.lendo--;
    renderPreco();
  }
}

function definirImagem(arquivo, final = false, vinculada = false) {
  return substituir({ [final ? "imagemFinal" : "imagem"]: arquivo }, vinculada)
    .catch((erro) => mensagem("#erro-editor", erro.message));
}

// Ao reordenar um mangá, os extremos acompanham os recortes. Uma imagem manual fica fixa.
function sincronizarRecortes() {
  editor.etapas.forEach((etapa, i) => {
    if (etapa.arte === "manga" && /^Plano \d+$/.test(etapa.nome)) etapa.nome = "Plano " + (i + 1);
  });
  const recortes = editor.etapas.filter((e) => e.recorte);
  if (editor.imagem?.vinculada && editor.imagem.arquivo !== recortes[0]?.recorte.arquivo) {
    definirImagem(recortes[0]?.recorte.arquivo, false, true);
  }
  const fim = recortes.length > 1 ? recortes.at(-1).recorte.arquivo : null;
  if (editor.imagemFinal?.vinculada && editor.imagemFinal.arquivo !== fim) definirImagem(fim, true, true);
}

async function aplicarManga(planos, segundos, usarFinal) {
  await substituir({ imagem: planos[0].arquivo,
    imagemFinal: usarFinal && planos.length > 1 ? planos.at(-1).arquivo : null }, true);
  for (const etapa of editor.etapas) {
    if (etapa.recorte) URL.revokeObjectURL(etapa.recorte.previa);
  }
  editor.etapas = planos.map(({ arquivo, acao, peso }, i) => ({
    nome: "Plano " + (i + 1), acao, peso, arte: "manga",
    recorte: { arquivo, previa: URL.createObjectURL(arquivo) },
  }));
  editor.entradas.kling_imagem.incluir = true;
  trocarModo("kling_imagem");
  definirDuracao(segundos);
  avisar("Cena montada no editor. Confira o roteiro em Ver prompt.");
}

async function usarArte() {
  try {
    const resposta = await fetch(ARTE);
    if (!resposta.ok) throw new Error("A arte de exemplo está indisponível.");
    const blob = await resposta.blob();
    definirImagem(new File([blob], "duelo.webp", { type: blob.type }));
  } catch (erro) {
    mensagem("#erro-editor", erro.message);
  }
}

// A tabela é local. Uma geração só é submetida após a segunda ação no diálogo.
let numeroConsulta = 0;
function custo(valor) {
  return "US$ " + valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function renderPreco() {
  const preco = editor.preco;
  const conectado = editor.servidor?.versao === VERSAO_DA_TELA;
  $("#preco").textContent = preco ? "≈ " + custo(preco.aproximado) : "—";
  $("#preco").title = simuladoAoAbrir ? "Preço de referência. A simulação não cobra nada." : "Estimativa antes da cotação";
  $("#acao-gerar").textContent = preco?.bloqueado ? "Acima do limite" : simuladoAoAbrir ? "Simular vídeo" : "Consultar preço";
  $("#gerar").disabled = !conectado || !preco || preco.bloqueado || editor.enviando || editor.lendo > 0;
  $("#inverter").disabled = editor.lendo > 0;
  let aviso = preco?.motivos.join(" ") || "";
  if (preco?.bloqueado && preco.precos.linhas.find((l) => l.resolucao === "480p")?.cabe) {
    aviso += " O rascunho em 480p cabe no limite.";
  } else if (preco?.bloqueado && duracao() > 3) {
    aviso += " Experimente diminuir a duração.";
  }
  mensagem("#limites", aviso);
}

async function atualizarPreco() {
  const numero = ++numeroConsulta;
  editor.preco = null;
  renderPreco();
  try {
    const preco = await api("/api/tabela", parametros());
    if (numero !== numeroConsulta) return;
    editor.preco = preco;
    renderPreco();
  } catch (erro) {
    if (numero === numeroConsulta) mensagem("#erro-editor", erro.message);
  }
}

function mostrarPrompt(roteiro, paraCotacao = false) {
  pausar();
  referencias.revisar();
  $("#titulo-revisao").textContent = "Prompt do Kling";
  const arquivos = $("#rever-imagens");
  arquivos.replaceChildren();
  if (porImagem()) {
    for (const [nome, foto] of [["Início", editor.imagem], ["Fim", editor.imagemFinal]]) {
      if (!foto) continue;
      const linha = elemento("div");
      const mini = elemento("img");
      mini.src = foto.previa;
      mini.alt = "";
      const detalhes = elemento("div");
      detalhes.append(elemento("strong", "", nome + " · " + foto.largura + " × " + foto.altura),
        elemento("span", "", foto.arquivo.name));
      linha.append(mini, detalhes);
      arquivos.append(linha);
    }
  }
  arquivos.hidden = !arquivos.childElementCount;
  mensagem("#alerta-revisao", porImagem() ? [$("#aviso-imagens").textContent, $("#aviso-marcas").textContent].filter(Boolean).join(" ") : "");
  $("#juntar").hidden = paraCotacao || !roteiro || !($("#dirigir").checked || $("#incluir").checked);
  $("#prompt").textContent = roteiro || (porImagem() ? "Sem prompt de texto." : "Escreva o roteiro da cena.");
  $("#copiar").hidden = !roteiro;
  $("#copiar").textContent = "Copiar prompt";
  $("#cotacao").hidden = $("#confirmar").hidden = true;
  mensagem("#erro-modal");
  $("#revisao").showModal();
}

function exibirCotacao(cotacao) {
  const resumo = $("#resumo");
  const itens = [...cotacao.resumo];
  if (cotacao.simulado) itens.push(["Preço de referência", custo(cotacao.usd)]);
  itens.push([cotacao.simulado ? "Gasto hoje (teste)" : "Gasto hoje", custo(cotacao.gasto_hoje)],
    ["Hoje, com esta", `${custo(cotacao.gasto_depois)} (teto do dia: ${custo(cotacao.teto_dia)})`]);
  if (cotacao.saldo) itens.push(["Saldo", `${custo(cotacao.saldo.atual)} → depois ${custo(cotacao.saldo.atual - cotacao.usd)}`]);
  for (const [rotulo, texto] of itens) {
    resumo.append(elemento("dt", "", rotulo), elemento("dd", "", texto));
  }
  const regra = cotacao.fonte === "regra";
  let fonte = regra ? "Geração paga · valor calculado pela regra do Kling" : "Geração paga · cotação do Higgsfield";
  if (cotacao.simulado) fonte = "Simulação local sem cobrança · MP4 de teste de 5 s";
  $("#fonte").textContent = fonte;
  mensagem("#bloqueio", cotacao.motivos.join(" "));
  $("#confirmar").textContent = cotacao.simulado ? "Simular sem custo" :
    "Gerar · " + (regra ? "até " : "") + custo(cotacao.usd);
  $("#confirmar").hidden = false;
  $("#confirmar").disabled = cotacao.bloqueado;
}

async function consultarCotacao() {
  const entrada = { ...parametros(), roteiro: montarRoteiro(), simulado: simuladoAoAbrir };
  const imagem = porImagem() ? editor.imagem : null;
  const final = porImagem() ? editor.imagemFinal : null;
  if (Array.from(entrada.roteiro).length > 52000) {
    mensagem("#erro-editor", "Encurte o roteiro para até 52.000 caracteres antes de enviar.");
    return;
  }
  if (!porImagem() && !$("#roteiro").value.trim()) {
    mensagem("#erro-editor", "Descreva a cena ou use o exemplo para começar.");
    $("#roteiro").focus();
    return;
  }
  if (porImagem() && !imagem) {
    mensagem("#erro-editor", "Escolha a imagem inicial para animar.");
    $("#escolher-imagem").focus();
    return;
  }
  mensagem("#erro-editor");
  mostrarPrompt(entrada.roteiro, true);
  $("#titulo-revisao").textContent = simuladoAoAbrir ? "Confirmar simulação" : "Confirmar geração paga";
  $("#resumo").replaceChildren();
  $("#cotacao").hidden = false;
  mensagem("#bloqueio");
  const revisao = { entrada, cotacao: null };
  editor.confirmacao = revisao;
  try {
    for (const [posicao, foto] of [["inicial", imagem], ["final", final]]) {
      if (!foto) continue;
      if (!foto.url) {
        $("#fonte").textContent = `Enviando a imagem ${posicao}…`;
        const enviado = await subirArquivo(foto.arquivo);
        if (editor.confirmacao !== revisao) return;
        foto.url = enviado.url;
      }
      entrada["imagem_" + posicao] = { url: foto.url };
    }
    $("#fonte").textContent = "Consultando preço…";
    const cotacao = await api("/api/estimar", entrada);
    if (editor.confirmacao !== revisao) return;
    revisao.cotacao = cotacao;
    exibirCotacao(cotacao);
  } catch (erro) {
    if (editor.confirmacao !== revisao) return;
    $("#cotacao").hidden = true;
    mensagem("#erro-modal", erro.message);
  }
}

async function confirmar() {
  const revisao = editor.confirmacao;
  if (editor.enviando || !revisao?.cotacao || revisao.cotacao.bloqueado) return;
  editor.enviando = true;
  $("#confirmar").disabled = true;
  $("#confirmar").textContent = "Enviando…";
  $("#revisao [data-fechar]").disabled = true;
  try {
    const resultado = await api("/api/gerar", {
      ...revisao.entrada, usd_confirmado: revisao.cotacao.usd, simulado: revisao.cotacao.simulado,
    });
    editor.selecionada = resultado.id;
    $("#revisao").close();
    mostrarResultado({ id: resultado.id, status: "queued" });
    $("#tela").scrollIntoView({ block: "nearest" });
  } catch (erro) {
    $("#confirmar").hidden = true;
    mensagem("#erro-modal", erro.message);
  } finally {
    editor.enviando = false;
    $("#revisao [data-fechar]").disabled = false;
    renderPreco();
    await carregarEstado();
  }
}

function mostrarResultado(item) {
  pausar();
  editor.selecionada = item.id;
  $("#titulo-previa").textContent = simuladoAoAbrir ? "Vídeo de teste · o Kling não foi chamado" : "Vídeo de anime";
  $("#previa").hidden = true;
  $("#abrir-manga").hidden = true;
  $("#voltar").hidden = false;
  const video = $("#video");
  const fonte = item.status === "completed" && (item.video_local || urlTocavel(item.video_url));
  video.hidden = !fonte;
  $("#andamento").hidden = Boolean(fonte);
  $("#baixar").hidden = !item.video_local;
  if (item.video_local) $("#baixar").href = item.video_local;
  if (fonte) {
    if (video.getAttribute("src") !== fonte) video.src = fonte;
    return;
  }
  video.pause();
  $("#situacao").textContent = STATUS[item.status]?.[0] || item.status;
  $("#cancelar-fila").hidden = item.status !== "queued";
  let detalhe = "";
  if (item.status === "completed") detalhe = "Preparando o vídeo local…";
  if (item.status === "in_progress") detalhe = "Você pode acompanhar esta cena no histórico.";
  mensagem("#detalhe", item.erro || detalhe);
}

async function cancelarFila() {
  $("#cancelar-fila").disabled = true;
  try {
    await api("/api/cancelar", { id: editor.selecionada });
  } catch (erro) {
    avisar(erro.message);
  } finally {
    $("#cancelar-fila").disabled = false;
    await carregarEstado();
  }
}

function geracoesAnime() {
  return editor.servidor.geracoes.filter((g) => g.modo === "kling_texto" || g.modo === "kling_imagem");
}

function renderHistorico() {
  const servidor = editor.servidor;
  const itens = geracoesAnime().reverse();
  $("#gastos").textContent = `Gasto hoje na CENA · ${dinheiro(servidor.gasto_hoje)} de ${dinheiro(servidor.teto_dia)}`;
  const lista = $("#registros");
  lista.replaceChildren();
  if (!itens.length) lista.append(elemento("p", "", "Nenhum anime gerado ainda."));
  for (const item of itens) {
    const botao = elemento("button");
    const data = new Date(item.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    botao.append(elemento("strong", "", `${NOME_CURTO[item.modo]} · ${item.duracao}s · ${item.resolucao}`),
      elemento("span", "", `${data} · ${STATUS[item.status]?.[0] || item.status} · ${valorDaGeracao(item)}`));
    if (item.prompt) botao.title = item.prompt;
    botao.addEventListener("click", () => {
      $("#lista").close();
      mostrarResultado(item);
      $("#tela").scrollIntoView({ block: "nearest" });
    });
    lista.append(botao);
  }
}

let numeroEstado = 0;
let temporizador;
async function carregarEstado() {
  const numero = ++numeroEstado;
  clearTimeout(temporizador);
  let espera = 3000;
  try {
    const dados = await api("/api/estado");
    if (numero !== numeroEstado) return;
    const anterior = editor.servidor;
    editor.servidor = dados;
    $("#simulado").hidden = false;
    $("#simulado").textContent = dados.simulado ? "Simulado" : "Modo real";
    $("#faixa-simulado").hidden = !dados.simulado;
    avisoEnvio();
    $("#saldo-valor").textContent = dados.saldo ? dinheiro(dados.saldo.atual) : "informar";
    $("#historico").disabled = false;
    mensagem("#conexao", dados.versao !== VERSAO_DA_TELA ? "Reabra a CENA pelo INICIAR.bat e recarregue a página." : "");
    const itens = geracoesAnime();
    if (!anterior && !editor.selecionada) {
      editor.selecionada = itens.findLast((g) => EM_ANDAMENTO.has(g.status))?.id;
    }
    const selecionada = itens.find((g) => g.id === editor.selecionada);
    if (selecionada) mostrarResultado(selecionada);
    if ($("#lista").open) renderHistorico();
    const baixando = selecionada?.status === "completed" && !selecionada.arquivo && !selecionada.erro;
    if (!itens.some((g) => EM_ANDAMENTO.has(g.status)) && !baixando) {
      espera = 15000;
    }
    if (anterior?.gasto_hoje !== dados.gasto_hoje ||
        anterior?.teto_video !== dados.teto_video || anterior?.teto_dia !== dados.teto_dia) {
      atualizarPreco();
    }
  } catch (erro) {
    if (numero !== numeroEstado) return;
    editor.servidor = null;
    $("#historico").disabled = true;
    mensagem("#conexao", erro.message === MODO_MUDOU ? MODO_MUDOU :
      "Conexão com a CENA interrompida. Verifique se o servidor local está aberto.");
  }
  if (numero !== numeroEstado) return;
  renderPreco();
  temporizador = setTimeout(carregarEstado, espera);
}

function ligarImagens() {
  const enquadrar = Imagens.ligarCorte((chave, arquivo, ajuste) => substituir({ [chave]: arquivo }, false, ajuste));
  function escolher(arquivos, final) {
    const lista = [...arquivos];
    if (lista.length > 2) manga.abrir(lista);
    else if (lista.length === 2) {
      substituir({ imagem: lista[0], imagemFinal: lista[1] })
        .catch((erro) => mensagem("#erro-editor", erro.message));
    } else if (lista.length) definirImagem(lista[0], final);
  }
  for (const [chave, sufixo, id] of [["imagem", "", "imagem"], ["imagemFinal", "-final", "final"]]) {
    const input = $("#arquivo" + sufixo);
    $("#escolher-" + id).onclick = () => input.click();
    $("#remover-" + id).onclick = () => definirImagem(null, Boolean(sufixo));
    $("#recorte" + sufixo).onclick = () => {
      pausar();
      $("#video").pause();
      if (editor[chave]) enquadrar(chave, editor[chave]);
    };
    input.onchange = () => {
      escolher(input.files, Boolean(sufixo));
      input.value = "";
    };
    const envio = $("#envio" + sufixo);
    envio.ondragover = () => envio.classList.add("arrastando");
    envio.ondragleave = () => envio.classList.remove("arrastando");
    envio.ondrop = (evento) => {
      envio.classList.remove("arrastando");
      escolher(evento.dataTransfer.files, Boolean(sufixo));
    };
  }
  $("#inverter").onclick = () => {
    [editor.imagem, editor.imagemFinal] = [editor.imagemFinal, editor.imagem];
    editor.imagem.vinculada = editor.imagemFinal.vinculada = false;
    atualizarImagens();
  };
  $("#usar-arte").onclick = usarArte;
  window.addEventListener("dragover", (evento) => evento.preventDefault());
  window.addEventListener("drop", (evento) => evento.preventDefault());
}

function ligarEditor() {
  $("#modo-texto").onclick = () => trocarModo("kling_texto");
  $("#modo-imagem").onclick = () => trocarModo("kling_imagem");
  $("#ampliar").onclick = () => {
    pausar();
    $("#video").pause();
    referencias.prepararLeitor();
    $("#nota-juntar").hidden = true;
    $("#roteiro-grande").value = $("#roteiro").value;
    $("#ampliado").showModal();
    $("#roteiro-grande").focus();
  };
  $("#aplicar-texto").onclick = () => {
    $("#roteiro").value = $("#roteiro-grande").value;
    if (!$("#nota-juntar").hidden) soMeuTexto();
    else salvarEditor();
    $("#ampliado").close();
    mensagem("#erro-editor");
  };
  $("#exemplo").onclick = () => {
    if ($("#roteiro").value.trim() && !window.confirm("Substituir seu texto pelo exemplo?")) return;
    $("#roteiro").value = EXEMPLO;
    mensagem("#erro-editor");
    salvarEditor();
  };
  $("#limpar").onclick = () => {
    $("#roteiro").value = "";
    $("#roteiro").focus();
    salvarEditor();
  };
  $("#roteiro").oninput = () => {
    mensagem("#erro-editor");
    salvarEditor();
  };
  $("#so-meu").onclick = soMeuTexto;
  $("#ir-direcao").onclick = () => {
    $(".direcao").scrollIntoView({ block: "center" });
    $("#cinema").focus({ preventScroll: true });
  };
  const temAjuste = () => $("#sem-sangue").checked ||
    [...document.querySelectorAll("#controles-direcao select")].some((s) => s.value);
  $("#dirigir").onchange = () => {
    if ($("#dirigir").checked && !temAjuste()) $("#cinema").click();
    else salvarEditor();
  };
  $("#incluir").onchange = () => {
    reiniciarPrevia();
    salvarEditor();
  };
  $("#cinema").onclick = () => {
    for (const [id, valor] of Object.entries(Direcao.cinema)) $("#" + id).value = valor;
    $("#dirigir").checked = true;
    salvarEditor();
    avisar("Luta de cinema ativada. Seu texto foi mantido.");
  };
  $("#zerar-direcao").onclick = () => {
    for (const select of document.querySelectorAll("#controles-direcao select")) select.value = "";
    $("#dirigir").checked = $("#sem-sangue").checked = false;
    salvarEditor();
  };
  $("#longa").onclick = () => {
    $("#qualidade").value = "1080p";
    definirDuracao(45);
  };
  $("#proporcao").onchange = salvarEditor;
  $("#qualidade").onchange = () => {
    atualizarPreco();
    salvarEditor();
  };
  for (const campo of document.querySelectorAll("#controles-direcao select, #sem-sangue")) {
    campo.onchange = () => {
      $("#dirigir").checked = temAjuste();
      salvarEditor();
    };
  }
  $("#duracao").oninput = () => definirDuracao($("#duracao").value);
  $("#segundos").onchange = () => {
    const valor = $("#segundos").valueAsNumber;
    definirDuracao(Number.isFinite(valor) ? Math.round(valor) : duracao());
  };
  $("#nova-etapa").onclick = () => abrirEtapa(editor.etapas.length);
  $("#excluir").onclick = () => aplicarEdicao(true);
  $("#form-etapa").onsubmit = (evento) => {
    evento.preventDefault();
    aplicarEdicao(false);
  };
}

function ligarPrevia() {
  $("#ver-inicio").onclick = reiniciarPrevia;
  $("#ver-fim").onclick = () => {
    pausar();
    posicionar(duracao());
  };
  $("#reproduzir").onclick = reproduzir;
  $("#posicao").oninput = () => {
    const segundos = $("#posicao").valueAsNumber;
    instanteInicial = performance.now() - segundos * 1000;
    posicionar(segundos);
  };
  $("#expandir").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $("#tela").requestFullscreen();
    } catch {
      avisar("Tela cheia indisponível neste navegador.");
    }
  };
  $("#voltar").onclick = mostrarStoryboard;
  $("#saldo").onclick = async () => {
    if (await atualizarSaldo(editor.servidor?.saldo?.atual)) carregarEstado();
  };
  $("#historico").disabled = true;
  $("#historico").onclick = () => {
    pausar();
    $("#video").pause();
    renderHistorico();
    $("#lista").showModal();
  };
  $("#cancelar-fila").onclick = cancelarFila;
}

function ligarRevisao() {
  document.querySelectorAll("[data-fechar]").forEach((botao) => {
    botao.onclick = () => botao.closest("dialog").close();
  });
  $("#ver-prompt").onclick = () => mostrarPrompt(montarRoteiro());
  $("#juntar").onclick = () => {
    referencias.prepararLeitor();
    $("#nota-juntar").hidden = false;
    $("#roteiro-grande").value = $("#prompt").textContent;
    $("#revisao").close();
    $("#ampliado").showModal();
    $("#roteiro-grande").focus();
  };
  $("#copiar").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("#prompt").textContent);
      $("#copiar").textContent = "Copiado";
    } catch {
      mensagem("#erro-modal", "Selecione o texto do prompt e use Ctrl+C para copiar.");
    }
  };
  $("#gerar").onclick = consultarCotacao;
  $("#confirmar").onclick = confirmar;
  $("#revisao").oncancel = (evento) => {
    if (editor.enviando) evento.preventDefault();
  };
  $("#revisao").onclose = () => { editor.confirmacao = null; };
}

const referencias = Referencias.ligar();
carregarOpcoes();
restaurarEditor();
ligarImagens();
ligarEditor();
ligarPrevia();
ligarRevisao();
trocarModo(editor.modo);
definirDuracao(duracao());
carregarEstado();
