"""Conversa com a API do Higgsfield, ou finge no modo simulado (sem chave: nada sai do PC e nada é cobrado).

Segue a documentação oficial: autenticação "Key id:secret", Idempotency-Key no envio,
novas tentativas com espera crescente em 429/5xx e acompanhamento por polling.
"""
from __future__ import annotations

import json
import math
import random
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

TERMINAIS = {"completed", "failed", "nsfw", "canceled"}

# O que o /estimate do Genjutsu responde (o Light foi visto em 29/10/2026; o normal é o texto da documentação).
# O modo simulado imita isso, para testar o mesmo caminho do preço pela regra.
REGRAS_SIMULADAS = {
    "higgsfield/genjutsu-light/motion-transfer/v1.0":
        "Priced per total second by resolution: 480p $0.05, 720p $0.10, or 1080p $0.20. Rates shown are before any "
        "applicable customer discount. Billable seconds = output duration + the sum of input reference video "
        "durations. Input video durations are measured during preprocessing; without video references, only output "
        "duration is billed. Genjutsu Light trims the source to 15 seconds; output duration is rounded up to whole "
        "seconds before billing.",
    "higgsfield/genjutsu/motion-transfer/v1.0":
        "Per-second pricing. Each second of input video costs $0.318 at 480p, $0.681 at 720p, $1.632 at 1080p. "
        "Input duration is rounded up to the nearest whole second. Rates shown are before any applicable customer "
        "discount.",
}

MENSAGENS = {
    0: "Sem conexão com a API do Higgsfield. Confira a internet e tente de novo.",
    400: "A API recusou o pedido.",
    401: "Chave da API inválida. Confira o HF_KEY no arquivo .env.local.",
    403: "Saldo insuficiente no Higgsfield. Adicione fundos no console.",
    404: "Modelo ou pedido não encontrado para esta conta.",
    422: "A API recusou os parâmetros desta geração.",
    423: "O modelo está bloqueado temporariamente. Tente mais tarde.",
    429: "A fila da sua conta está cheia. Espere uma geração terminar e tente de novo.",
    503: "O modelo está indisponível agora. Tente mais tarde.",
}
USER_AGENT = "cena/1.0"


class ErroApi(Exception):
    def __init__(self, status: int, mensagem: str):
        super().__init__(mensagem)
        self.status = status
        self.mensagem = mensagem


def _detalhe(erro: urllib.error.HTTPError) -> str:
    try:
        dados = json.loads(erro.read().decode("utf-8", "replace"))
    except (ValueError, OSError):
        return ""
    detalhe = dados.get("detail") if isinstance(dados, dict) else None
    if isinstance(detalhe, list):  # erro de validação: lista de problemas
        return "; ".join(str(d.get("msg", d)) if isinstance(d, dict) else str(d) for d in detalhe)
    return str(detalhe or "")


def _mensagem(status: int, detalhe: str = "") -> str:
    base = MENSAGENS.get(status, f"Erro {status} na API do Higgsfield.")
    return f"{base} Detalhe: {detalhe}" if detalhe and status in (400, 404, 422) else base


@dataclass
class Cotacao:
    """O que o /estimate respondeu: o preço exato para a sua conta, ou só a regra de cobrança, em texto."""
    usd: float | None = None
    regra: str = ""


def resumo_da_resposta(dados) -> str:
    """A resposta da API em uma linha curta, sem links (são longos e podem ter assinatura)."""
    texto = re.sub(r"https?://[^\s\"']+", "<link>", json.dumps(dados, ensure_ascii=False))
    if texto in ("{}", "[]", '""', "null"):
        return "vazia"
    return texto if len(texto) <= 500 else texto[:500] + "…"


def _espera_pedida(erro: urllib.error.HTTPError) -> float | None:
    try:
        return min(float(erro.headers.get("Retry-After")), 60.0)
    except (TypeError, ValueError, AttributeError):
        return None


