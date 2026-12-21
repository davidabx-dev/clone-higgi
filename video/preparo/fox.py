"""Um pedido do Fox. Depois do primeiro envio, só permite consultar e baixar."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlsplit

PASTA = Path(__file__).resolve().parent
SAIDA = PASTA.parent / "Fox.mp4"
MARCA = PASTA / "envio-unico.json"
PEDIDO = PASTA / "pedido.json"
ESTADO = PASTA / "andamento.json"
sys.path.insert(0, str(PASTA.parent.parent / "cena"))
import app
import logica
from banco import Banco

BASE = "https://api.higgsfield.ai"
MODELO = "kling-video/v4.5-preview/image-to-video"
IDEMPOTENCIA = "8fcc517a-25d0-49d3-98ab-4ef2e0abf5a0"
TETO = Decimal("8.87")
IMAGENS = {
    "inicio-16x9.png": "cfff28be64c88c0fa80fc49c2df658d2feb48a0c239d4fe87ed6160e838f0075",
    "fim-16x9.png": "3803092704986f39a679cca1d6ab5b3d33cde6b322ebc99ca1a9a946c8444409",
}
TEXTO = "458fc6e6126c363e8a2893bea78a1412fbef2e1e0f4fb67bbb13dc518f19df31"


class Parar(Exception):
    pass


class SemRedirecionar(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def salvar(arquivo, dados, exclusivo=False):
    destino = arquivo if exclusivo else arquivo.with_suffix(".tmp")
    with destino.open("x" if exclusivo else "w", encoding="utf-8") as f:
        json.dump(dados, f, indent=2, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    if not exclusivo:
        destino.replace(arquivo)


def avisar(fase, texto, **detalhes):
    print(texto, flush=True)
    salvar(ESTADO, {"hora": datetime.now().isoformat(timespec="seconds"),
                    "fase": fase, "mensagem": texto, **detalhes})


def https(url):
    if not isinstance(url, str) or urlsplit(url).scheme != "https" or not urlsplit(url).hostname:
        raise Parar("A API devolveu um endereço de mídia inválido.")
    return url


class Higgsfield:
    def __init__(self, config):
        if config.base_url.rstrip("/") != BASE or not config.chave or ":" not in config.chave:
            raise Parar("Confira a configuração da API em cena/.env.local. Não compartilhe a chave.")
        self.chave = config.chave
        self.http = urllib.request.build_opener(SemRedirecionar())

    def api(self, caminho, dados=None, chave=None):
        # Cada chamada usa uma única requisição. Somente o POST pago recebe Idempotency-Key.
        cab = {"Accept": "application/json", "User-Agent": "cena/fox",
               "Authorization": "Key " + self.chave}
        if dados is not None:
            cab["Content-Type"] = "application/json"
        if chave is not None:
            cab["Idempotency-Key"] = chave
        req = urllib.request.Request(BASE + "/" + caminho, data=dados, headers=cab)
        with self.http.open(req, timeout=120) as r:
            return json.load(r, parse_float=Decimal)

    def subir(self, conteudo):
        info = self.api("files/generate-upload-url", b'{"content_type":"image/png"}')
        cab = info.get("upload_headers") or {"Content-Type": "image/png"}
        req = urllib.request.Request(https(info["upload_url"]), data=conteudo, headers=cab, method="PUT")
        with self.http.open(req, timeout=240):
            pass
        return https(info["public_url"])

    def baixar(self, url, parcial):
        # Sem cabeçalho de autorização no CDN. A mídia é preservada sem recodificação.
        with urllib.request.urlopen(https(url), timeout=600) as r, parcial.open("wb") as f:
            shutil.copyfileobj(r, f, length=1024 * 1024)
            if r.headers.get("Content-Length") and int(r.headers["Content-Length"]) != f.tell():
                raise Parar("Download incompleto. Reabra o atalho para baixar o mesmo pedido.")


def materiais():
    roteiro = (PASTA / "prompt-kling.txt").read_text(encoding="utf-8").strip()
    if hashlib.sha256(roteiro.encode()).hexdigest() != TEXTO:
        raise Parar("O roteiro mudou. Envio bloqueado.")
    imagens = []
    for nome, esperado in IMAGENS.items():
        conteudo = (PASTA / nome).read_bytes()
        if hashlib.sha256(conteudo).hexdigest() != esperado:
            raise Parar(f"Arquivo divergente em {nome}. Envio bloqueado.")
        imagens.append(conteudo)
    return roteiro, imagens


def corpo(roteiro, inicio, fim):
    if inicio == fim:
        raise Parar("A abertura e o encerramento receberam o mesmo endereço.")
    pedido = logica.montar_pedido({
        "modo": "kling_imagem", "roteiro": roteiro, "resolucao": "1080p",
        "duracao": 45, "rascunho": False, "imagem_inicial": {"url": https(inicio)},
        "imagem_final": {"url": https(fim)},
    })
    esperado = {"draft": False, "duration": 45, "resolution": "1080p", "prompt": roteiro,
                "image_url": inicio, "end_image_url": fim}
    if pedido["path"] != MODELO or pedido["body"] != esperado:
        raise Parar("Configuração divergente. Envio bloqueado.")
    return json.dumps(esperado, separators=(",", ":")).encode()


def preco(dados):
    if "usd" in dados:
        valor = Decimal(str(dados["usd"]))
        origem = "Cotação da API"
    elif dados.get("type") == "description":
        regra = dados.get("pricing_description", "")
        tarifa = logica.taxa_na_regra(regra, "1080p")
        if tarifa != 0.197 or not re.search(r"per (?:video |output )?second|/s\b", regra, re.I):
            raise Parar("Não foi possível confirmar a tarifa do Kling. Envio bloqueado.")
        valor = Decimal("0.197") * 45
        origem = "Estimativa pela tarifa de 1080p confirmada pela API"
    else:
        raise Parar("A resposta veio sem preço verificável. Envio bloqueado.")
    if not valor.is_finite() or valor < 0 or valor > TETO:
        raise Parar("Cotação inválida ou superior a US$ 8,87. Envio bloqueado.")
    return valor, origem


def limites(config, valor):
    dados = Banco(app.PASTA_DADOS / "geracoes.json")
    gastos = dados.gasto_por_dia()
    hoje = Decimal(str(gastos.get(date.today().isoformat(), 0)))
    if (valor > min(Decimal(str(config.teto_video)), TETO)
            or valor + hoje > min(Decimal(str(config.teto_dia)), Decimal("12"))):
        raise Parar("A cotação ultrapassa um dos limites da CENA. Envio bloqueado.")
    if any(r.get("chave_idempotencia") == IDEMPOTENCIA for r in dados.listar()):
        raise Parar("Já existe um registro desta cena na CENA. Envio bloqueado.")
    return Decimal(str(config.saldo_inicial)) - sum(Decimal(str(x)) for x in gastos.values())


def preparar(api, config):
    roteiro, imagens = materiais()
    if shutil.disk_usage(PASTA).free < 512 * 1024**2 or not shutil.which("ffprobe"):
        raise Parar("Confira o ffprobe e deixe ao menos 512 MB livres para o MP4.")
    avisar("preparando", "Enviando apenas a abertura e o encerramento para a cotação.")
    dados = corpo(roteiro, api.subir(imagens[0]), api.subir(imagens[1]))
    cotacao, origem = preco(api.api("estimate/" + MODELO, dados))
    local = limites(config, cotacao)
    avisar("cotado", f"{origem} em US$ {cotacao}. Saldo estimado pela CENA em US$ {local:.2f}.",
           cotacao_usd=str(cotacao))
    if local < cotacao:
        print("O histórico local pode estar desatualizado. Confira o saldo da API em")
        print("https://open.higgsfield.ai/billing  |  Confira também se a recarga automática está desligada.")
        informado = input("Para iniciar, informe só o saldo atual em dólares. Enter encerra sem gerar. ").strip()
        if not re.fullmatch(r"[0-9]{1,6}([,.][0-9]{1,6})?", informado):
            raise Parar("Saldo não informado ou inválido. Nenhuma geração enviada.")
        if Decimal(informado.replace(",", ".")) < cotacao:
            raise Parar("Saldo insuficiente. Nenhuma geração enviada.")
    valor, fonte = preco(api.api("estimate/" + MODELO, dados))
    if valor > cotacao:
        raise Parar("A cotação aumentou antes do envio. Nenhuma geração enviada.")
    limites(app.ler_config(), valor)
    return dados, valor, fonte


def iniciar(api, config):
    if PEDIDO.exists():
        return json.loads(PEDIDO.read_text(encoding="utf-8"))["request_id"]
    if MARCA.exists() or SAIDA.exists():
        raise Parar("Envio já bloqueado. Confira o histórico na Higgsfield. Não apague os registros.")
    # A abertura descartada omite o usuário do Stand. Trave a versão antes de qualquer upload.
    if IMAGENS.get("inicio-16x9.png") == "cfff28be64c88c0fa80fc49c2df658d2feb48a0c239d4fe87ed6160e838f0075":
        raise Parar("Versão descartada. O atalho não pode enviar esta abertura do Fox ao Kling.")
    dados, valor, fonte = preparar(api, config)
    # A marca é durável e exclusiva ANTES do único POST que pode cobrar.
    # Até uma resposta perdida ou um encerramento abrupto impedem outro POST.
    salvar(MARCA, {"data": datetime.now().isoformat(), "chave_idempotencia": IDEMPOTENCIA,
                   "modelo": MODELO, "duracao": 45, "resolucao": "1080p",
                   "cotacao_usd": str(valor), "fonte": fonte,
                   "sha256": hashlib.sha256(dados).hexdigest()}, exclusivo=True)
    avisar("enviando", f"Enviando UM pedido de 45 s em 1080p. {fonte} em US$ {valor}.")
    resposta = api.api(MODELO, dados, chave=IDEMPOTENCIA)
    numero = resposta["request_id"]
    if not isinstance(numero, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,160}", numero):
        raise Parar("Resposta sem número válido. Confira o console da API. Reenvio bloqueado.")
    salvar(PEDIDO, {"request_id": numero}, exclusivo=True)
    print("Pedido recebido pela Higgsfield.", numero, flush=True)
    return numero


def verificar(arquivo):
    leitura = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                              "format=duration:stream=codec_type,width,height,duration,codec_name",
                              "-of", "json", str(arquivo)], capture_output=True, check=True, timeout=90)
    info = json.loads(leitura.stdout)
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    audio = any(s["codec_type"] == "audio" for s in info["streams"])
    segundos = float(video.get("duration") or info["format"]["duration"])
    largura, altura = video["width"], video["height"]
    if not 0 < segundos < 3600 or min(largura, altura) < 1:
        raise Parar("Não consegui validar o download. Mantenha o registro do pedido.")
    correto = (largura, altura) == (1920, 1080) and abs(segundos - 45) < 0.1
    return {"largura": largura, "altura": altura, "segundos": segundos,
            "audio": audio, "formato_esperado": correto}


def relatar(info):
    audio = "com áudio" if info["audio"] else "sem faixa de áudio"
    texto = f"Fox.mp4 salvo com {info['largura']} x {info['altura']}, {info['segundos']:.3f} s, {audio}."
    if not info["formato_esperado"]:
        texto += " A API entregou formato diferente do solicitado. Original preservado."
    avisar("salvo", texto, **info)
    print(SAIDA)


def acompanhar(api, numero):
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,160}", numero):
        raise Parar("Número inválido. Envio bloqueado.")
    espera, anterior, falhas = 3, "", 0
    while True:
        try:
            resultado = api.api(f"requests/{numero}/status")
            falhas = 0
        except (OSError, ValueError) as exc:
            falhas += 1
            if falhas > 12 or getattr(exc, "code", 0) in (400, 401, 403, 404):
                raise
            avisar("aguardando", "Falha de conexão. Vou consultar o mesmo pedido novamente.")
            anterior = ""
            time.sleep(min(60, 5 * falhas))
            continue
        if resultado.get("request_id", numero) != numero:
            raise Parar("A resposta veio com outro número de pedido.")
        fase = resultado["status"]
        if fase == "completed":
            avisar("baixando", "O Kling concluiu o pedido. Baixando o MP4 original.")
            parcial = SAIDA.with_suffix(".mp4.parcial")
            api.baixar(resultado["video"]["url"], parcial)
            info = verificar(parcial)
            parcial.rename(SAIDA)
            relatar(info)
            return
        if fase in ("failed", "nsfw", "canceled", "cancelled"):
            avisar(fase, f"A Higgsfield retornou {fase}. Nenhum novo pedido será feito.")
            return
        if fase not in ("queued", "in_progress"):
            raise Parar("Estado desconhecido. Consulte o número do pedido no console.")
        if fase != anterior:
            avisar(fase, "Aguardando na fila." if fase == "queued" else "O Kling está gerando o vídeo.")
            anterior = fase
        time.sleep(espera)
        espera = min(15, espera * 1.5)


def executar():
    print("FOX   |   Kling 4.5 Preview   |   45 s   |   1080p   |   1 único envio")
    print("Teto de cotação de US$ 8,87. Sem rascunho e sem compra de créditos.\n")
    if SAIDA.exists():
        relatar(verificar(SAIDA))
        return
    config = app.ler_config()
    api = Higgsfield(config)
    acompanhar(api, iniciar(api, config))


def principal():
    import msvcrt
    with (PASTA / "em-uso.lock").open("a+b") as trava:
        trava.seek(0)
        try:
            msvcrt.locking(trava.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print("Já existe uma janela ativa para o Fox. Use a primeira.")
            return 1
        try:
            executar()
            return 0
        except (Exception, KeyboardInterrupt) as exc:
            if isinstance(exc, Parar):
                motivo = str(exc)
            elif isinstance(exc, urllib.error.HTTPError):
                motivo = f"A solicitação retornou HTTP {exc.code}."
            elif isinstance(exc, (InvalidOperation, ValueError, KeyError)):
                motivo = "Dados inesperados. Confira a configuração e a resposta da API."
            elif isinstance(exc, KeyboardInterrupt):
                motivo = "Operação interrompida."
            else:
                motivo = f"Falha na operação ({type(exc).__name__})."
            if PEDIDO.exists():
                aviso = "Reabra o atalho para consultar ou baixar o mesmo pedido, sem gerar novamente."
            elif MARCA.exists():
                aviso = "O envio foi iniciado. Reenvio bloqueado. Confira o histórico no console da API."
            else:
                aviso = "O pedido de geração não foi enviado."
            avisar("interrompido", motivo + " " + aviso)
            return 1


if __name__ == "__main__":
    if sys.argv[1:] != ["--fox-uma-vez"]:
        sys.exit("Abra o atalho GERAR_FOX_UMA_VEZ.bat para iniciar ou retomar.")
    sys.exit(principal())
