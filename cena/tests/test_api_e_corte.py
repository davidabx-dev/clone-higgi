import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app  # noqa: E402
import logica  # noqa: E402
from banco import Banco  # noqa: E402
from higgsfield import REGRAS_SIMULADAS, ClienteHiggsfield, ClienteSimulado, Cotacao, ErroApi  # noqa: E402

LIGHT = "higgsfield/genjutsu-light/motion-transfer/v1.0"
REGRA_LIGHT = REGRAS_SIMULADAS[LIGHT]  # o texto que a API mandou em 29/10/2026


def cliente_que_responde(resposta):
    """Cliente de verdade, mas sem internet: a "API" devolve sempre esta resposta."""
    cliente = ClienteHiggsfield("https://api.exemplo", "id:segredo")
    cliente._chamar = lambda *args, **kwargs: resposta
    return cliente


class TestEstimativa(unittest.TestCase):
    def test_formato_da_documentacao(self):
        self.assertEqual(cliente_que_responde({"usd": "0.094"}).estimar("modelo", {}), Cotacao(usd=0.094))
        self.assertEqual(cliente_que_responde({"usd": 1.275, "discount": {"percentage": "15"}}).estimar("modelo", {}).usd,
                         1.275)

    def test_genjutsu_responde_so_a_regra(self):
        # 29/10: o /estimate do Genjutsu Light respondeu isto, sem valor em dólar.
        resposta = {"type": "description", "pricing_description": REGRA_LIGHT}
        self.assertEqual(cliente_que_responde(resposta).estimar(LIGHT, {}), Cotacao(regra=REGRA_LIGHT))

    def test_sem_preco_bloqueia_e_mostra_a_resposta(self):
        for resposta in ({}, {"credits": 64}, {"usd": None}, {"usd": "abc"}, {"usd": "nan"}, {"usd": "-1"}, ["usd"],
                         {"type": "description"}, {"type": "description", "pricing_description": ""}):
            with self.subTest(resposta=resposta), self.assertRaises(ErroApi) as pego:
                cliente_que_responde(resposta).estimar("modelo", {})
            self.assertIn("nada foi gerado nem cobrado", pego.exception.mensagem)
        with self.assertRaises(ErroApi) as pego:
            cliente_que_responde({"credits": 64}).estimar("modelo", {})
        self.assertIn('"credits": 64', pego.exception.mensagem)

    def test_links_nao_aparecem_na_mensagem(self):
        with self.assertRaises(ErroApi) as pego:
            cliente_que_responde({"video_url": "https://cdn.exemplo/x.mp4?assinatura=abc"}).estimar("modelo", {})
        self.assertNotIn("cdn.exemplo", pego.exception.mensagem)
        self.assertIn("<link>", pego.exception.mensagem)


class ClienteDeTeste:
    """Faz o papel da API de verdade (simulado = False), sem internet."""
    simulado = False

    def __init__(self, regra=REGRA_LIGHT, envio=None):
        self.regra, self.envio, self.enviados = regra, envio, []

    def estimar(self, path, body):
        return Cotacao(regra=self.regra)

    def enviar(self, path, body, chave):
        self.enviados.append(body)
        return self.envio if self.envio is not None else {"status": "queued", "request_id": "req-1"}


