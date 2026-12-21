"""Regras da CENA: modos, montagem do prompt, preços e tetos de gasto.

Tudo aqui é função pura (sem internet), então dá para testar sem gastar nada.
Fontes dos preços (29/10/2026): documentação do console colada em prompts-imagem/resultado/txt.txt e
dash.higgsfield.ai/models/higgsfield/genjutsu-light/motion-transfer/v1.0/llms.txt. São preços de tabela:
o desconto da conta entra pelos DESCONTO_* do .env.local, e o valor exato vem do /estimate.
"""
from __future__ import annotations

import math
import re
from urllib.parse import urlsplit

RESOLUCOES = ("480p", "720p", "1080p")
PROPORCOES = ("16:9", "9:16", "1:1", "4:3", "3:4", "21:9")
DURACAO_MIN, DURACAO_MAX = 4, 30
DURACOES_TABELA = (5, 10, 15, 30)

MODOS = {
    "imagem": {"nome": "Animar imagem", "familia": "seedance", "path": "bytedance/seedance-2.5/image-to-video"},
    "referencias": {"nome": "Referências", "familia": "seedance", "path": "bytedance/seedance-2.5/reference-to-video"},
    "continuar": {"nome": "Continuar vídeo", "familia": "seedance", "path": "bytedance/seedance-2.5/video-extend"},
    "texto": {"nome": "Só texto", "familia": "seedance", "path": "bytedance/seedance-2.5/text-to-video"},
    "genjutsu_light": {"nome": "Copiar movimento", "familia": "genjutsu_light",
                       "path": "higgsfield/genjutsu-light/motion-transfer/v1.0"},
    "genjutsu": {"nome": "Copiar movimento", "familia": "genjutsu", "path": "higgsfield/genjutsu/motion-transfer/v1.0"},
    "kling_texto": {"nome": "Anime por texto", "familia": "kling", "path": "kling-video/v4.5-preview/text-to-video"},
    "kling_imagem": {"nome": "Anime por imagem", "familia": "kling", "path": "kling-video/v4.5-preview/image-to-video"},
}
MODELO_DA_FAMILIA = {"seedance": "Seedance 2.5", "genjutsu": "Genjutsu",
                     "genjutsu_light": "Genjutsu Light", "kling": "Kling 4.5 Preview"}

# Tabela do Kling 4.5 Preview em open.higgsfield.ai (16/12/2026), comum a texto e imagem.
KLING_USD_POR_SEGUNDO = {"480p": 0.049, "1080p": 0.197}
KLING_DURACAO_MIN, KLING_DURACAO_MAX = 3, 45

# Seedance 2.5: tokens = ceil(altura × largura × (segundos de vídeo de entrada + gerados) × 24 / 1024).
# A área usada é a de 16:9; outras proporções mudam um pouco o preço, por isso o valor exato vem do /estimate.
AREA_16_9 = {"480p": 854 * 480, "720p": 1280 * 720, "1080p": 1920 * 1080}
USD_POR_1000_TOKENS = {"480p": 0.0214, "720p": 0.0214, "1080p": 0.0234}
FATOR_COM_VIDEO_DE_ENTRADA = 0.6
# Genjutsu: por segundo do vídeo de movimento (no mínimo 4 s, cortado em 30 s).
GENJUTSU_USD_POR_SEGUNDO = {"480p": 0.318, "720p": 0.681, "1080p": 1.632}
# Genjutsu Light: por segundo, contando o vídeo gerado + o vídeo de entrada ("Billable seconds = output duration +
# the sum of input reference video durations"), e só usa os primeiros 15 s do vídeo de movimento.
GENJUTSU_LIGHT_USD_POR_SEGUNDO = {"480p": 0.05, "720p": 0.10, "1080p": 0.20}
GENJUTSU_LIGHT_MAX_SEGUNDOS = 15
# Trecho do vídeo de entrada: até 15 s (o Light só usa 15 s e cada segundo de entrada é cobrado).
# No Genjutsu Normal vai até 30 s, que é o máximo dele.
TRECHO_MAX_SEGUNDOS = 15
# Quando /estimate traz só uma regra de cobrança, é preciso conferir a tarifa sem desconto.
FAMILIAS_PELA_REGRA = {"genjutsu", "genjutsu_light", "kling"}

