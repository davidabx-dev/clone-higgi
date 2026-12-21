"""CENA: mini estúdio de vídeo com Seedance 2.5, Genjutsu e Kling 4.5 Preview.

Como abrir: dois cliques em INICIAR.bat (ou "python app.py"). A tela abre em http://localhost:8765.
Sem chave no .env.local, roda em MODO SIMULADO: nada é enviado e nada é cobrado.
"python app.py --simulado --porta 8799" força o simulado (ignora a chave), para testes.
"python app.py --anime" abre direto na área de anime.
"""
from __future__ import annotations

import json
import math
import random
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import uuid
import webbrowser
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

import logica
from banco import Banco, agora
from higgsfield import ClienteHiggsfield, ClienteSimulado, ErroApi, resumo_da_resposta

VERSAO = "12"  # Deve acompanhar VERSAO_DA_TELA em static/comum.js.
RAIZ = Path(__file__).resolve().parent
PASTA_STATIC = RAIZ / "static"
# O modo simulado troca estas pastas por dados-simulado/ e saidas-simulado/, para nunca misturar com o real.
PASTA_DADOS = RAIZ / "dados"
PASTA_ENTRADAS = PASTA_DADOS / "entradas"
PASTA_SAIDAS = RAIZ / "saidas"

# Tipos aceitos pela API (documentação "File uploads") → (tipo de mídia, extensão, content type para a API)
TIPOS_ACEITOS = {
    "image/jpeg": ("imagem", ".jpg", "image/jpeg"),
    "image/jpg": ("imagem", ".jpg", "image/jpeg"),
    "image/png": ("imagem", ".png", "image/png"),
    "image/webp": ("imagem", ".webp", "image/webp"),
    "image/gif": ("imagem", ".gif", "image/gif"),
    "video/mp4": ("video", ".mp4", "video/mp4"),
    "audio/wav": ("audio", ".wav", "audio/wav"),
    "audio/x-wav": ("audio", ".wav", "audio/wav"),
    "audio/wave": ("audio", ".wav", "audio/wav"),
}
TAMANHO_MAXIMO = 300 * 1024 * 1024
# No máximo 1280 px no lado maior (basta como referência): o trecho fica ~10× menor e sobe bem mais rápido.
LADO_MAXIMO = 1280
ESCALA_DO_TRECHO = ("scale=w='if(gte(iw,ih),min(1280,iw),-2)':h='if(gte(iw,ih),-2,min(1280,ih))',"
                    "scale=trunc(iw/2)*2:trunc(ih/2)*2")
# Cortar pela placa de vídeo Intel (Quick Sync) é bem mais rápido neste notebook: 5 s de vídeo 4K em ~2 s,
# contra 5 a 30 s pelo processador. O celular grava a rotação no arquivo; aqui os quadros são girados de verdade.
GIRO_NA_PLACA = {90: "cclock", -270: "cclock", -90: "clock", 270: "clock", 180: "reversal", -180: "reversal"}
TIPOS_DE_ARQUIVO = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                    ".js": "text/javascript; charset=utf-8", ".mp4": "video/mp4",
                    ".svg": "image/svg+xml", ".webp": "image/webp"}
ACOMPANHAR = {"queued", "in_progress"}
LIMITE_DE_ESPERA = 3 * 3600
FINAIS = {"failed": "A geração falhou. Não foi cobrado.",
          "nsfw": "Bloqueado pela moderação. Não foi cobrado.",
          "canceled": "Cancelado. Não foi cobrado."}


@dataclass
class Config:
    chave: str
    base_url: str
    teto_video: float
    teto_dia: float
    segundos_video: float
    porta: int
    descontos: dict = field(default_factory=dict)


def ler_config() -> Config:
    valores: dict[str, str] = {}
    arquivo = RAIZ / ".env.local"
    if arquivo.exists():
        for linha in arquivo.read_text(encoding="utf-8-sig").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                nome, valor = linha.split("=", 1)
                valores[nome.strip()] = valor.strip().strip('"').strip("'")

    def numero(nome: str, padrao: float) -> float:
        try:
            return float((valores.get(nome) or str(padrao)).replace(",", "."))
        except ValueError:
            return padrao

    def porcento(nome: str) -> float:
        return min(max(numero(nome, 0.0), 0.0), 95.0) / 100

    return Config(chave=valores.get("HF_KEY", ""),
                  base_url=valores.get("HF_API_BASE_URL") or "https://api.higgsfield.ai",
                  teto_video=numero("TETO_POR_VIDEO_USD", 1.0),
                  teto_dia=numero("TETO_POR_DIA_USD", 3.0),
                  segundos_video=max(1.0, numero("SEGUNDOS_DO_VIDEO_DE_ENTRADA", 5.0)),
                  porta=int(numero("PORTA", 8765)),
                  descontos={"seedance": porcento("DESCONTO_SEEDANCE_PORCENTO"),
                             "genjutsu": porcento("DESCONTO_GENJUTSU_PORCENTO"),
                             "genjutsu_light": porcento("DESCONTO_GENJUTSU_LIGHT_PORCENTO")})


