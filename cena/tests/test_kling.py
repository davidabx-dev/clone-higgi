"""Contrato dos dois modos de anime e proteção do saldo, inteiramente locais."""
import io
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app  # noqa: E402
import logica  # noqa: E402
from banco import Banco  # noqa: E402
from higgsfield import ClienteHiggsfield, ClienteSimulado, Cotacao, ErroApi  # noqa: E402

TEXTO = {"modo": "kling_texto", "roteiro": "A cinematic scene at sunset"}
IMAGEM = {"modo": "kling_imagem", "imagem_inicial": {"url": "https://example.com/input.jpg"}}
BASE = "kling-video/v4.5-preview/"


class TestPedidoKling(unittest.TestCase):
    def test_exemplo_texto_sem_instrucoes_extras(self):
        pedido = logica.montar_pedido({**TEXTO, "estilo": "anime", "audio": True, "sem_sangue": True})
        self.assertEqual(pedido["path"], BASE + "text-to-video")
        self.assertEqual(pedido["body"], {"draft": False, "duration": 10, "resolution": "1080p",
                                          "prompt": TEXTO["roteiro"], "aspect_ratio": "16:9"})

    def test_exemplo_imagem_sem_prompt_nem_proporcao(self):
        pedido = logica.montar_pedido({**IMAGEM, "roteiro": "  ", "proporcao": "9:16"})
        self.assertEqual(pedido["path"], BASE + "image-to-video")
        self.assertEqual(pedido["body"], {"draft": False, "duration": 10, "resolution": "1080p",
                                          "image_url": "https://example.com/input.jpg"})
        self.assertEqual(dict(pedido["resumo"])["Proporção"], "Da imagem inicial")

    def test_coreografia_opcional_igual_a_previa(self):
        roteiro = "0–1 s — Salto.\n1–3 s — Pouso na chuva."
        pedido = logica.montar_pedido({**IMAGEM, "duracao": 3, "roteiro": roteiro})
        self.assertEqual(pedido["body"]["prompt"], roteiro)
        self.assertEqual(pedido["body"]["duration"], 3)

    def test_manga_nove_planos_vira_um_pedido_com_dois_recortes_e_45_segundos(self):
        roteiro = "\n".join(f"{i * 5}–{(i + 1) * 5} s — Plano {i + 1}. Ação {i + 1}." for i in range(9))
        final = {"url": "https://example.com/ultimo.png"}
        pedido = logica.montar_pedido({**IMAGEM, "duracao": 45, "imagem_final": final, "roteiro": roteiro})
        self.assertEqual(pedido["path"], BASE + "image-to-video")
        self.assertEqual(pedido["body"], {
            "image_url": IMAGEM["imagem_inicial"]["url"], "end_image_url": final["url"],
            "prompt": roteiro, "duration": 45, "draft": False, "resolution": "1080p",
        })
        self.assertEqual(dict(pedido["resumo"])["Arquivos"], "2 imagens · inicial e final")
        self.assertEqual(logica.preco_aproximado(**pedido["preco"]), 8.865)

    def test_recusa_imagens_intermediarias_e_final_invalida(self):
        for mudanca in ({"imagem_final": {}}, {"imagem_final": {"url": "file:///final.png"}},
                        {"imagens": [{"url": "https://example.com/meio.png"}]},
                        {"image_urls": ["https://example.com/meio.png"]}, {"roteiro": "x" * 52001}):
            with self.subTest(campos=list(mudanca)), self.assertRaises(logica.ErroEntrada):
                logica.montar_pedido({**IMAGEM, **mudanca})
        with self.assertRaises(logica.ErroEntrada):
            logica.montar_pedido({**TEXTO, "imagem_final": IMAGEM["imagem_inicial"]})

    def test_rascunho_com_quadro_final_preserva_tempo_e_preco_por_segundo(self):
        entrada = {**IMAGEM, "duracao": 45, "imagem_final": {"url": "https://example.com/fim.webp"},
                   "rascunho": True}
        pedido = logica.montar_pedido(entrada)
        self.assertEqual(pedido["body"], {"image_url": IMAGEM["imagem_inicial"]["url"],
                                         "end_image_url": entrada["imagem_final"]["url"],
                                         "duration": 45, "draft": True})
        self.assertEqual(logica.preco_aproximado(**pedido["preco"]), 2.205)

    def test_rascunho_preserva_duracao_e_formato(self):
        pedido = logica.montar_pedido({**TEXTO, "rascunho": True, "duracao": 45, "proporcao": "9:16"})
        self.assertEqual(pedido["body"], {"draft": True, "duration": 45, "aspect_ratio": "9:16",
                                          "prompt": TEXTO["roteiro"]})
        self.assertEqual(pedido["resolucao"], "480p")
        self.assertEqual(logica.preco_aproximado(**pedido["preco"]), 2.205)

    def test_recusa_entradas_incompletas_e_parametros_invalidos(self):
        for entrada in ({"modo": "kling_texto", "roteiro": " "}, {"modo": "kling_imagem"},
                        {**IMAGEM, "imagem_inicial": {"url": "file:///cena.png"}},
                        {**TEXTO, "duracao": 2}, {**IMAGEM, "duracao": 46}, {**TEXTO, "duracao": 3.5},
                        {**TEXTO, "proporcao": "0:0"}, {**TEXTO, "rascunho": "false"},
                        {**IMAGEM, "resolucao": "720p"}):
            with self.subTest(entrada=entrada), self.assertRaises(logica.ErroEntrada):
                logica.montar_pedido(entrada)