LIMITES_MIDIA = {"imagens": 30, "videos": 10, "audios": 10}
GENJUTSU_MAX_IMAGENS = 8

ESTILOS = {
    "nenhum": "",
    "hollywood": "Cinematic Hollywood action film, realistic stunt choreography, dramatic lighting, 35mm film grain, shallow depth of field.",
    "wuxia": "Chinese wuxia martial-arts film, elegant fluid choreography, flowing fabric, atmospheric lighting.",
    "japones": "Japanese action cinema, precise fast strikes, moody contrast lighting, cinematic framing.",
    "anime": "Japanese anime style, dynamic action animation, speed lines, dramatic camera angles.",
}


class ErroEntrada(ValueError):
    """Algo que a pessoa precisa corrigir na tela antes de gerar."""


def usd(valor: float, casas: int = 2) -> str:
    return f"US$ {valor:.{casas}f}".replace(".", ",")


def _segundos_texto(segundos: float) -> str:
    return f"{segundos:.1f}".rstrip("0").rstrip(".").replace(".", ",")


def familia(modo: str) -> str:
    return MODOS[modo]["familia"]


def resolucoes(modo: str) -> tuple[str, ...]:
    return tuple(KLING_USD_POR_SEGUNDO) if familia(modo) == "kling" else RESOLUCOES


def trecho_max(modo: str | None) -> int:
    """Quantos segundos o trecho do vídeo de entrada pode ter neste modo."""
    return DURACAO_MAX if modo == "genjutsu" else TRECHO_MAX_SEGUNDOS


def montar_prompt(roteiro: str, estilo: str = "nenhum", sem_sangue: bool = True) -> str:
    """Junta o roteiro com o estilo escolhido. Sem roteiro, não inventa prompt nenhum."""
    texto = (roteiro or "").strip()
    if not texto:
        return ""
    partes = [texto]
    if ESTILOS.get(estilo):
        partes.append(ESTILOS[estilo])
    if sem_sangue:
        partes.append("No blood, no gore.")
    return "\n".join(partes)


def prompt_da_entrada(e: dict) -> str:
    roteiro = e.get("roteiro", "")
    if not isinstance(roteiro, str):
        raise ErroEntrada("Roteiro inválido.")
    if familia(e["modo"]) == "kling":
        # A direção de anime já foi incorporada ao texto mostrado na prévia.
        return roteiro.strip()
    return montar_prompt(roteiro, e.get("estilo", "nenhum"), e.get("sem_sangue", True))


def _url(item: dict | None) -> str | None:
    return item.get("url") if item else None


def _urls(itens: list[dict] | None) -> list[str]:
    return [i["url"] for i in itens or [] if i.get("url")]


def _segundos(itens: list[dict] | None) -> float:
    return sum(float(i.get("duracao") or 0) for i in itens or [])


def _resolucao_e_duracao(e: dict) -> tuple[str, int]:
    if familia(e["modo"]) == "kling":
        duracao = e.get("duracao", 10)
        if type(duracao) is not int or not KLING_DURACAO_MIN <= duracao <= KLING_DURACAO_MAX:
            raise ErroEntrada("Escolha uma duração inteira de 3 a 45 segundos para o Kling.")
        rascunho = e.get("rascunho", False)
        if not isinstance(rascunho, bool):
            raise ErroEntrada("Opção de rascunho inválida.")
        resolucao = e.get("resolucao", "1080p")
        if resolucao not in resolucoes(e["modo"]):
            raise ErroEntrada("O Kling usa 480p para rascunho ou 1080p para o vídeo final.")
        return ("480p" if rascunho else resolucao), duracao
    if e.get("rascunho"):
        return "480p", 5
    resolucao = e.get("resolucao", "480p")
    if resolucao not in RESOLUCOES:
        raise ErroEntrada("Qualidade inválida. Use 480p, 720p ou 1080p.")
    try:
        duracao = int(e.get("duracao", 5))
    except (TypeError, ValueError):
        raise ErroEntrada("Duração inválida.") from None
    if not DURACAO_MIN <= duracao <= DURACAO_MAX:
        raise ErroEntrada(f"A duração precisa ficar entre {DURACAO_MIN} e {DURACAO_MAX} segundos.")
    return resolucao, duracao