def duracao_midia(arquivo: Path) -> float | None:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return None
    try:
        saida = subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration",
                                "-of", "default=nw=1:nk=1", str(arquivo)],
                               capture_output=True, text=True, timeout=30).stdout
        return round(float(saida.strip()), 2)
    except (ValueError, subprocess.SubprocessError, OSError):
        return None


def medidas_do_video(arquivo: Path) -> tuple[int, int, int] | None:
    """Largura, altura e rotação gravada no arquivo (em graus), como o ffprobe mostra."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return None
    try:
        saida = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries",
                                "stream=width,height:stream_side_data=rotation", "-of", "json", str(arquivo)],
                               capture_output=True, text=True, timeout=30).stdout
        fluxo = json.loads(saida)["streams"][0]
        giro = next((round(float(d["rotation"])) for d in fluxo.get("side_data_list", []) if "rotation" in d), 0)
        return int(fluxo["width"]), int(fluxo["height"]), giro
    except (ValueError, KeyError, IndexError, TypeError, subprocess.SubprocessError, OSError):
        return None


def medidas_reduzidas(largura: int, altura: int) -> tuple[int, int]:
    """Mesma conta do ESCALA_DO_TRECHO: lado maior com até 1280 px, mesma proporção, medidas pares."""
    maior = max(largura, altura)
    alvo = min(LADO_MAXIMO, maior)
    return max(2, round(largura * alvo / maior / 2) * 2), max(2, round(altura * alvo / maior / 2) * 2)


def comando_corte_na_placa(original: Path, inicio: float, segundos: float, corte: Path) -> list[str] | None:
    """O mesmo corte do processador, feito pela placa de vídeo. None quando não dá para tentar."""
    medidas = medidas_do_video(original)
    if not medidas or (medidas[2] and medidas[2] not in GIRO_NA_PLACA):
        return None
    largura, altura, giro = medidas
    w, h = medidas_reduzidas(largura, altura)
    filtro = f"vpp_qsv=w={w}:h={h}:format=nv12" + (f":transpose={GIRO_NA_PLACA[giro]}" if giro else "")
    zerar_giro = ["-display_rotation", "0"] if giro else []  # já girou: o arquivo novo sai sem a marca
    return [shutil.which("ffmpeg"), "-nostdin", "-y", "-loglevel", "error", "-hwaccel", "qsv",
            "-hwaccel_output_format", "qsv", *zerar_giro, "-ss", f"{inicio:.2f}", "-i", str(original),
            "-t", f"{segundos:.2f}", "-vf", filtro, "-c:v", "h264_qsv", "-preset", "veryfast", "-global_quality", "25",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(corte)]


def descartar_corpo(fluxo, tamanho: int) -> None:
    """Consome o envio local recusado para a resposta HTTP não se perder ao fechar a conexão no Windows."""
    if 0 < tamanho <= TAMANHO_MAXIMO:
        while tamanho > 0 and (bloco := fluxo.read(min(tamanho, 1024 * 1024))):
            tamanho -= len(bloco)


def registrar_erro(rota: str, texto: str) -> None:
    """Guarda os erros em dados/erros.log, para entender depois o que aconteceu sem depender da janela preta."""
    try:
        with open(PASTA_DADOS / "erros.log", "a", encoding="utf-8") as log:
            log.write(f"--- {agora()} {rota}\n{texto.rstrip()}\n")
    except OSError:
        pass


def ainda_disponivel(registro: dict) -> bool:
    """O Higgsfield apaga os arquivos 7 dias depois de prontos."""
    limite = None
    if registro.get("expira_em"):
        try:
            limite = datetime.fromisoformat(registro["expira_em"].replace("Z", "+00:00"))
        except ValueError:
            pass
    if limite is None and registro.get("terminado_em"):
        limite = datetime.fromisoformat(registro["terminado_em"]).astimezone() + timedelta(days=7)
    if limite is None:
        return False
    if limite.tzinfo is None:
        limite = limite.replace(tzinfo=timezone.utc)
    return limite - datetime.now(timezone.utc) > timedelta(hours=1)


class Estudio:
    def __init__(self, config: Config, cliente, banco: Banco):
        self.config = config
        self.cliente = cliente
        self.banco = banco
        self._trava_reserva = threading.Lock()

    # ---------- leitura ----------

    def _gasto_hoje(self) -> float:
        return self.banco.gasto_por_dia().get(date.today().isoformat(), 0.0)

    def _saldo(self) -> dict | None:
        """O saldo que a pessoa digitou (o do site) menos o que a CENA gerou depois. Só informa, não trava."""
        informado = self.banco.saldo_informado()
        if informado is None:
            return None
        return {"informado": informado["usd"], "em": informado["em"],
                "atual": round(informado["usd"] - self.banco.gasto_desde(informado["em"]), 4)}

    def informar_saldo(self, dados: dict) -> dict:
        self.banco.informar_saldo(logica.ler_dolares(dados.get("usd")))
        return {"saldo": self._saldo()}

    def _desconto(self, modo: str) -> float:
        return self.config.descontos.get(logica.familia(modo), 0.0)

    def _avaliar(self, valor: float | None, sem_desconto: bool = False) -> dict:
        if valor is None:
            return {"bloqueado": False, "motivos": []}
        avaliacao = logica.avaliar_gasto(valor, self._gasto_hoje(), self.config.teto_video, self.config.teto_dia)
        if avaliacao["bloqueado"] and sem_desconto:
            avaliacao["motivos"].append(f"Neste modelo o teto confere o preço sem desconto ({logica.usd(valor)}), "
                                        "porque o Higgsfield não informa o valor exato antes de gerar.")
        return avaliacao

    def _preco_pela_regra(self, pedido: dict, regra: str) -> float:
        """Preço de tabela (sem desconto) pela regra oficial, com a taxa conferida no texto que a API mandou agora."""
        p = pedido["preco"]
        taxa = logica.taxa_na_regra(regra, p["resolucao"])
        tabela = logica.preco_aproximado(**p)
        if logica.familia(p["modo"]) not in logica.FAMILIAS_PELA_REGRA or taxa is None or tabela is None:
            raise ErroApi(0, "O Higgsfield não deu o preço exato desta geração e a CENA não conseguiu conferir a regra, "
                             f"então não deixa gerar (nada foi gerado nem cobrado). Regra da API: {regra[:400]}")
        # Se a taxa da API passar a da CENA (o preço subiu), vale a da API.
        return round(tabela * max(1.0, taxa / logica.usd_por_segundo(p["modo"], p["resolucao"])), 4)

    def estado(self) -> dict:
        por_dia = self.banco.gasto_por_dia()
        hoje = date.today()
        ultimos7 = [{"dia": (hoje - timedelta(days=i)).isoformat(),
                     "usd": round(por_dia.get((hoje - timedelta(days=i)).isoformat(), 0.0), 4)}
                    for i in range(6, -1, -1)]
        geracoes = []
        for registro in self.banco.listar():
            registro.pop("body", None)
            registro.pop("chave_idempotencia", None)
            if registro.get("arquivo") and (PASTA_SAIDAS / registro["arquivo"]).exists():
                registro["video_local"] = f"/saidas/{registro['arquivo']}"
            geracoes.append(registro)
        return {"versao": VERSAO,
                "simulado": self.cliente.simulado,
                "gasto_hoje": round(por_dia.get(hoje.isoformat(), 0.0), 4),
                "saldo": self._saldo(),
                "teto_video": self.config.teto_video,
                "teto_dia": self.config.teto_dia,
                "segundos_video": self.config.segundos_video,
                "ultimos7": ultimos7,
                "geracoes": geracoes}

    def tabela(self, entrada: dict) -> dict:
        """Preço aproximado enquanto a pessoa ainda está preenchendo a tela (não chama a API)."""
        p = logica.parametros_preco(entrada)
        desconto = self._desconto(p["modo"])
        aproximado = logica.preco_aproximado(**p, desconto=desconto)
        pela_regra = logica.familia(p["modo"]) in logica.FAMILIAS_PELA_REGRA
        conferido = logica.preco_aproximado(**p) if pela_regra else aproximado  # o mesmo que a confirmação confere
        precos = logica.precos_por_qualidade(p, desconto)
        for linha in precos["linhas"]:  # "cabe" segue a mesma conferência do botão GERAR
            valor = linha["sem_desconto"] if pela_regra else linha["cena"]
            linha["cabe"] = valor is None or not self._avaliar(valor)["bloqueado"]
        return {"aproximado": aproximado,
                "maximo": conferido if pela_regra and desconto else None,
                "desconto": round(desconto * 100),
                "cobranca": logica.explicar_cobranca(p, desconto),
                "precos": precos,
                "prompt": logica.prompt_da_entrada(entrada),
                "gasto_hoje": round(self._gasto_hoje(), 4),
                **self._avaliar(conferido, sem_desconto=pela_regra and bool(desconto))}

    def estimar(self, entrada: dict) -> dict:
        """Preço pela API (grátis) e o bloqueio por teto. Usado antes de qualquer gasto."""
        if "simulado" in entrada and entrada["simulado"] is not self.cliente.simulado:
            raise logica.ErroEntrada("O modo de geração mudou. Recarregue a tela e confira a cotação novamente.")
        pedido = logica.montar_pedido(entrada)
        if not self.cliente.simulado and "simulado.local" in json.dumps(pedido["body"]):
            raise logica.ErroEntrada("Algum arquivo foi enviado no modo simulado. Recarregue a página e envie de novo.")
        desconto = self._desconto(pedido["modo"])
        aproximado = logica.preco_aproximado(**pedido["preco"], desconto=desconto)
        cotacao = self.cliente.estimar(pedido["path"], pedido["body"])
        esperado = None
        if cotacao.usd is not None:
            usd, fonte = cotacao.usd, "api"
        elif cotacao.regra:
            # Sem valor na API: confirma (e confere no teto) o preço sem desconto; com desconto deve sair menos.
            usd, fonte = self._preco_pela_regra(pedido, cotacao.regra), "regra"
            esperado = round(usd * (1 - desconto), 4)
        elif self.cliente.simulado:
            usd, fonte = aproximado or 0.0, "simulado"
        else:
            raise ErroApi(0, "A cotação veio sem valor nem regra de cobrança. Geração bloqueada.")
        gasto_hoje = self._gasto_hoje()
        resumo = pedido["resumo"] + [("Como é cobrado", logica.explicar_cobranca(pedido["preco"], desconto) or "—")]
        return {"usd": round(usd, 4), "fonte": fonte, "esperado": esperado, "simulado": self.cliente.simulado,
                "aproximado": aproximado, "resumo": resumo,
                "prompt": pedido["prompt"], "tabela": logica.tabela_precos(pedido["preco"], desconto),
                "desconto": round(desconto * 100), "gasto_hoje": round(gasto_hoje, 4),
                "gasto_depois": round(gasto_hoje + usd, 4), "saldo": self._saldo(), "teto_video": self.config.teto_video,
                "teto_dia": self.config.teto_dia, **self._avaliar(usd, sem_desconto=fonte == "regra")}

    # ---------- geração ----------

    def gerar(self, entrada: dict) -> dict:
        cotacao = self.estimar(entrada)  # recalcula aqui: nunca confia no valor que veio da tela
        if cotacao["bloqueado"]:
            raise logica.ErroEntrada("Bloqueado: " + " ".join(cotacao["motivos"]))
        valor = entrada.get("usd_confirmado")
        try:
            confirmado = float(valor)
        except (TypeError, ValueError, OverflowError):
            raise logica.ErroEntrada("Confirme a cotação antes de gerar.") from None
        if isinstance(valor, bool) or not math.isfinite(confirmado) or confirmado < 0:
            raise logica.ErroEntrada("Confirme a cotação antes de gerar.")
        if cotacao["usd"] > confirmado:
            raise logica.ErroEntrada(f"O preço mudou para {logica.usd(cotacao['usd'], 4)}. Abra a confirmação de novo.")
        pedido = logica.montar_pedido(entrada)
        id_ = uuid.uuid4().hex[:12]
        chave = str(uuid.uuid4())
        registro = {
            "id": id_, "criado_em": agora(), "atualizado_em": agora(),
            "modo": pedido["modo"], "modo_nome": logica.MODOS[pedido["modo"]]["nome"], "path": pedido["path"],
            "body": pedido["body"], "prompt": pedido["prompt"], "chave_idempotencia": chave,
            "resolucao": pedido["resolucao"], "duracao": pedido["duracao"],
            "estimativa_usd": cotacao["usd"], "fonte_preco": cotacao["fonte"], "custo_usd": 0,
            "status": "enviando", "request_id": None, "status_url": None, "cancel_url": None,
            "video_url": None, "expira_em": None, "arquivo": None, "erro": None, "terminado_em": None,
        }
        # As duas telas compartilham os tetos. Revalida e reserva juntas, sem travar a chamada de rede.
        with self._trava_reserva:
            avaliacao = self._avaliar(cotacao["usd"], sem_desconto=cotacao["fonte"] == "regra")
            if avaliacao["bloqueado"]:
                raise logica.ErroEntrada("Bloqueado: " + " ".join(avaliacao["motivos"]))
            self.banco.adicionar(registro)
        try:
            resposta = self.cliente.enviar(pedido["path"], pedido["body"], chave)
        except ErroApi as erro:
            self.banco.atualizar(id_, status="erro_envio", erro=erro.mensagem, terminado_em=agora())
            raise
        if not isinstance(resposta, dict) or not resposta.get("request_id"):
            # Aceitou, mas sem o número da geração: ela pode existir e estar sendo cobrada. O valor fica reservado.
            aviso = ("O Higgsfield aceitou o pedido mas não mandou o número da geração. Confira no console do "
                     "Higgsfield antes de gerar de novo.")
            self.banco.atualizar(id_, status="sem_resposta", erro=aviso, terminado_em=agora())
            raise ErroApi(0, f"{aviso} Resposta da API: {resumo_da_resposta(resposta)}")
        self.banco.atualizar(id_, status="queued", request_id=resposta["request_id"],
                             status_url=resposta.get("status_url"), cancel_url=resposta.get("cancel_url"))
        threading.Thread(target=self.acompanhar, args=(id_,), daemon=True).start()
        return {"id": id_}

    def acompanhar(self, id_: str) -> None:
        """Pergunta o status com espera crescente (2 s até 10 s), como a documentação recomenda."""
        espera, inicio = 2.0, time.time()
        while True:
            registro = self.banco.obter(id_)
            if not registro or registro["status"] not in ACOMPANHAR:
                return
            try:
                resposta = self.cliente.status(registro["request_id"], registro.get("status_url"))
            except ErroApi as erro:
                if erro.status in (401, 404):
                    self.banco.atualizar(id_, status="sem_resposta",
                                         erro=f"{erro.mensagem} Confira esta geração no console do Higgsfield.")
                    return
                resposta = None  # internet caiu ou erro temporário: tenta de novo
            situacao = (resposta or {}).get("status")
            if situacao == "completed":
                self._concluir(id_, registro, resposta)
                return
            if situacao in FINAIS:
                detalhe = (resposta or {}).get("error")
                self.banco.atualizar(id_, status=situacao, custo_usd=0, terminado_em=agora(),
                                     erro=FINAIS[situacao] + (f" Detalhe: {detalhe}" if detalhe else ""))
                return
            if situacao in ACOMPANHAR and situacao != registro["status"]:
                self.banco.atualizar(id_, status=situacao)
            if time.time() - inicio > LIMITE_DE_ESPERA:
                self.banco.atualizar(id_, status="sem_resposta",
                                     erro="Passou de 3 horas sem terminar. Confira no console do Higgsfield.")
                return
            time.sleep(espera + random.uniform(0, 0.5))
            espera = min(espera * 1.5, 10.0)

    def _concluir(self, id_: str, registro: dict, resposta: dict) -> None:
        url = (resposta.get("video") or {}).get("url")
        self.banco.atualizar(id_, status="completed", custo_usd=registro["estimativa_usd"], video_url=url,
                             expira_em=resposta.get("expires_at"), terminado_em=agora())
        if not url:
            self.banco.atualizar(id_, erro="A API terminou, mas não mandou o link do vídeo.")
            return
        destino = PASTA_SAIDAS / f"{id_}.mp4"
        try:
            self.cliente.baixar(url, destino)  # o Higgsfield apaga em 7 dias: guarda uma cópia no PC
            self.banco.atualizar(id_, arquivo=destino.name)
        except (ErroApi, OSError, urllib.error.URLError, subprocess.SubprocessError) as erro:
            self.banco.atualizar(id_, erro=f"O vídeo ficou pronto, mas não deu para baixar ({erro}). "
                                           "O link vale por 7 dias.")

    def retomar(self) -> None:
        """Ao abrir de novo, volta a acompanhar o que ficou gerando."""
        for registro in self.banco.listar():
            if registro["status"] in ACOMPANHAR and registro.get("request_id"):
                threading.Thread(target=self.acompanhar, args=(registro["id"],), daemon=True).start()
            elif registro["status"] == "enviando":
                self.banco.atualizar(registro["id"], status="sem_resposta", terminado_em=agora(),
                                     erro="A CENA foi fechada durante o envio. Confira no console se a geração existe.")

    def cancelar(self, dados: dict) -> dict:
        registro = self.banco.obter(str(dados.get("id")))
        if not registro:
            raise logica.ErroEntrada("Geração não encontrada.")
        if registro["status"] != "queued":
            raise logica.ErroEntrada("Só dá para cancelar enquanto está na fila. Esta já começou a gerar.")
        if not self.cliente.cancelar(registro["request_id"], registro.get("cancel_url")):
            raise logica.ErroEntrada("Já começou a gerar, não dá mais para cancelar.")
        self.banco.atualizar(registro["id"], status="canceled", custo_usd=0, erro=FINAIS["canceled"],
                             terminado_em=agora())
        return {"ok": True}

    def fatia_base(self, dados: dict) -> dict:
        """Prepara uma fatia pronta para ser continuada (Continuar vídeo)."""
        registro = self.banco.obter(str(dados.get("id")))
        if not registro or registro["status"] != "completed":
            raise logica.ErroEntrada("Escolha uma fatia que já terminou.")
        arquivo = PASTA_SAIDAS / registro["arquivo"] if registro.get("arquivo") else None
        tem_arquivo = bool(arquivo and arquivo.exists())
        duracao = (duracao_midia(arquivo) if tem_arquivo else None) or registro.get("duracao")
        if registro.get("video_url") and ainda_disponivel(registro):
            url = registro["video_url"]
        elif tem_arquivo:
            url = self.cliente.subir_arquivo(arquivo, "video/mp4")
        else:
            raise logica.ErroEntrada("O vídeo desta fatia não está mais disponível.")
        return {"url": url, "duracao": duracao, "nome": f"Fatia {registro['id'][:6]}",
                "previa": f"/saidas/{registro['arquivo']}" if tem_arquivo else url}

    # ---------- arquivos ----------

    def receber_upload(self, fluxo, tamanho: int, content_type: str | None, nome: str) -> dict:
        tipo = (content_type or "").split(";")[0].strip().lower()
        erro = None
        if tipo not in TIPOS_ACEITOS:
            erro = "Tipo de arquivo não aceito pela API. Use JPG, PNG, WEBP ou GIF (imagem), MP4 (vídeo) ou WAV (áudio)."
        elif tamanho <= 0:
            erro = "Arquivo vazio."
        elif tamanho > TAMANHO_MAXIMO:
            erro = "Arquivo grande demais (máximo 300 MB)."
        if erro:
            descartar_corpo(fluxo, tamanho)
            raise logica.ErroEntrada(erro)
        midia, extensao, tipo_api = TIPOS_ACEITOS[tipo]
        destino = PASTA_ENTRADAS / f"{uuid.uuid4().hex[:12]}{extensao}"
        restante = tamanho
        with open(destino, "wb") as arquivo:
            while restante > 0 and (bloco := fluxo.read(min(restante, 1024 * 1024))):
                arquivo.write(bloco)
                restante -= len(bloco)
        if restante:
            destino.unlink(missing_ok=True)
            raise logica.ErroEntrada("O envio do arquivo foi interrompido.")
        resposta = {"tipo": midia, "nome": nome, "id_local": destino.name}
        if midia == "video":
            # Vídeo de entrada é cobrado por segundo: sobe só um trecho curto (padrão 5 s), já reduzido.
            original = duracao_midia(destino)
            if original and shutil.which("ffmpeg"):
                return {**resposta, **self._cortar_e_subir(destino, 0.0, self.config.segundos_video, original)}
            resposta.update(inicio=0.0, duracao=original, duracao_original=original)
        elif midia == "audio":
            resposta["duracao"] = duracao_midia(destino)
        resposta["url"] = self.cliente.subir_arquivo(destino, tipo_api)
        return resposta

    def _cortar_e_subir(self, original: Path, inicio: float, segundos: float, duracao_original: float) -> dict:
        segundos = max(1.0, min(segundos, duracao_original - inicio, logica.DURACAO_MAX))
        corte = PASTA_ENTRADAS / f"{original.stem}-trecho-{uuid.uuid4().hex[:6]}.mp4"
        na_placa = comando_corte_na_placa(original, inicio, segundos, corte)
        if na_placa:
            try:
                subprocess.run(na_placa, check=True, timeout=120, capture_output=True)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                corte.unlink(missing_ok=True)
                na_placa = None
                print("Aviso: a placa de vídeo não conseguiu cortar este vídeo. Cortando pelo processador (mais lento).")
        if not na_placa:
            try:
                subprocess.run([shutil.which("ffmpeg"), "-nostdin", "-y", "-loglevel", "error", "-ss", f"{inicio:.2f}",
                                "-i", str(original), "-t", f"{segundos:.2f}", "-vf", ESCALA_DO_TRECHO, "-c:v", "libx264",
                                "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
                                "-movflags", "+faststart", str(corte)], check=True, timeout=300, capture_output=True)
            except subprocess.TimeoutExpired:
                corte.unlink(missing_ok=True)
                raise logica.ErroEntrada("O corte do vídeo demorou demais. Tente um trecho menor.") from None
            except subprocess.CalledProcessError:
                corte.unlink(missing_ok=True)
                raise logica.ErroEntrada("Não deu para cortar este vídeo. Tente outro arquivo MP4.") from None
        duracao = duracao_midia(corte) or segundos
        url = self.cliente.subir_arquivo(corte, "video/mp4")
        return {"url": url, "duracao": duracao, "inicio": round(inicio, 2), "duracao_original": duracao_original}

    def cortar(self, dados: dict) -> dict:
        """Troca o trecho usado de um vídeo já enviado (corta de novo a partir do original guardado no PC)."""
        nome = str(dados.get("id_local") or "")
        original = PASTA_ENTRADAS / nome
        if not re.fullmatch(r"[0-9a-f]{12}\.mp4", nome) or not original.exists():
            raise logica.ErroEntrada("Vídeo não encontrado. Envie de novo.")
        duracao_original = duracao_midia(original)
        if not duracao_original or not shutil.which("ffmpeg"):
            raise logica.ErroEntrada("Não deu para medir ou cortar este vídeo (ffmpeg).")
        try:
            inicio = float(dados.get("inicio") or 0)
            segundos = float(dados.get("segundos") or self.config.segundos_video)
        except (TypeError, ValueError):
            raise logica.ErroEntrada("Trecho inválido.") from None
        if not 0 <= inicio < duracao_original:
            raise logica.ErroEntrada(f"O início precisa ficar entre 0 e {int(duracao_original)} segundos.")
        maximo = logica.trecho_max(dados.get("modo"))
        if not 1 <= segundos <= maximo:
            motivo = ("o máximo do Genjutsu Normal" if maximo > logica.TRECHO_MAX_SEGUNDOS
                      else "o Genjutsu Light só usa 15 s, e cada segundo a mais é cobrado")
            raise logica.ErroEntrada(f"O trecho pode ter de 1 a {maximo} segundos ({motivo}).")
        return {**self._cortar_e_subir(original, inicio, segundos, duracao_original), "id_local": nome}


class Servidor(ThreadingHTTPServer):
    # No Windows, reaproveitar a porta deixava duas CENAs abertas juntas, com a antiga respondendo.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):  # só existe no Windows
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    estudio: Estudio
    server_version = "CENA/1.0"

    def log_message(self, formato, *args):  # silencioso: não imprime links nem nomes de arquivo
        pass

    def _host_ok(self) -> bool:
        # Só atende pelo próprio endereço local (protege contra sites tentando usar a CENA por trás).
        porta = self.server.server_address[1]
        return self.headers.get("Host", "") in (f"localhost:{porta}", f"127.0.0.1:{porta}")

    def _origem_ok(self) -> bool:
        porta = self.server.server_address[1]
        origem = self.headers.get("Origin")
        return (self._host_ok() and self.headers.get("X-Cena") == "1"
                and origem in (None, f"http://localhost:{porta}", f"http://127.0.0.1:{porta}"))

    def do_GET(self):
        if not self._host_ok():
            return self._json(403, {"erro": "Acesso negado."})
        caminho = unquote(urlparse(self.path).path)
        if caminho in ("/", "/index.html"):
            return self._arquivo(PASTA_STATIC / "index.html")
        if caminho in ("/anime", "/anime/"):
            return self._arquivo(PASTA_STATIC / "anime" / "index.html")
        if caminho.startswith("/static/"):
            return self._arquivo_dentro(PASTA_STATIC, caminho[len("/static/"):])
        if caminho.startswith("/saidas/"):
            return self._arquivo_dentro(PASTA_SAIDAS, caminho[len("/saidas/"):])
        if caminho == "/api/estado":
            return self._json(200, self.estudio.estado())
        self._json(404, {"erro": "Não encontrado."})

    def do_POST(self):
        if not self._origem_ok():
            return self._json(403, {"erro": "Acesso negado."})
        # Uma aba de simulação pode continuar aberta depois de trocar o servidor.
        # Verifica antes de gravar arquivos ou contatar a API, inclusive no upload.
        modo = self.headers.get("X-Cena-Simulado")
        if modo is not None and modo != str(self.estudio.cliente.simulado).lower():
            try:
                tamanho = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return self._json(400, {"erro": "Tamanho do pedido inválido."})
            descartar_corpo(self.rfile, tamanho)
            return self._json(409, {"erro": "O modo de geração mudou. Recarregue a página antes de continuar."})
        caminho = urlparse(self.path).path
        rotas = {"/api/tabela": self.estudio.tabela, "/api/estimar": self.estudio.estimar,
                 "/api/gerar": self.estudio.gerar, "/api/cancelar": self.estudio.cancelar,
                 "/api/fatia-base": self.estudio.fatia_base, "/api/cortar": self.estudio.cortar,
                 "/api/saldo": self.estudio.informar_saldo}
        try:
            if caminho == "/api/upload":
                resposta = self.estudio.receber_upload(self.rfile, int(self.headers.get("Content-Length") or 0),
                                                       self.headers.get("Content-Type"),
                                                       unquote(self.headers.get("X-Nome-Arquivo") or "arquivo"))
            elif caminho in rotas:
                resposta = rotas[caminho](self._ler_json())
            else:
                return self._json(404, {"erro": "Não encontrado."})
            self._json(200, resposta)
        except logica.ErroEntrada as erro:
            self._json(400, {"erro": str(erro)})
        except ErroApi as erro:
            print(f"Erro da API ({caminho}): {erro.mensagem}")
            registrar_erro(caminho, erro.mensagem)
            self._json(502, {"erro": erro.mensagem})
        except Exception:  # noqa: BLE001 - mostra o detalhe na janela preta, nunca na tela
            traceback.print_exc()
            registrar_erro(caminho, traceback.format_exc())
            self._json(500, {"erro": "Erro inesperado. Veja a janela preta da CENA para os detalhes."})

    def _ler_json(self) -> dict:
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho > 1_000_000:
            raise logica.ErroEntrada("Pedido grande demais.")
        try:
            corpo = json.loads(self.rfile.read(tamanho).decode("utf-8") if tamanho else "{}")
        except ValueError:
            raise logica.ErroEntrada("Pedido inválido.") from None
        if not isinstance(corpo, dict):
            raise logica.ErroEntrada("Pedido inválido.")
        return corpo

    def _json(self, codigo: int, dados: dict) -> None:
        corpo = json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def _arquivo_dentro(self, base: Path, relativo: str) -> None:
        alvo = (base / relativo).resolve()
        if not alvo.is_relative_to(base.resolve()):
            return self._json(404, {"erro": "Não encontrado."})
        self._arquivo(alvo)

    def _arquivo(self, arquivo: Path) -> None:
        """Entrega arquivos com suporte a Range, para o player de vídeo conseguir avançar e voltar."""
        if not arquivo.is_file():
            return self._json(404, {"erro": "Não encontrado."})
        tamanho = arquivo.stat().st_size
        inicio, fim, parcial = 0, tamanho - 1, False
        faixa = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", "").strip())
        if faixa and (faixa.group(1) or faixa.group(2)):
            if faixa.group(1):
                inicio = int(faixa.group(1))
                if faixa.group(2):
                    fim = min(int(faixa.group(2)), tamanho - 1)
            else:
                inicio = max(0, tamanho - int(faixa.group(2)))
            if inicio >= tamanho or inicio > fim:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{tamanho}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            parcial = True
        self.send_response(206 if parcial else 200)
        self.send_header("Content-Type", TIPOS_DE_ARQUIVO.get(arquivo.suffix.lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(fim - inicio + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        if parcial:
            self.send_header("Content-Range", f"bytes {inicio}-{fim}/{tamanho}")
        self.end_headers()
        try:
            with open(arquivo, "rb") as conteudo:
                conteudo.seek(inicio)
                restante = fim - inicio + 1
                while restante > 0 and (bloco := conteudo.read(min(restante, 256 * 1024))):
                    self.wfile.write(bloco)
                    restante -= len(bloco)
        except ConnectionError:  # o navegador cancelou (normal ao avançar o vídeo)
            pass


def main() -> int:
    global PASTA_DADOS, PASTA_ENTRADAS, PASTA_SAIDAS
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    config = ler_config()
    if "--porta" in sys.argv:
        config.porta = int(sys.argv[sys.argv.index("--porta") + 1])
    chave_ok = "--simulado" not in sys.argv and ":" in config.chave and not config.chave.startswith("key_id")
    if not chave_ok:
        PASTA_DADOS = RAIZ / "dados-simulado"
        PASTA_ENTRADAS = PASTA_DADOS / "entradas"
        PASTA_SAIDAS = RAIZ / "saidas-simulado"
    for pasta in (PASTA_DADOS, PASTA_ENTRADAS, PASTA_SAIDAS):
        pasta.mkdir(parents=True, exist_ok=True)
    cliente = ClienteHiggsfield(config.base_url, config.chave) if chave_ok else ClienteSimulado()
    estudio = Estudio(config, cliente, Banco(PASTA_DADOS / "geracoes.json"))
    endereco = f"http://localhost:{config.porta}"
    if "--anime" in sys.argv:
        endereco += "/anime"
    try:
        servidor = Servidor(("127.0.0.1", config.porta), Handler)
    except OSError:
        if "--simulado" in sys.argv:
            print(f"A porta {config.porta} está ocupada. Feche a outra janela da CENA e tente novamente.")
            return 1
        print("=" * 64)
        print("  A CENA JÁ ESTÁ ABERTA em outra janela preta. Use aquela (abrindo o navegador nela).")
        print("  Se ela estiver estranha, feche TODAS as janelas pretas da CENA e abra o INICIAR.bat de novo.")
        print("=" * 64)
        if "--sem-navegador" not in sys.argv:
            webbrowser.open(endereco)
        return 1
    Handler.estudio = estudio
    estudio.retomar()
    print("=" * 64)
    print(f"  CENA rodando em {endereco}")
    if cliente.simulado:
        print("  MODO SIMULADO: nada é enviado e nada é cobrado.")
    else:
        print("  Chave carregada: as gerações gastam o seu saldo do Higgsfield.")
    print(f"  Teto: {logica.usd(config.teto_video)} por vídeo e {logica.usd(config.teto_dia)} por dia "
          f"(mude no .env.local).")
    print("  Para fechar a CENA, feche esta janela.")
    print("=" * 64)
    if "--sem-navegador" not in sys.argv:
        threading.Timer(1.0, webbrowser.open, args=(endereco,)).start()
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