class TestPrecoPelaRegra(unittest.TestCase):
    def setUp(self):
        self.pasta = tempfile.TemporaryDirectory()
        config = app.Config(chave="", base_url="", teto_video=1, teto_dia=3, segundos_video=5,
                            porta=8799, descontos={"genjutsu_light": 0.15, "genjutsu": 0.5, "seedance": 0.3})
        self.banco = Banco(Path(self.pasta.name) / "geracoes.json")
        self.estudio = app.Estudio(config, ClienteDeTeste(), self.banco)

    def tearDown(self):
        self.pasta.cleanup()

    def entrada(self, segundos, resolucao="480p"):
        return {"modo": "genjutsu_light", "resolucao": resolucao, "roteiro": "kick",
                "video_base": {"url": "https://cdn.exemplo/luta.mp4", "duracao": segundos},
                "imagens": [{"url": "https://cdn.exemplo/rosto.png"}]}

    def test_taxa_lida_no_texto_da_api(self):
        self.assertEqual([logica.taxa_na_regra(REGRA_LIGHT, r) for r in logica.RESOLUCOES], [0.05, 0.10, 0.20])
        normal = REGRAS_SIMULADAS["higgsfield/genjutsu/motion-transfer/v1.0"]
        self.assertEqual([logica.taxa_na_regra(normal, r) for r in logica.RESOLUCOES], [0.318, 0.681, 1.632])
        self.assertIsNone(logica.taxa_na_regra("Priced per second.", "480p"))

    def test_o_caso_da_tela_10_segundos(self):
        # O print de 29/10: trecho de 10 s em 480p. Sem desconto 20 s × 0,05 = 1,00 (cabe no teto); com 15%, ≈ 0,85.
        cotacao = self.estudio.estimar(self.entrada(10))
        self.assertEqual((cotacao["fonte"], cotacao["usd"], cotacao["esperado"]), ("regra", 1.0, 0.85))
        self.assertFalse(cotacao["bloqueado"])

    def test_teto_confere_o_preco_sem_desconto(self):
        cotacao = self.estudio.estimar(self.entrada(11))  # 22 s × 0,05 = 1,10 (com desconto seria 0,935)
        self.assertTrue(cotacao["bloqueado"])
        self.assertTrue(any("sem desconto" in m for m in cotacao["motivos"]))
        tela = self.estudio.tabela(self.entrada(11))
        self.assertTrue(tela["bloqueado"])
        self.assertEqual((tela["aproximado"], tela["maximo"]), (0.935, 1.1))

    def test_tabelinha_da_tela_confere_o_teto_como_o_botao(self):
        # 10 s em 480p: 20 s × 0,05 = 1,00 sem desconto, cabe no teto de 1; 720p e 1080p passam.
        precos = self.estudio.tabela(self.entrada(10))["precos"]
        self.assertEqual(precos["segundos"], 20)
        self.assertEqual([l["cabe"] for l in precos["linhas"]], [True, False, False])
        self.assertEqual([l["cena"] for l in precos["linhas"]], [0.85, 1.7, 3.4])
        # 11 s: com desconto daria 0,935, mas o teto confere o preço sem desconto (1,10), então não cabe.
        self.assertFalse(self.estudio.tabela(self.entrada(11))["precos"]["linhas"][0]["cabe"])

    def test_se_a_api_subir_a_taxa_vale_a_da_api(self):
        self.estudio.cliente = ClienteDeTeste(regra=REGRA_LIGHT.replace("480p $0.05", "480p $0.07"))
        self.assertEqual(self.estudio.estimar(self.entrada(5))["usd"], 0.7)

    def test_regra_que_nao_da_para_conferir_bloqueia(self):
        self.estudio.cliente = ClienteDeTeste(regra="New pricing: see console.")
        with self.assertRaises(ErroApi) as pego:
            self.estudio.estimar(self.entrada(5))
        self.assertIn("nada foi gerado nem cobrado", pego.exception.mensagem)

    def test_gerar_reserva_o_preco_sem_desconto(self):
        with mock.patch.object(app.threading, "Thread"):
            resposta = self.estudio.gerar({**self.entrada(10), "usd_confirmado": 1.0})
        registro = self.banco.obter(resposta["id"])
        self.assertEqual((registro["status"], registro["request_id"]), ("queued", "req-1"))
        self.assertEqual((registro["estimativa_usd"], registro["fonte_preco"]), (1.0, "regra"))
        self.assertEqual(sum(self.banco.gasto_por_dia().values()), 1.0)

    def test_genjutsu_normal_de_30_segundos_com_os_tetos_novos(self):
        # 29/10: a pessoa liberou o Normal com 30 s (teto US$ 10 por vídeo e US$ 12 por dia; já tinha US$ 1 no dia).
        self.estudio.config.teto_video, self.estudio.config.teto_dia = 10, 12
        self.banco.adicionar({"id": "antes", "criado_em": app.agora(), "status": "completed", "custo_usd": 1.0})
        self.estudio.cliente = ClienteDeTeste(regra=REGRAS_SIMULADAS["higgsfield/genjutsu/motion-transfer/v1.0"])
        normal = {**self.entrada(30), "modo": "genjutsu"}
        cotacao = self.estudio.estimar(normal)
        self.assertEqual((cotacao["fonte"], cotacao["usd"], cotacao["esperado"]), ("regra", 9.54, 4.77))
        self.assertFalse(cotacao["bloqueado"])
        caro = self.estudio.estimar({**normal, "resolucao": "720p"})  # o "US$ 20,43" continua bloqueado
        self.assertEqual((caro["usd"], caro["bloqueado"]), (20.43, True))

    def test_light_nao_aceita_trecho_maior_que_15_segundos(self):
        with self.assertRaises(logica.ErroEntrada):
            self.estudio.estimar(self.entrada(20))

    def test_envio_sem_numero_da_geracao_avisa_e_reserva(self):
        self.estudio.cliente = ClienteDeTeste(envio={"status": "queued"})
        with self.assertRaises(ErroApi) as pego:
            self.estudio.gerar({**self.entrada(5), "usd_confirmado": 0.5})
        self.assertIn("Confira no console", pego.exception.mensagem)
        registro = self.banco.listar()[0]
        self.assertEqual(registro["status"], "sem_resposta")
        self.assertEqual(sum(self.banco.gasto_por_dia().values()), 0.5)  # fica reservado no gasto do dia