def parametros_preco(e: dict) -> dict:
    """O mínimo para calcular preço, mesmo com a tela ainda incompleta (sem validar as mídias)."""
    modo = e.get("modo")
    if modo not in MODOS:
        raise ErroEntrada("Modo desconhecido.")
    resolucao, duracao = _resolucao_e_duracao(e)
    if familia(modo) in ("genjutsu", "genjutsu_light"):
        base = e.get("video_base") or {}
        segundos = float(base.get("duracao") or 0)
        maximo = GENJUTSU_LIGHT_MAX_SEGUNDOS if modo == "genjutsu_light" else DURACAO_MAX
        duracao = min(math.ceil(segundos), maximo) if segundos else None
        return {"modo": modo, "resolucao": resolucao, "duracao": duracao,
                "video_entrada_seg": segundos, "tem_video_entrada": bool(base)}
    entrada = 0.0
    if modo == "referencias":
        entrada = _segundos(e.get("videos"))
    elif modo == "continuar":
        entrada = float((e.get("video_base") or {}).get("duracao") or 0) + _segundos(e.get("videos"))
    tem_video = modo == "continuar" or (modo == "referencias" and bool(e.get("videos")))
    return {"modo": modo, "resolucao": resolucao, "duracao": duracao,
            "video_entrada_seg": entrada, "tem_video_entrada": tem_video}


def segundos_cobrados(p: dict) -> float | None:
    """Quantos segundos entram na conta. None quando ainda falta o vídeo para saber."""
    if p["modo"] == "genjutsu_light":
        if not p["video_entrada_seg"]:
            return None
        entrada = min(p["video_entrada_seg"], GENJUTSU_LIGHT_MAX_SEGUNDOS)
        return float(max(DURACAO_MIN, math.ceil(round(entrada, 2)))) + entrada  # o gerado arredonda para cima
    if p["modo"] == "genjutsu":
        return float(max(DURACAO_MIN, min(math.ceil(p["video_entrada_seg"]), DURACAO_MAX))) if p["video_entrada_seg"] else None
    return p["video_entrada_seg"] + p["duracao"]


def usd_por_segundo(modo: str, resolucao: str, tem_video_entrada: bool = False, desconto: float = 0.0) -> float:
    if familia(modo) == "kling":
        base = KLING_USD_POR_SEGUNDO[resolucao]
    elif familia(modo) == "genjutsu_light":
        base = GENJUTSU_LIGHT_USD_POR_SEGUNDO[resolucao]
    elif familia(modo) == "genjutsu":
        base = GENJUTSU_USD_POR_SEGUNDO[resolucao]
    else:
        fator = FATOR_COM_VIDEO_DE_ENTRADA if tem_video_entrada else 1
        base = AREA_16_9[resolucao] * 24 / 1024 * USD_POR_1000_TOKENS[resolucao] / 1000 * fator
    return base * (1 - desconto)


def taxa_na_regra(texto: str, resolucao: str) -> float | None:
    """A taxa por segundo da qualidade no texto da regra da API: "480p $0.05" (Light) ou "$0.318 at 480p" (normal)."""
    numero = r"\$\s*(\d+(?:\.\d+)?)"
    for padrao in (rf"\b{resolucao}\b(?:\s+draft)?\s*:?\s*{numero}", rf"{numero}\s*at\s*{resolucao}\b"):
        achado = re.search(padrao, texto or "", re.IGNORECASE)
        if achado:
            return float(achado.group(1))
    return None


def preco_aproximado(modo: str, resolucao: str, duracao: int | None, video_entrada_seg: float = 0.0,
                     tem_video_entrada: bool = False, desconto: float = 0.0) -> float | None:
    """Preço pela fórmula da documentação, já com o desconto da conta (fração: 0,3 = 30%)."""
    p = {"modo": modo, "resolucao": resolucao, "duracao": duracao,
         "video_entrada_seg": video_entrada_seg, "tem_video_entrada": tem_video_entrada}
    segundos = segundos_cobrados(p)
    if segundos is None:
        return None
    if familia(modo) == "seedance":
        tokens = math.ceil(AREA_16_9[resolucao] * segundos * 24 / 1024)
        taxa = USD_POR_1000_TOKENS[resolucao] * (FATOR_COM_VIDEO_DE_ENTRADA if tem_video_entrada else 1)
        return round(tokens / 1000 * taxa * (1 - desconto), 4)
    return round(segundos * usd_por_segundo(modo, resolucao, desconto=desconto), 4)


