// Regras do editor de luta. Execute com node --test cena/tests/test_anime.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const Direcao = require("../static/anime/direcao.js");
const Imagens = require("../static/anime/imagens.js");
const Referencias = require("../static/anime/referencias.js");
const Quadros = require("../static/anime/quadros.js");

const texto = "Fox gira sobre o pé de apoio.\nO homem sinaliza. O Stand protege os dois.";

test("a cópia para o site enumera quatro páginas sem alterar o roteiro da CENA", () => {
  const local = Direcao.montar({ texto, ajustes: Direcao.cinema });
  const copia = Referencias.roteiroSite(local, 4);
  assert.deepEqual(copia.match(/@Imagem\d+/g), ["@Imagem1", "@Imagem2", "@Imagem3", "@Imagem4"]);
  assert.ok(copia.endsWith(local));
  assert.equal(Direcao.montar({ texto, ajustes: Direcao.cinema }), local);
  assert.doesNotMatch(local, /@Imagem/);
});

test("a cópia do site só usa de uma a seis referências selecionadas", () => {
  for (const n of [0, -1, 7, 3.5, undefined]) assert.equal(Referencias.roteiroSite(texto, n), "");
  for (let n = 1; n <= 6; n++) {
    const copia = Referencias.roteiroSite("", n);
    assert.equal(copia.match(/@Imagem/g).length, n);
    assert.match(copia, /tela cheia/);
  }
});

test("modo manual envia o roteiro do usuário sem acrescentar direção ou exemplos", () => {
  assert.equal(Direcao.montar({ texto: " " + texto + " ", semSangue: true }), texto);
  assert.equal(Direcao.montar({ texto, ajustes: {} }), texto);
  assert.equal(Direcao.montar({ texto: "" }), "");
});

test("luta de cinema combina os seis controles e mantém o texto original", () => {
  const prompt = Direcao.montar({ texto, ajustes: Direcao.cinema });
  assert.ok(prompt.startsWith(texto + "\n"));
  assert.deepEqual(Object.keys(Direcao.cinema), Object.keys(Direcao.opcoes));
  for (const [campo, escolha] of Object.entries(Direcao.cinema)) {
    const frase = Direcao.opcoes[campo][escolha][1];
    assert.equal(prompt.split(frase).length, 2);
  }
  for (const termo of ["2D", "3D", "flutua", "chute ascendente", "crateras", "horizonte"]) {
    assert.ok(prompt.includes(termo));
  }
  assert.doesNotMatch(prompt, /sem sangue|Encarada/i);
  assert.equal(Direcao.montar({ texto: prompt }), prompt);
});

test("cada escolha pode entrar sozinha e a opção Sem sangue é independente", () => {
  for (const [campo, grupo] of Object.entries(Direcao.opcoes)) {
    for (const [valor, [nome, frase]] of Object.entries(grupo)) {
      const prompt = Direcao.montar({ texto, ajustes: { [campo]: valor } });
      assert.ok(prompt.includes(frase), nome);
      for (const [outro, opcoes] of Object.entries(Direcao.opcoes)) {
        if (outro !== campo) assert.ok(Object.values(opcoes).every(([, f]) => !prompt.includes(f)), nome);
      }
    }
  }
  assert.equal(Direcao.montar({ texto, ajustes: {}, semSangue: true }), texto + "\nLuta coreografada sem sangue.");
});

test("roteiro de 38 quadros chega ao último instante de uma única cena de 45 s", () => {
  const etapas = Quadros.sequencia(Array.from({ length: 38 }, (_, i) => ({
    nome: "Plano " + (i + 1), arte: "manga", peso: 1, acao: "Ação " + (i + 1) + ".",
  })), 45);
  const roteiro = Direcao.montar({ texto, etapas, ajustes: Direcao.cinema });
  assert.equal(roteiro.match(/ — Plano /g).length, 38);
  assert.match(roteiro, /–45 s — Plano 38\. Ação 38\.$/);
});

test("o início vertical e os formatos diferentes recebem avisos separados", () => {
  const vertical = { largura: 2160, altura: 3840 };
  const paisagem = { largura: 1920, altura: 1080 };
  assert.equal(Imagens.formato(vertical), "9:16");
  assert.equal(Imagens.formato(paisagem), "16:9");
  assert.match(Imagens.aviso(vertical, vertical), /vertical/);
  assert.match(Imagens.aviso(paisagem, vertical), /diferentes/);
  assert.match(Imagens.aviso(null, paisagem), /inicial/);
  assert.equal(Imagens.aviso(paisagem, { largura: 1280, altura: 720 }), "");
  assert.equal(Imagens.aviso(paisagem, null), "");
});

test("recortes 16:9 ficam dentro da imagem e usam apenas pixels da fonte", () => {
  for (const [largura, altura] of [[2160, 3840], [3840, 2160], [2048, 870], [501, 501]]) {
    for (const zoom of [1, 1.37, 2.51, 8]) {
      for (const centro of [-100, 0, 200, 9000]) {
        const { x, y, w, h } = Imagens.area(largura, altura, zoom, centro, centro);
        assert.equal(9 * w, 16 * h);
        assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0);
        assert.ok(x + w <= largura && y + h <= altura);
        assert.ok([x, y, w, h].every(Number.isInteger));
      }
    }
  }
  assert.throws(() => Imagens.area(10, 8, 1, 5, 4), /pequena/);
});

test("no modo de teste a tela de Anime avisa que o Kling não é chamado e mostra o caminho da CENA real", () => {
  const tela = readFileSync(path.join(__dirname, "../static/anime/index.html"), "utf8");
  const faixa = tela.match(/<p id="faixa-simulado"[^>]*\shidden>([\s\S]*?)<\/p>/)?.[1];
  assert.ok(faixa, "falta a faixa do modo de teste");
  assert.match(faixa, /barras coloridas/);
  assert.match(faixa, /href="http:\/\/localhost:8765\/anime"/);
});
