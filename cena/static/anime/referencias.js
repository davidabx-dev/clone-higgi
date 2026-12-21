"use strict";

// Estas páginas não fazem parte de editor.imagem nem de parametros().
// O texto para o site fica separado da revisão e da cotação da CENA.
const Referencias = (() => {
  const limiteSite = 6;

  function roteiroSite(roteiro, quantidade) {
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > limiteSite) return "";
    const mencoes = Array.from({ length: quantidade }, (_, i) => "@Imagem" + (i + 1));
    const ordem = quantidade === 1 ? mencoes[0] : mencoes.join(" → ");
    const instrucao = "Use as referências na ordem " + ordem +
      ". Leia os quadros de cada página da esquerda para a direita, de cima para baixo. " +
      "Anime os movimentos entre as poses em tela cheia. Mantenha os personagens e a sequência de ações. " +
      "Sem páginas estáticas, divisórias, letras ou balões.";
    return [instrucao, roteiro.trim()].filter(Boolean).join("\n\n");
  }

  function ligar() {
    const paginas = [];
    let atual = 0;
    let lendo = false;
    const painel = $("#referencias");
    const arquivos = $("#ref-arquivos");
    const adicionarBotao = $("#ref-adicionar");
    const miniaturas = $("#ref-miniaturas");
    const lista = $("#ref-lista");
    const folha = $("#ref-folha");
    const imagem = $("#ref-imagem");
    const zoom = $("#ref-zoom");
    const dialogo = $("#ampliado");
    const externo = $("#ref-externo");

    function selecionar(indice) {
      if (!paginas.length) return;
      atual = Math.max(0, Math.min(paginas.length - 1, indice));
      const pagina = paginas[atual];
      lista.selectedIndex = atual;
      lista.title = pagina.arquivo.name;
      imagem.alt = "Referência " + (atual + 1) + " de " + paginas.length;
      imagem.src = pagina.previa;
      folha.scrollTop = 0;
      $("#ref-anterior").disabled = $("#ref-esquerda").disabled = atual === 0;
      $("#ref-proxima").disabled = $("#ref-direita").disabled = atual === paginas.length - 1;
    }

    function prepararLeitor() {
      const vazio = paginas.length === 0;
      $("#ref-leitor").hidden = $("#ref-explicacao").hidden = vazio;
      dialogo.classList.toggle("com-paginas", !vazio);
      if (!vazio) selecionar(atual);
      else imagem.removeAttribute("src");
    }

    function abrir(indice) {
      atual = indice;
      $("#ampliar").click();
    }

    function render() {
      const n = paginas.length;
      miniaturas.replaceChildren();
      lista.replaceChildren();
      paginas.forEach((pagina, i) => {
        const nome = pagina.arquivo.name;
        const botao = elemento("button");
        botao.title = nome;
        botao.setAttribute("aria-label", "Consultar página " + (i + 1) + " · " + nome);
        const img = elemento("img");
        img.alt = "";
        img.loading = "lazy";
        img.src = pagina.previa;
        botao.append(img, elemento("span", "", String(i + 1)));
        botao.onclick = () => abrir(i);
        miniaturas.append(botao);
        lista.add(new Option((i + 1) + "/" + n + " · " + nome, String(i)));
      });
      $("#ref-acoes").hidden = miniaturas.hidden = !n;
      adicionarBotao.querySelector("span").textContent = n ? "Mais" : "Adicionar ou arrastar páginas";
      $("#ref-ver").textContent = n === 1 ? "Ver 1 página" : "Ver " + n + " páginas";
      $("#ref-status").textContent = n
        ? "As páginas ficam nesta aba, fora do envio. Recarregar limpa a lista."
        : "Consulte os desenhos enquanto escreve. Estas páginas ficam fora do envio da CENA.";
      if (dialogo.open) prepararLeitor();
    }

    async function adicionar(entrada) {
      const lote = Array.from(entrada);
      if (!lote.length || lendo) return;
      const inicio = paginas.length;
      const erros = [];
      lendo = adicionarBotao.disabled = true;
      mensagem("#ref-erro");
      try {
        // Decodifique uma página por vez, inclusive em lotes de imagens grandes.
        for (const [i, arquivo] of lote.entries()) {
          $("#ref-status").textContent = "Abrindo página " + (i + 1) + " de " + lote.length + "…";
          try {
            const pagina = await Imagens.ler(arquivo);
            paginas.push(pagina);
          } catch (erro) {
            erros.push(erro.message);
          }
        }
        if (paginas.length > inicio) atual = inicio;
        render();
        if (miniaturas.children[inicio]) miniaturas.scrollLeft = miniaturas.children[inicio].offsetLeft;
        if (erros.length) mensagem("#ref-erro", erros.join(" "));
      } finally {
        lendo = adicionarBotao.disabled = false;
      }
    }

    function mover(sentido) {
      const destino = atual + sentido;
      if (!paginas[destino]) return;
      [paginas[atual], paginas[destino]] = [paginas[destino], paginas[atual]];
      atual = destino;
      render();
    }
    $("#ref-esquerda").onclick = () => mover(-1);
    $("#ref-direita").onclick = () => mover(1);
    $("#ref-remover").onclick = () => {
      const [retirada] = paginas.splice(atual, 1);
      URL.revokeObjectURL(retirada.previa);
      atual = Math.max(0, Math.min(atual, paginas.length - 1));
      render();
    };
    $("#ref-anterior").onclick = () => selecionar(atual - 1);
    $("#ref-proxima").onclick = () => selecionar(atual + 1);
    lista.onchange = () => selecionar(lista.selectedIndex);
    folha.onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      selecionar(atual + (e.key === "ArrowLeft" ? -1 : 1));
    };
    zoom.onclick = () => {
      const grande = folha.classList.toggle("largura");
      zoom.textContent = grande ? "Ver inteira" : "Ver largura";
      zoom.setAttribute("aria-pressed", String(grande));
      folha.scrollTop = 0;
    };
    imagem.onclick = () => zoom.click();
    $("#ref-ver").onclick = () => abrir(atual);
    adicionarBotao.onclick = () => arquivos.click();
    arquivos.onchange = () => {
      adicionar(arquivos.files);
      arquivos.value = "";
    };
    painel.ondragover = (e) => {
      e.preventDefault();
      painel.classList.add("arrastando");
    };
    painel.ondragleave = (e) => {
      if (!painel.contains(e.relatedTarget)) painel.classList.remove("arrastando");
    };
    painel.ondrop = (e) => {
      e.preventDefault();
      painel.classList.remove("arrastando");
      adicionar(e.dataTransfer.files);
    };

    // A cópia com menções é feita apenas mediante clique. O site é aberto
    // em outra aba e o usuário escolhe os arquivos no próprio site.
    const selecao = $("#ref-selecao");
    const copiar = $("#ref-copiar");
    function prepararSite() {
      const caixas = [...selecao.querySelectorAll("input")];
      const total = caixas.filter((c) => c.checked).length;
      let numero = 0;
      for (const caixa of caixas) {
        caixa.disabled = !caixa.checked && total >= limiteSite;
        caixa.parentElement.querySelector("strong").textContent = caixa.checked ? "@Imagem" + (++numero) : "";
      }
      $("#ref-total").textContent = total + " de " + limiteSite + " selecionadas. Substitua @Imagem1 e as demais menções pelas sugestões do site.";
      $("#ref-roteiro").value = roteiroSite(montarRoteiro(), total);
      copiar.disabled = !total;
      copiar.textContent = "Copiar roteiro";
    }
    $("#ref-site").onclick = () => {
      selecao.replaceChildren();
      paginas.forEach((pagina, i) => {
        const linha = elemento("label");
        const caixa = elemento("input");
        caixa.type = "checkbox";
        caixa.checked = i < limiteSite;
        const img = elemento("img");
        img.src = pagina.previa;
        img.alt = "";
        const nome = elemento("span", "", pagina.arquivo.name);
        nome.title = pagina.arquivo.name;
        linha.append(caixa, img, nome, elemento("strong"));
        selecao.append(linha);
      });
      prepararSite();
      externo.showModal();
    };
    externo.onclose = () => selecao.replaceChildren();
    selecao.onchange = prepararSite;
    copiar.onclick = async () => {
      try {
        await navigator.clipboard.writeText($("#ref-roteiro").value);
        copiar.textContent = "Copiado";
      } catch {
        $("#ref-roteiro").select();
        copiar.textContent = "Use Ctrl+C";
      }
    };
    function revisar() {
      const n = paginas.length;
      mensagem("#ref-revisao", n ? (n === 1 ? "1 página de consulta fica" : n + " páginas de consulta ficam") +
        " fora do envio." : "");
    }
    return { adicionar, prepararLeitor, revisar };
  }
  return { ligar, roteiroSite };
})();

if (typeof module !== "undefined") module.exports = Referencias;