def explicar_cobranca(p: dict, desconto: float = 0.0) -> str | None:
    """Explica a conta em uma linha: segundos cobrados × preço por segundo."""
    segundos = segundos_cobrados(p)
    if segundos is None:
        return None
    taxa = usd_por_segundo(p["modo"], p["resolucao"], p["tem_video_entrada"], desconto)
    if familia(p["modo"]) in ("seedance", "kling"):
        detalhe = f"{p['duracao']} s gerados"
        if p["video_entrada_seg"]:
            detalhe = f"{_segundos_texto(p['video_entrada_seg'])} s de vídeo de entrada + {detalhe}"
    elif p["modo"] == "genjutsu_light":
        entrada = min(p["video_entrada_seg"], GENJUTSU_LIGHT_MAX_SEGUNDOS)
        detalhe = f"{_segundos_texto(segundos - entrada)} s gerados + {_segundos_texto(entrada)} s do vídeo de movimento"
    else:
        detalhe = "segundos do vídeo de movimento, mínimo 4"
    texto = f"{_segundos_texto(segundos)} s × {usd(taxa, 3)}/s em {p['resolucao']} ({detalhe}"
    return texto + (f"; {round(desconto * 100)}% de desconto)" if desconto else ")")


def tabela_precos(p: dict, desconto: float = 0.0) -> dict:
    """Quanto a mesma cena custaria em cada qualidade (e em cada duração, quando a duração é escolhível)."""
    duracoes = list(DURACOES_TABELA) if familia(p["modo"]) == "seedance" else [p["duracao"]]
    linhas = []
    for resolucao in resolucoes(p["modo"]):
        valores = [{"duracao": d, "usd": preco_aproximado(p["modo"], resolucao, d, p["video_entrada_seg"],
                                                          p["tem_video_entrada"], desconto)} for d in duracoes]
        linhas.append({"resolucao": resolucao, "valores": valores})
    return {"duracoes": duracoes, "linhas": linhas,
            "selecionado": {"resolucao": p["resolucao"], "duracao": p["duracao"]}}


# Quais segundos entram na conta em cada modo (aparece embaixo da tabelinha de preços da tela).
O_QUE_CONTA = {
    "imagem": "Conta só os segundos gerados.",
    "texto": "Conta só os segundos gerados.",
    "referencias": "Conta os segundos gerados + os dos vídeos de referência, se tiver.",
    "continuar": "Conta os segundos gerados + os do vídeo que vai continuar.",
    "genjutsu_light": "Conta o vídeo gerado + o vídeo de movimento: cada segundo do trecho conta 2 vezes.",
    "genjutsu": "Conta os segundos do vídeo de movimento (mínimo 4 s).",
    "kling_texto": "Conta os segundos gerados na qualidade escolhida.",
    "kling_imagem": "Conta os segundos gerados na qualidade escolhida.",
}


def precos_por_qualidade(p: dict, desconto: float = 0.0) -> dict:
    """Quanto cobra cada segundo em cada qualidade e quanto sairia esta cena (com e sem o desconto da conta)."""
    linhas = []
    for resolucao in resolucoes(p["modo"]):
        q = {**p, "resolucao": resolucao}
        linhas.append({"resolucao": resolucao,
                       "por_segundo": round(usd_por_segundo(p["modo"], resolucao, p["tem_video_entrada"], desconto), 4),
                       "cena": preco_aproximado(**q, desconto=desconto),
                       "sem_desconto": preco_aproximado(**q)})
    return {"segundos": segundos_cobrados(p), "o_que_conta": O_QUE_CONTA[p["modo"]], "linhas": linhas}


