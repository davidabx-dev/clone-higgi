// Execute com node --test cena/tests/test_quadros.js. Não usa navegador nem rede.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Quadros = require("../static/anime/quadros.js");

// Simula os pixels de uma página de dois ou três quadros com margens brancas.
function pagina(duploNoTopo) {
  const width = 300, height = 480;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 10; y < 470; y++) {
    for (let x = 10; x < 290; x++) {
      if (y >= 235 && y < 245) continue;
      if (duploNoTopo && y < 235 && x >= 145 && x < 155) continue;
      const indice = (y * width + x) * 4;
      data.fill(35, indice, indice + 3);
    }
  }
  return { width, height, getContext: () => ({ getImageData: () => ({ data }) }) };
}

test("lê a linha de cima da direita para a esquerda e preserva o quadro panorâmico", () => {
  const tela = pagina(true);
  const direita = Quadros.detectar(tela, true);
  assert.deepEqual(direita, [
    { x: 155, y: 10, w: 135, h: 225 },
    { x: 10, y: 10, w: 135, h: 225 },
    { x: 10, y: 245, w: 280, h: 225 },
  ]);
  assert.deepEqual(Quadros.detectar(tela, false), [direita[1], direita[0], direita[2]]);
});

for (const paginas of [[true, true, true], [false, true, false]]) {
  const quantidade = paginas.every(Boolean) ? 9 : 7;
  test("três páginas com " + quantidade + " quadros fecham em 45 segundos", () => {
    const recortes = paginas.flatMap((duplo) => Quadros.detectar(pagina(duplo), true));
    const etapas = recortes.map((q) => ({ ...q, peso: 2 }));
    const seq = Quadros.sequencia(etapas, 45);
    assert.equal(seq.length, quantidade);
    assert.equal(seq[0].inicio, 0);
    assert.equal(seq.at(-1).fim, 45);
    assert.equal(seq.at(-1).inicio, quantidade === 9 ? 40 : 38.57);
    for (let i = 1; i < quantidade; i++) assert.equal(seq[i].inicio, seq[i - 1].fim);
    assert.ok(etapas.every((etapa) => !("inicio" in etapa)));
  });
}

test("ajustar o peso de um golpe conserva a duração total", () => {
  const seq = Quadros.sequencia([{ peso: 1 }, { peso: 3 }, { peso: 2 }], 45);
  assert.deepEqual(seq.map((etapa) => etapa.fim), [7.5, 30, 45]);
});
