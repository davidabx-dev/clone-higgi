"use strict";

const VERSAO_DA_TELA = "12";  // precisa bater com VERSAO no app.py
const LIMITE_ENVIO_MS = 5 * 60 * 1000;
const $ = (seletor) => document.querySelector(seletor);
const dinheiro = (valor) =>
  valor === null || valor === undefined ? "—" : "US$ " + Number(valor).toFixed(2).replace(".", ",");
const EM_ANDAMENTO = new Set(["enviando", "queued", "in_progress"]);
const STATUS = {
  enviando: ["Enviando…", ""],
  queued: ["Na fila…", ""],
  in_progress: ["Gerando…", ""],
  completed: ["Concluído", "verde"],
  failed: ["Falhou · não cobrado", "vermelho"],
  nsfw: ["Bloqueado · não cobrado", "vermelho"],
  canceled: ["Cancelado · não cobrado", ""],
  erro_envio: ["Erro ao enviar", "vermelho"],
  sem_resposta: ["Sem resposta · ver console", "amarelo"],
};
const TIPOS_OK = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "audio/wav", "audio/x-wav", "audio/wave"];
const NOME_CURTO = {
  imagem: "Animar", referencias: "Referências", continuar: "Continuar",
  genjutsu: "Genjutsu", genjutsu_light: "Genjutsu Light", texto: "Texto",
  kling_texto: "Kling · Texto", kling_imagem: "Kling · Imagem",
};

// Mantém o modo que a pessoa viu ao abrir a página, inclusive nos uploads.
let simuladoAoAbrir;
const MODO_MUDOU = "O modo de geração mudou. Recarregue a página antes de continuar.";

async function pedir(caminho, opcoes = {}, limiteMs = 0) {
  if (opcoes.method === "POST" && caminho !== "/api/tabela") {
    if (simuladoAoAbrir === undefined) throw new Error("Aguarde a conexão com a CENA.");
    opcoes.headers["X-Cena-Simulado"] = String(simuladoAoAbrir);
  }
  const controle = new AbortController();
  const temporizador = limiteMs ? setTimeout(() => controle.abort(), limiteMs) : null;
  try {
    const resposta = await fetch(caminho, { ...opcoes, signal: controle.signal });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(dados.erro || `Erro ${resposta.status}`);
    if (caminho === "/api/estado") {
      if (typeof dados.simulado !== "boolean") throw new Error("Estado da CENA inválido.");
      simuladoAoAbrir ??= dados.simulado;
      if (dados.simulado !== simuladoAoAbrir) throw new Error(MODO_MUDOU);
    }
    return dados;
  } catch (erro) {
    throw erro.name === "AbortError"
      ? new Error("Demorou demais (mais de 5 minutos). Tente um trecho menor ou um vídeo mais leve.") : erro;
  } finally {
    clearTimeout(temporizador);
  }
}

async function api(caminho, corpo, limiteMs = 0) {
  const opcoes = corpo === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Cena": "1" },
    body: JSON.stringify(corpo),
  };
  return pedir(caminho, opcoes, limiteMs);
}

function tipoDoArquivo(arquivo) {
  if (arquivo.type) return arquivo.type;
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith(".wav")) return "audio/wav";
  if (nome.endsWith(".mp4")) return "video/mp4";
  return "";
}

function subirArquivo(arquivo) {
  return pedir("/api/upload", {
    method: "POST",
    headers: { "Content-Type": tipoDoArquivo(arquivo), "X-Nome-Arquivo": encodeURIComponent(arquivo.name), "X-Cena": "1" },
    body: arquivo,
  }, LIMITE_ENVIO_MS);
}

function elemento(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function urlTocavel(url) {
  return url && /^https?:\/\//.test(url) ? url : "";
}

function valorDaGeracao(g) {
  if (g.status === "completed") return dinheiro(g.custo_usd);
  if (EM_ANDAMENTO.has(g.status) || g.status === "sem_resposta") return "≈ " + dinheiro(g.estimativa_usd);
  return dinheiro(0);
}

// O Higgsfield não informa o saldo pela API: a pessoa digita o valor do site e a CENA desconta o que gerar depois.
async function atualizarSaldo(atual) {
  const sugestao = atual === null || atual === undefined ? "" : Number(atual).toFixed(2).replace(".", ",");
  const texto = prompt("Quanto está o saldo no site do Higgsfield agora? (por exemplo, 15,91)", sugestao);
  if (texto === null || !texto.trim()) return false;
  try {
    await api("/api/saldo", { usd: texto });
    return true;
  } catch (erro) {
    alert(erro.message);
    return false;
  }
}