def _url_quadro_kling(item: dict | None, posicao: str) -> str:
    valor = item.get("url") if isinstance(item, dict) else None
    if not isinstance(valor, str) or not valor.strip():
        raise ErroEntrada(f"Envie a imagem {posicao} para animar.")
    url = valor.strip()
    try:
        partes = urlsplit(url)
        if partes.scheme not in ("http", "https") or not partes.hostname or re.search(r"\s", url):
            raise ValueError
    except ValueError:
        raise ErroEntrada(f"Link da imagem {posicao} inválido. Envie a imagem novamente.") from None
    return url


def montar_pedido(e: dict) -> dict:
    """Valida a tela e monta exatamente o corpo que a API aceita para o modo escolhido."""
    p = parametros_preco(e)
    modo, resolucao, duracao = p["modo"], p["resolucao"], p["duracao"]
    prompt = prompt_da_entrada(e)
    audio = bool(e.get("audio", True))
    proporcao = e.get("proporcao", "16:9")
    kling = familia(modo) == "kling"
    if modo != "kling_imagem" and proporcao not in PROPORCOES:
        raise ErroEntrada("Proporção inválida.")
    if not kling:
        imagens, videos, audios = _urls(e.get("imagens")), _urls(e.get("videos")), _urls(e.get("audios"))
        for nome, lista in (("imagens", imagens), ("videos", videos), ("audios", audios)):
            if len(lista) > LIMITES_MIDIA[nome]:
                raise ErroEntrada(f"No máximo {LIMITES_MIDIA[nome]} {nome} por geração.")
        base = e.get("video_base")

    if kling:
        if e.get("imagens") or e.get("image_urls"):
            raise ErroEntrada("Na aba Anime da CENA, use uma imagem inicial e uma final opcional. Descreva os demais quadros no roteiro.")
        if len(prompt) > 52_000:
            raise ErroEntrada("O roteiro do Kling pode ter até 52.000 caracteres.")
        rascunho = resolucao == "480p"
        body = {"draft": rascunho, "duration": duracao}
        # O seletor draft pede a prévia 480p. A resolução de entrega direta é 1080p.
        if not rascunho:
            body["resolution"] = resolucao
        if modo == "kling_texto":
            if not prompt:
                raise ErroEntrada("Descreva a cena de anime.")
            if e.get("imagem_inicial") or e.get("imagem_final"):
                raise ErroEntrada("Escolha Imagem para vídeo para usar quadros do mangá.")
            body["aspect_ratio"] = proporcao
        else:
            body["image_url"] = _url_quadro_kling(e.get("imagem_inicial"), "inicial")
            if e.get("imagem_final") is not None:
                body["end_image_url"] = _url_quadro_kling(e["imagem_final"], "final")
        if prompt:
            body["prompt"] = prompt
    elif modo == "texto":
        if not prompt:
            raise ErroEntrada("Escreva o roteiro da cena.")
        body = {"prompt": prompt, "duration": duracao, "resolution": resolucao,
                "aspect_ratio": proporcao, "generate_audio": audio}
    elif modo == "imagem":
        if not _url(e.get("imagem_inicial")):
            raise ErroEntrada("Envie a imagem inicial.")
        body = {"image_url": _url(e["imagem_inicial"]), "duration": duracao,
                "resolution": resolucao, "generate_audio": audio}
        if prompt:
            body["prompt"] = prompt
        if _url(e.get("imagem_final")):
            body["end_image_url"] = _url(e["imagem_final"])
    elif modo == "referencias":
        if not (imagens or videos or audios):
            raise ErroEntrada("Envie pelo menos uma referência (imagem, vídeo ou áudio).")
        if audios and not (imagens or videos):
            raise ErroEntrada("Áudio de referência precisa de pelo menos uma imagem ou um vídeo junto.")
        body = {"duration": duracao, "resolution": resolucao, "aspect_ratio": proporcao, "generate_audio": audio}
        if prompt:
            body["prompt"] = prompt
        if imagens:
            body["image_urls"] = imagens
        if videos:
            body["video_urls"] = videos
        if audios:
            body["audio_urls"] = audios
    elif modo == "continuar":
        if not _url(base):
            raise ErroEntrada("Escolha o vídeo que vai ser continuado.")
        if not prompt:
            raise ErroEntrada("Escreva o que acontece na continuação.")
        body = {"prompt": prompt, "video_url": _url(base), "duration": duracao,
                "resolution": resolucao, "generate_audio": audio}
        if imagens:
            body["image_urls"] = imagens
    else:  # genjutsu e genjutsu_light
        if not _url(base):
            raise ErroEntrada("Envie o vídeo com o movimento.")
        if p["video_entrada_seg"] and p["video_entrada_seg"] < DURACAO_MIN:
            raise ErroEntrada("O vídeo de movimento precisa ter pelo menos 4 segundos.")
        if modo == "genjutsu_light" and p["video_entrada_seg"] > GENJUTSU_LIGHT_MAX_SEGUNDOS + 0.05:
            raise ErroEntrada("O Light usa só até 15 s do vídeo. Escolha um trecho de até 15 s ou use a versão Normal.")
        if not 1 <= len(imagens) <= GENJUTSU_MAX_IMAGENS:
            raise ErroEntrada("Envie de 1 a 8 imagens do personagem.")
        body = {"video_url": _url(base), "image_urls": imagens, "resolution": resolucao}
        if prompt:
            body["prompt"] = prompt

    resumo = [("Modelo", MODELO_DA_FAMILIA[familia(modo)]),
              ("Modo", MODOS[modo]["nome"]),
              ("Duração", f"{duracao} s" if duracao else "segue o vídeo"),
              ("Qualidade", resolucao)]
    if familia(modo) == "seedance":
        resumo.append(("Áudio", "ligado" if audio else "desligado"))
    if kling:
        resumo.append(("Proporção", proporcao if modo == "kling_texto" else "Da imagem inicial"))
        if "image_url" in body:
            resumo.append(("Arquivos", "2 imagens · inicial e final" if "end_image_url" in body else "1 imagem"))
    else:
        contagem = ((len(imagens) + bool(_url(e.get("imagem_inicial"))) + bool(_url(e.get("imagem_final"))), "imagem(ns)"),
                    (len(videos) + bool(_url(base)), "vídeo(s)"), (len(audios), "áudio(s)"))
        arquivos = [f"{quantos} {nome}" for quantos, nome in contagem if quantos]
        if arquivos:
            resumo.append(("Arquivos", " · ".join(arquivos)))
    if body.get("draft"):
        resumo.append(("Rascunho", f"sim (480p · {duracao} s)"))
    elif e.get("rascunho"):
        resumo.append(("Rascunho", "sim (480p · 5 s)"))

    return {"modo": modo, "path": MODOS[modo]["path"], "body": body, "prompt": prompt,
            "resolucao": resolucao, "duracao": duracao, "preco": p, "resumo": resumo}


