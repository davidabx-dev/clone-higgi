// O saldo vem do que a pessoa digita (a API do Higgsfield não informa o saldo da conta).
// Execute com node --test cena/tests/test_gasto.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const ler = (arquivo) => readFileSync(path.join(__dirname, "../static", arquivo), "utf8");

test("as duas telas mostram o saldo informado e deixam atualizar com um clique", () => {
  const anime = ler("anime/index.html").match(/<header class="topo">([\s\S]*?)<\/header>/)[1];
  assert.match(anime, /<button id="saldo"[^>]*>[\s\S]*?<span>Saldo<\/span><strong id="saldo-valor">/);
  const estudio = ler("index.html").match(/<div class="topo-dir">([\s\S]*?)<\/header>/)[1];
  assert.match(estudio, /<button [^>]*id="topo-saldo-botao"[^>]*>Saldo <strong class="mono" id="topo-saldo">/);
  assert.match(estudio, /Gasto hoje <strong class="mono" id="topo-gasto">/);
  assert.match(ler("comum.js"), /api\("\/api\/saldo"/);
  for (const arquivo of ["app.js", "anime/anime.js"]) assert.match(ler(arquivo), /atualizarSaldo\(/, arquivo);
});

test("nenhuma tela usa o saldo antigo, calculado a partir de um valor fixo", () => {
  for (const arquivo of ["app.js", "anime/anime.js"]) {
    assert.doesNotMatch(ler(arquivo), /saldo_estimado|saldo_depois|ultimoSaldo/, arquivo);
  }
  assert.doesNotMatch(ler("anime/index.html"), /Saldo estimado/);
  assert.doesNotMatch(ler("index.html"), /Saldo atual/);
});