class ClienteHiggsfield:
    simulado = False

    def __init__(self, base_url: str, chave: str):
        self.base = base_url.rstrip("/")
        self._autorizacao = f"Key {chave}"

    def _da_api(self, url: str | None, padrao: str) -> str:
        # Só manda a chave para o próprio endereço da API, nunca para outro site.
        return url if url and url.startswith(self.base + "/") else padrao

    def _chamar(self, metodo: str, url: str, corpo: dict | None = None,
                cabecalhos: dict | None = None, tentativas: int = 1, timeout: int = 60) -> dict:
        dados = None if corpo is None else json.dumps(corpo).encode("utf-8")
        cab = {"Authorization": self._autorizacao, "Accept": "application/json", "User-Agent": USER_AGENT}
        if dados is not None:
            cab["Content-Type"] = "application/json"
        cab.update(cabecalhos or {})
        espera = 2.0
        for tentativa in range(1, tentativas + 1):
            pedido = urllib.request.Request(url, data=dados, headers=cab, method=metodo)
            try:
                with urllib.request.urlopen(pedido, timeout=timeout) as resposta:
                    texto = resposta.read().decode("utf-8", "replace")
                return json.loads(texto) if texto.strip() else {}
            except urllib.error.HTTPError as erro:
                if (erro.code == 429 or erro.code >= 500) and tentativa < tentativas:
                    time.sleep(_espera_pedida(erro) or espera + random.uniform(0, 0.5))
                    espera = min(espera * 2, 20.0)
                    continue
                raise ErroApi(erro.code, _mensagem(erro.code, _detalhe(erro))) from None
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                if tentativa < tentativas:
                    time.sleep(espera + random.uniform(0, 0.5))
                    espera = min(espera * 2, 20.0)
                    continue
                raise ErroApi(0, _mensagem(0)) from None
        raise ErroApi(0, _mensagem(0))

    def estimar(self, path: str, body: dict) -> Cotacao:
        """Preço desta geração para a sua conta. Consultar é grátis.

        A documentação responde {"usd": "0.094"}. Modelos cobrados pela duração do vídeo de entrada (o Genjutsu)
        respondem só a regra: {"type": "description", "pricing_description": "Priced per total second..."}.
        Se vier outra coisa, não chuta o preço: bloqueia a geração e mostra a resposta.
        """
        resposta = self._chamar("POST", f"{self.base}/estimate/{path}", body, tentativas=3)
        if isinstance(resposta, dict) and resposta.get("type") == "description" and resposta.get("pricing_description"):
            return Cotacao(regra=str(resposta["pricing_description"]))
        try:
            valor = float(resposta["usd"])
        except (KeyError, IndexError, TypeError, ValueError):
            valor = None
        if valor is None or not math.isfinite(valor) or valor < 0:
            raise ErroApi(0, "O Higgsfield respondeu sem o preço desta geração, e sem preço a CENA não deixa gerar "
                             f"(nada foi gerado nem cobrado). Resposta da API: {resumo_da_resposta(resposta)}")
        return Cotacao(usd=valor)

    def subir_arquivo(self, arquivo: Path, content_type: str) -> str:
        """Envia um arquivo do PC e devolve o link público que a API aceita como entrada."""
        info = self._chamar("POST", f"{self.base}/files/generate-upload-url",
                            {"content_type": content_type}, tentativas=3)
        cabecalhos = dict(info.get("upload_headers") or {"Content-Type": content_type})
        cabecalhos["Content-Length"] = str(arquivo.stat().st_size)
        with open(arquivo, "rb") as conteudo:
            # O link de upload já é assinado: não leva a chave da API.
            pedido = urllib.request.Request(info["upload_url"], data=conteudo, headers=cabecalhos, method="PUT")
            try:
                with urllib.request.urlopen(pedido, timeout=900):
                    pass
            except urllib.error.HTTPError as erro:
                raise ErroApi(erro.code, "Falha ao enviar o arquivo para o Higgsfield.") from None
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                raise ErroApi(0, "Sem conexão ao enviar o arquivo para o Higgsfield.") from None
        return info["public_url"]

    def enviar(self, path: str, body: dict, chave_idempotencia: str) -> dict:
        """Cria a geração. Repetir com a mesma chave não cria nem cobra outra."""
        return self._chamar("POST", f"{self.base}/{path}", body,
                            {"Idempotency-Key": chave_idempotencia}, tentativas=4)

    def status(self, request_id: str, status_url: str | None = None) -> dict:
        url = self._da_api(status_url, f"{self.base}/requests/{request_id}/status")
        return self._chamar("GET", url, tentativas=4, timeout=30)

    def cancelar(self, request_id: str, cancel_url: str | None = None) -> bool:
        """Só funciona enquanto está na fila. Devolve False se já começou a gerar."""
        try:
            self._chamar("POST", self._da_api(cancel_url, f"{self.base}/requests/{request_id}/cancel"))
            return True
        except ErroApi as erro:
            if erro.status == 400:
                return False
            raise

    def baixar(self, url: str, destino: Path) -> None:
        # O link do resultado é público (CDN): não manda a chave junto.
        parcial = destino.with_name(destino.name + ".parcial")
        pedido = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(pedido, timeout=600) as resposta, open(parcial, "wb") as arquivo:
            shutil.copyfileobj(resposta, arquivo, 1024 * 1024)
        parcial.replace(destino)