def avaliar_gasto(valor: float, gasto_hoje: float, teto_video: float, teto_dia: float) -> dict:
    """Bloqueia, sem exceção, o que passa do teto por vídeo ou do teto do dia.

    O saldo não entra: a API do Higgsfield não informa o saldo da conta, e um saldo calculado pela CENA
    ficava errado a cada recarga. Se faltar dinheiro, o próprio Higgsfield recusa (403) sem cobrar."""
    motivos = []
    if valor > teto_video + 1e-9:
        motivos.append(f"Passa do seu teto por vídeo ({usd(teto_video)}).")
    if gasto_hoje + valor > teto_dia + 1e-9:
        motivos.append(f"O gasto de hoje iria para {usd(gasto_hoje + valor)}, acima do seu teto por dia ({usd(teto_dia)}).")
    return {"bloqueado": bool(motivos), "motivos": motivos}


def ler_dolares(valor) -> float:
    """Lê o saldo que a pessoa digitou: 15,91 · 15.91 · US$ 15,91."""
    erro = ErroEntrada("Digite o saldo em dólares, por exemplo 15,91.")
    if isinstance(valor, bool):
        raise erro
    if isinstance(valor, (int, float)):
        numero = float(valor)
    else:
        texto = str(valor or "").replace("US$", "").replace("$", "").strip()
        if "," in texto:
            texto = texto.replace(".", "").replace(",", ".")
        try:
            numero = float(texto)
        except ValueError:
            raise erro from None
    if not math.isfinite(numero) or not 0 <= numero <= 100_000:
        raise erro
    return round(numero, 2)