class TestSaldoKling(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.arquivo = Path(pasta.name) / "geracoes.json"
        self.banco = Banco(self.arquivo)
        config = app.Config(chave="", base_url="", teto_video=2, teto_dia=3,
                            segundos_video=5, porta=8799, descontos={"seedance": 0.3})
        self.estudio = app.Estudio(config, ClienteSimulado(), self.banco)

    def test_gasto_antigo_nao_trava_quem_recarregou_no_site(self):
        # 20/12: a pessoa recarregou no site, mas a CENA tirava o histórico de um saldo fixo (sobravam US$ 0,11)
        # e travava tudo. A API não informa o saldo; se faltar dinheiro, o Higgsfield recusa sem cobrar.
        ontem = (datetime.now() - timedelta(days=1)).isoformat(timespec="seconds")
        self.banco.adicionar({"id": "ontem", "criado_em": ontem, "status": "completed", "custo_usd": 16.89})
        self.estudio.config.teto_video, self.estudio.config.teto_dia = 10, 12
        cotacao = self.estudio.estimar(IMAGEM)
        self.assertEqual((cotacao["usd"], cotacao["bloqueado"], cotacao["motivos"]), (1.97, False, []))
        self.assertEqual((cotacao["gasto_hoje"], cotacao["gasto_depois"]), (0, 1.97))
        self.assertNotIn("saldo_estimado", cotacao)
        tabela = self.estudio.tabela(IMAGEM)
        self.assertFalse(tabela["bloqueado"])
        self.assertTrue(all(linha["cabe"] for linha in tabela["precos"]["linhas"]))
        self.assertEqual(tabela["gasto_hoje"], 0)
        with mock.patch.object(app.threading, "Thread"):
            resultado = self.estudio.gerar({**IMAGEM, "usd_confirmado": 1.97})
        self.assertEqual(self.banco.obter(resultado["id"])["status"], "queued")
        estado = self.estudio.estado()
        self.assertEqual(estado["gasto_hoje"], 1.97)
        self.assertNotIn("saldo_estimado", estado)

    def test_saldo_informado_desconta_so_o_que_a_cena_gerou_depois(self):
        # A API não informa o saldo: a pessoa digita o valor do site e a CENA desconta o que gerar depois.
        self.assertIsNone(self.estudio.estado()["saldo"])
        self.banco.adicionar({"id": "antes", "criado_em": "2026-12-20T19:16:16", "status": "completed",
                              "custo_usd": 1.47})
        saldo = self.estudio.informar_saldo({"usd": "US$ 15,91"})["saldo"]
        self.assertEqual((saldo["informado"], saldo["atual"]), (15.91, 15.91))
        depois = (datetime.fromisoformat(saldo["em"]) + timedelta(seconds=1)).isoformat(timespec="seconds")
        self.banco.adicionar({"id": "pronto", "criado_em": depois, "status": "completed", "custo_usd": 1.47})
        self.banco.adicionar({"id": "barrado", "criado_em": depois, "status": "nsfw", "custo_usd": 0,
                              "estimativa_usd": 1.47})
        self.banco.adicionar({"id": "fila", "criado_em": depois, "status": "queued", "estimativa_usd": 0.49})
        self.assertEqual(self.estudio.estado()["saldo"]["atual"], 13.95)
        reaberta = app.Estudio(self.estudio.config, ClienteSimulado(), Banco(self.arquivo))
        self.assertEqual(reaberta.estado()["saldo"]["atual"], 13.95)

    def test_saldo_informado_nao_trava_e_recusa_valor_invalido(self):
        self.estudio.config.teto_video, self.estudio.config.teto_dia = 10, 12
        self.estudio.informar_saldo({"usd": 0.10})
        cotacao = self.estudio.estimar(IMAGEM)
        self.assertEqual((cotacao["bloqueado"], cotacao["saldo"]["atual"]), (False, 0.1))
        for ruim in ("abc", "", None, -1, True, float("nan"), "1e9"):
            with self.subTest(ruim=ruim), self.assertRaises(logica.ErroEntrada):
                self.estudio.informar_saldo({"usd": ruim})
        self.assertEqual(self.estudio.estado()["saldo"]["informado"], 0.1)

    def test_sem_saldo_no_higgsfield_nao_cobra_nem_reserva(self):
        cliente = ClienteHiggsfield("https://exemplo.invalid", "teste:local")
        sem_saldo = ErroApi(403, "Saldo insuficiente no Higgsfield. Adicione fundos no console.")
        cliente._chamar = mock.Mock(side_effect=[{"usd": "1.97"}, sem_saldo])
        self.estudio.cliente = cliente
        self.estudio.config.teto_video, self.estudio.config.teto_dia = 10, 12
        with self.assertRaises(ErroApi) as pego:
            self.estudio.gerar({**IMAGEM, "simulado": False, "usd_confirmado": 1.97})
        self.assertIn("Saldo insuficiente", pego.exception.mensagem)
        [registro] = self.banco.listar()
        self.assertEqual((registro["status"], registro["custo_usd"]), ("erro_envio", 0))
        self.assertEqual(self.estudio.estado()["gasto_hoje"], 0)

    def test_tabela_sem_midia_nao_herda_desconto_e_confere_teto_por_qualidade(self):
        self.estudio.config.teto_video = 1
        for modo in ("kling_imagem", "kling_texto"):
            tabela = self.estudio.tabela({"modo": modo})
            self.assertTrue(tabela["bloqueado"])
            self.assertEqual([(l["resolucao"], l["cena"], l["cabe"]) for l in tabela["precos"]["linhas"]],
                             [("480p", 0.49, True), ("1080p", 1.97, False)])
        with self.assertRaisesRegex(logica.ErroEntrada, "teto"):
            self.estudio.gerar({**IMAGEM, "usd_confirmado": 1.97})
        self.assertEqual(self.banco.listar(), [])

    def test_cotacao_e_envio_usam_o_mesmo_corpo_e_reservam_o_valor_da_api(self):
        cliente = ClienteHiggsfield("https://exemplo.invalid", "teste:local")
        cliente._chamar = mock.Mock(side_effect=[{"usd": "1.894"}, {"request_id": "teste"}])
        self.estudio.cliente = cliente
        with mock.patch.object(app.threading, "Thread"):
            resultado = self.estudio.gerar({**IMAGEM, "simulado": False, "usd_confirmado": 1.894})
        registro = self.banco.obter(resultado["id"])
        estimar, enviar = cliente._chamar.call_args_list
        caminho = BASE + "image-to-video"
        self.assertEqual(estimar.args, ("POST", cliente.base + "/estimate/" + caminho, registro["body"]))
        self.assertEqual(enviar.args, ("POST", cliente.base + "/" + caminho, registro["body"],
                                        {"Idempotency-Key": registro["chave_idempotencia"]}))
        self.assertEqual(self.estudio.estado()["gasto_hoje"], 1.894)

    def test_regra_confere_tarifa_e_bloqueia_se_nao_conseguir_ler(self):
        cliente = mock.Mock(simulado=False)
        self.estudio.cliente = cliente
        cliente.estimar.return_value = Cotacao(regra="480p draft: $0.049; 1080p: $0.210")
        self.assertEqual(self.estudio.estimar({**TEXTO, "rascunho": True})["usd"], 0.49)
        final = self.estudio.estimar(IMAGEM)
        self.assertEqual((final["usd"], final["bloqueado"]), (2.1, True))
        for retorno in (Cotacao(regra="Ver preços."), Cotacao()):
            cliente.estimar.return_value = retorno
            with self.assertRaises(ErroApi):
                self.estudio.gerar({**TEXTO, "usd_confirmado": 1.97})
        cliente.enviar.assert_not_called()

    def test_troca_de_simulado_para_real_bloqueia_antes_de_consultar(self):
        cliente = mock.Mock(simulado=False)
        self.estudio.cliente = cliente
        for acao in (self.estudio.estimar, self.estudio.gerar):
            with self.assertRaisesRegex(logica.ErroEntrada, "modo de geração mudou"):
                acao({**TEXTO, "simulado": True, "usd_confirmado": 1.97})
        self.assertEqual(cliente.mock_calls, [])

    def test_upload_de_aba_simulada_recebe_aviso_sem_gravar_ou_encaminhar(self):
        self.estudio.cliente = mock.Mock(simulado=False)
        pedido = mock.Mock(estudio=self.estudio, path="/api/upload", rfile=io.BytesIO(b"foto"),
                           headers={"X-Cena-Simulado": "true", "Content-Length": "4"})
        pedido._origem_ok.return_value = True
        with mock.patch.object(self.estudio, "receber_upload") as receber:
            app.Handler.do_POST(pedido)
        receber.assert_not_called()
        self.assertEqual(pedido.rfile.read(), b"")  # No Windows, bytes pendentes podem perder o aviso HTTP.
        self.assertEqual(pedido._json.call_args.args[0], 409)
        self.assertEqual(self.estudio.cliente.mock_calls, [])

    def test_sem_confirmacao_valida_ou_com_aumento_nao_envia(self):
        for valor in (None, True, "NaN", float("inf"), -1, 1.969):
            with self.subTest(valor=valor), self.assertRaises(logica.ErroEntrada):
                self.estudio.gerar({**IMAGEM, "usd_confirmado": valor})
        self.assertEqual(self.banco.listar(), [])

    def test_duas_abas_nao_podem_reservar_o_mesmo_saldo(self):
        barreira = threading.Barrier(2, timeout=5)
        estimar = self.estudio.estimar

        def estimar_juntas(entrada):
            cotacao = estimar(entrada)
            barreira.wait()  # As duas abas viram o mesmo saldo antes da reserva.
            return cotacao

        def confirmar(entrada):
            try:
                return self.estudio.gerar({**entrada, "usd_confirmado": 1.97})
            except logica.ErroEntrada as erro:
                self.assertIn("teto por dia", str(erro))
                return None

        self.estudio.estimar = estimar_juntas
        self.estudio.acompanhar = lambda id_: None
        with ThreadPoolExecutor(max_workers=2) as abas:
            resultados = list(abas.map(confirmar, (TEXTO, IMAGEM)))
        self.assertEqual(sum(bool(r) for r in resultados), 1)
        self.assertEqual(self.estudio.estado()["gasto_hoje"], 1.97)