class ClienteSimulado:
    """Finge ser a API para testar a tela sem chave. Nada sai do PC e nada é cobrado.

    Para testar o caminho de bloqueio, escreva [testar-bloqueio] no roteiro.
    """

    simulado = True

    def __init__(self):
        self._pedidos: dict[str, dict] = {}

    def estimar(self, path: str, body: dict) -> Cotacao:
        # Como a API: o Genjutsu só devolve a regra. Nos outros modelos o app usa o preço da fórmula.
        return Cotacao(regra=REGRAS_SIMULADAS.get(path, ""))

    def subir_arquivo(self, arquivo: Path, content_type: str) -> str:
        return f"https://simulado.local/{arquivo.name}"

    def enviar(self, path: str, body: dict, chave_idempotencia: str) -> dict:
        self._pedidos.setdefault(chave_idempotencia, {
            "inicio": time.time(), "cancelado": False,
            "bloquear": "[testar-bloqueio]" in body.get("prompt", ""),
        })
        return {"status": "queued", "request_id": chave_idempotencia}

    def status(self, request_id: str, status_url: str | None = None) -> dict:
        pedido = self._pedidos.get(request_id)
        if not pedido:
            raise ErroApi(404, MENSAGENS[404])
        passou = time.time() - pedido["inicio"]
        if pedido["cancelado"]:
            return {"status": "canceled", "request_id": request_id}
        if passou < 4:
            return {"status": "queued", "request_id": request_id}
        if passou < 12:
            return {"status": "in_progress", "request_id": request_id}
        if pedido["bloquear"]:
            return {"status": "nsfw", "request_id": request_id}
        expira = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
        return {"status": "completed", "request_id": request_id, "expires_at": expira,
                "video": {"url": f"simulado://{request_id}.mp4"}}

    def cancelar(self, request_id: str, cancel_url: str | None = None) -> bool:
        pedido = self._pedidos.get(request_id)
        if pedido and time.time() - pedido["inicio"] < 4:
            pedido["cancelado"] = True
            return True
        return False

    def baixar(self, url: str, destino: Path) -> None:
        """No lugar do vídeo de verdade, cria um vídeo de teste (barras coloridas) com o ffmpeg."""
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            raise ErroApi(0, "Modo simulado: ffmpeg não encontrado para criar o vídeo de teste.")
        subprocess.run([ffmpeg, "-nostdin", "-y", "-loglevel", "error", "-f", "lavfi",
                        "-i", "testsrc2=size=854x480:rate=24", "-t", "5", "-c:v", "libx264",
                        "-preset", "veryfast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(destino)],
                       check=True, timeout=120)