class TestCorte(unittest.TestCase):
    def test_medidas_reduzidas(self):
        self.assertEqual(app.medidas_reduzidas(3840, 2160), (1280, 720))
        self.assertEqual(app.medidas_reduzidas(2160, 3840), (720, 1280))
        self.assertEqual(app.medidas_reduzidas(1280, 720), (1280, 720))
        self.assertEqual(app.medidas_reduzidas(640, 360), (640, 360))
        largura, altura = app.medidas_reduzidas(1918, 1078)
        self.assertEqual((largura % 2, altura % 2), (0, 0))

    def test_comando_da_placa_gira_os_quadros(self):
        with mock.patch.object(app, "medidas_do_video", return_value=(3840, 2160, -90)):
            comando = app.comando_corte_na_placa(Path("v.mp4"), 2.0, 5.0, Path("c.mp4"))
        filtro = comando[comando.index("-vf") + 1]
        self.assertEqual(filtro, "vpp_qsv=w=1280:h=720:format=nv12:transpose=clock")
        self.assertLess(comando.index("-display_rotation"), comando.index("-i"))
        with mock.patch.object(app, "medidas_do_video", return_value=(3840, 2160, 0)):
            comando = app.comando_corte_na_placa(Path("v.mp4"), 0.0, 5.0, Path("c.mp4"))
        self.assertNotIn("-display_rotation", comando)
        with mock.patch.object(app, "medidas_do_video", return_value=(3840, 2160, 45)):
            self.assertIsNone(app.comando_corte_na_placa(Path("v.mp4"), 0.0, 5.0, Path("c.mp4")))

    def test_se_a_placa_falhar_corta_pelo_processador(self):
        chamadas = []

        def falso_ffmpeg(comando, **kwargs):
            chamadas.append(comando)
            if "h264_qsv" in comando:
                raise subprocess.CalledProcessError(1, comando)
            Path(comando[-1]).write_bytes(b"video")
            return subprocess.CompletedProcess(comando, 0)

        with tempfile.TemporaryDirectory() as pasta:
            original = Path(pasta) / "abcdef123456.mp4"
            original.write_bytes(b"original")
            config = app.Config(chave="", base_url="", teto_video=1, teto_dia=3, segundos_video=5,
                                porta=8799)
            estudio = app.Estudio(config, ClienteSimulado(), banco=None)
            with mock.patch.object(app, "PASTA_ENTRADAS", Path(pasta)), \
                    mock.patch.object(app, "medidas_do_video", return_value=(3840, 2160, 0)), \
                    mock.patch.object(app, "duracao_midia", return_value=5.0), \
                    mock.patch.object(app.subprocess, "run", side_effect=falso_ffmpeg), \
                    mock.patch("builtins.print"):
                resposta = estudio._cortar_e_subir(original, 0.0, 5.0, 30.7)
        self.assertEqual(len(chamadas), 2)
        self.assertIn("h264_qsv", chamadas[0])
        self.assertIn("libx264", chamadas[1])
        self.assertEqual(resposta["duracao"], 5.0)
        self.assertTrue(resposta["url"].startswith("https://simulado.local/"))


class TestRegistroDeErros(unittest.TestCase):
    def test_erro_fica_no_arquivo(self):
        with tempfile.TemporaryDirectory() as pasta, mock.patch.object(app, "PASTA_DADOS", Path(pasta)):
            app.registrar_erro("/api/estimar", "KeyError: 'usd'")
            texto = (Path(pasta) / "erros.log").read_text(encoding="utf-8")
        self.assertIn("/api/estimar", texto)
        self.assertIn("KeyError: 'usd'", texto)


if __name__ == "__main__":
    unittest.main()
