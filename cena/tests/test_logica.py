import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import logica  # noqa: E402
from logica import ErroEntrada  # noqa: E402

IMG = {"url": "https://cdn.exemplo/rosto.jpg"}
VID = {"url": "https://cdn.exemplo/luta.mp4", "duracao": 8.0}


class TestPrecos(unittest.TestCase):
    """Os valores batem com os 'roughly $X per second' da documentação e com o print de preços da conta."""

    def test_seedance_sem_video_de_entrada(self):
        self.assertAlmostEqual(logica.preco_aproximado("imagem", "480p", 5), 0.2056 * 5, places=2)
        self.assertAlmostEqual(logica.preco_aproximado("imagem", "720p", 15), 0.4622 * 15, places=2)
        self.assertAlmostEqual(logica.preco_aproximado("texto", "1080p", 10), 1.1372 * 10, places=2)

    def test_desconto_da_conta(self):
        # Print da conta: Seedance 2.5 "from $0.144/s" (30% off) e Genjutsu "from $0.159/s" (50% off).
        self.assertAlmostEqual(logica.usd_por_segundo("imagem", "480p", desconto=0.30), 0.144, places=3)
        self.assertAlmostEqual(logica.usd_por_segundo("genjutsu", "480p", desconto=0.50), 0.159, places=3)
        self.assertAlmostEqual(logica.preco_aproximado("imagem", "480p", 5, desconto=0.30), 0.72, places=2)

    def test_video_de_entrada_conta_os_segundos_e_tem_desconto(self):
        # 8 s de referência + 15 s gerados, a 0,6x: (8 + 15) × 0,2773 ≈ 6,38
        self.assertAlmostEqual(logica.preco_aproximado("referencias", "720p", 15, 8.0, True), 23 * 0.2773, places=2)

    def test_o_caso_dos_20_dolares(self):
        # O que apareceu na tela: Genjutsu 720p com vídeo de 30,7 s, sem desconto = 30 × 0,681.
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "720p", None, 30.7), 20.43, places=2)
        # O mesmo vídeo cortado em 5 s, no Genjutsu Light 480p com 15% de desconto: 5 s gerados + 5 s de entrada.
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu_light", "480p", None, 5.0, desconto=0.15), 0.425, places=4)

    def test_genjutsu_por_segundo_arredondado_para_cima(self):
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "480p", None, 8.2), 9 * 0.318, places=4)
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "720p", None, 45), 30 * 0.681, places=4)
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "480p", None, 2), 4 * 0.318, places=4)  # mínimo 4 s
        self.assertIsNone(logica.preco_aproximado("genjutsu", "720p", None, 0))

    def test_genjutsu_light_usa_no_maximo_15_segundos(self):
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu_light", "720p", None, 40), (15 + 15) * 0.10, places=4)
        p = logica.parametros_preco({"modo": "genjutsu_light", "resolucao": "480p", "video_base": {"url": "x", "duracao": 40}})
        self.assertEqual(p["duracao"], 15)

    def test_genjutsu_light_cobra_o_video_que_entra_e_o_que_sai(self):
        # Documentação do modelo: "Billable seconds = output duration + the sum of input reference video durations".
        p = logica.parametros_preco({"modo": "genjutsu_light", "resolucao": "480p", "video_base": {"url": "x", "duracao": 5.0}})
        self.assertEqual(logica.explicar_cobranca(p, 0.15),
                         "10 s × US$ 0,043/s em 480p (5 s gerados + 5 s do vídeo de movimento; 15% de desconto)")
        # O caso de 29/10: trecho de 15 s em 480p = 30 s cobrados ≈ US$ 1,28, acima do teto de US$ 1,00.
        quinze = logica.preco_aproximado("genjutsu_light", "480p", None, 15.0, desconto=0.15)
        self.assertAlmostEqual(quinze, 1.275, places=4)
        self.assertTrue(logica.avaliar_gasto(quinze, 0, 1, 3)["bloqueado"])
        self.assertFalse(logica.avaliar_gasto(logica.preco_aproximado("genjutsu_light", "480p", None, 11.0, desconto=0.15),
                                              0, 1, 3)["bloqueado"])

    def test_tabela_tem_todas_as_qualidades_e_duracoes(self):
        p = logica.parametros_preco({"modo": "imagem", "resolucao": "720p", "duracao": 15})
        t = logica.tabela_precos(p)
        self.assertEqual([l["resolucao"] for l in t["linhas"]], ["480p", "720p", "1080p"])
        self.assertEqual(t["duracoes"], [5, 10, 15, 30])
        self.assertEqual(t["selecionado"], {"resolucao": "720p", "duracao": 15})

    def test_tabela_genjutsu_segue_o_video(self):
        p = logica.parametros_preco({"modo": "genjutsu", "resolucao": "480p", "video_base": VID})
        self.assertEqual(logica.tabela_precos(p)["duracoes"], [8])

    def test_precos_por_qualidade_continuar_video(self):
        # O print de 18/11: Continuar vídeo, 22 s, 1080p, 30% de desconto = 22 s × US$ 0,478/s ≈ US$ 10,51.
        p = logica.parametros_preco({"modo": "continuar", "resolucao": "1080p", "duracao": 22})
        t = logica.precos_por_qualidade(p, 0.30)
        self.assertEqual(t["segundos"], 22)
        self.assertEqual([l["resolucao"] for l in t["linhas"]], ["480p", "720p", "1080p"])
        mil = t["linhas"][2]
        self.assertAlmostEqual(mil["por_segundo"], 0.478, places=3)
        self.assertAlmostEqual(mil["cena"], logica.preco_aproximado("continuar", "1080p", 22, 0, True, 0.30))
        self.assertGreater(mil["sem_desconto"], mil["cena"])
        self.assertIn("vídeo que vai continuar", t["o_que_conta"])

    def test_precos_por_qualidade_genjutsu_sem_video(self):
        p = logica.parametros_preco({"modo": "genjutsu", "resolucao": "480p"})
        t = logica.precos_por_qualidade(p, 0.5)
        self.assertIsNone(t["segundos"])
        self.assertEqual([l["por_segundo"] for l in t["linhas"]], [0.159, 0.3405, 0.816])
        self.assertTrue(all(l["cena"] is None for l in t["linhas"]))

    def test_precos_por_qualidade_tem_todos_os_modos(self):
        self.assertEqual(set(logica.O_QUE_CONTA), set(logica.MODOS))

    def test_explicacao_da_cobranca(self):
        p = logica.parametros_preco({"modo": "imagem", "resolucao": "480p", "duracao": 5})
        self.assertEqual(logica.explicar_cobranca(p, 0.30), "5 s × US$ 0,144/s em 480p (5 s gerados; 30% de desconto)")


class TestPedido(unittest.TestCase):
    def test_animar_imagem_nao_manda_proporcao(self):
        pedido = logica.montar_pedido({"modo": "imagem", "imagem_inicial": IMG, "duracao": 10,
                                       "resolucao": "720p", "proporcao": "9:16", "roteiro": "kick"})
        self.assertEqual(pedido["path"], "bytedance/seedance-2.5/image-to-video")
        self.assertNotIn("aspect_ratio", pedido["body"])
        self.assertEqual(pedido["body"]["image_url"], IMG["url"])

    def test_padrao_e_480p(self):
        pedido = logica.montar_pedido({"modo": "imagem", "imagem_inicial": IMG})
        self.assertEqual((pedido["body"]["resolution"], pedido["body"]["duration"]), ("480p", 5))

    def test_animar_imagem_sem_imagem_da_erro(self):
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "imagem"})

    def test_rascunho_forca_480p_e_5s(self):
        pedido = logica.montar_pedido({"modo": "texto", "roteiro": "luta", "resolucao": "1080p",
                                       "duracao": 30, "rascunho": True})
        self.assertEqual((pedido["body"]["resolution"], pedido["body"]["duration"]), ("480p", 5))

    def test_referencias_precisa_de_alguma_midia(self):
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "referencias", "roteiro": "luta"})
        pedido = logica.montar_pedido({"modo": "referencias", "imagens": [IMG], "videos": [VID]})
        self.assertEqual(pedido["body"]["video_urls"], [VID["url"]])
        self.assertTrue(pedido["preco"]["tem_video_entrada"])

    def test_continuar_exige_roteiro(self):
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "continuar", "video_base": VID})

    def test_genjutsu_valida_video_e_imagens(self):
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "genjutsu", "video_base": {"url": "x", "duracao": 3}, "imagens": [IMG]})
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "genjutsu", "video_base": VID, "imagens": [IMG] * 9})
        pedido = logica.montar_pedido({"modo": "genjutsu", "video_base": VID, "imagens": [IMG]})
        self.assertEqual(set(pedido["body"]), {"video_url", "image_urls", "resolution"})

    def test_genjutsu_light_usa_o_endpoint_light(self):
        pedido = logica.montar_pedido({"modo": "genjutsu_light", "video_base": {"url": "x", "duracao": 5},
                                       "imagens": [IMG], "roteiro": "kick"})
        self.assertEqual(pedido["path"], "higgsfield/genjutsu-light/motion-transfer/v1.0")
        self.assertEqual(pedido["body"]["prompt"].splitlines()[0], "kick")

    def test_trecho_vai_ate_30_s_so_no_genjutsu_normal(self):
        self.assertEqual(logica.trecho_max("genjutsu"), 30)
        self.assertEqual([logica.trecho_max(m) for m in ("genjutsu_light", "referencias", "continuar", None)],
                         [15, 15, 15, 15])
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "480p", None, 30.0), 9.54, places=4)
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu", "480p", None, 30.0, desconto=0.5), 4.77, places=4)

    def test_genjutsu_light_minimo_4_segundos(self):
        # Console: "Genjutsu Light Motion Transfer · Duration 4s".
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "genjutsu_light", "video_base": {"url": "x", "duracao": 3}, "imagens": [IMG]})
        self.assertAlmostEqual(logica.preco_aproximado("genjutsu_light", "480p", None, 3.0, desconto=0.15),
                               (4 + 3) * 0.0425, places=4)

    def test_duracao_fora_do_limite(self):
        with self.assertRaises(ErroEntrada):
            logica.montar_pedido({"modo": "texto", "roteiro": "x", "duracao": 31})


class TestPromptETetos(unittest.TestCase):
    def test_prompt_junta_estilo_e_sem_sangue(self):
        texto = logica.montar_prompt("0-5s: kick", "anime", True)
        self.assertIn("anime", texto)
        self.assertTrue(texto.endswith("No blood, no gore."))
        self.assertEqual(logica.montar_prompt("   ", "anime"), "")

    def test_dentro_do_teto_passa(self):
        ok = logica.avaliar_gasto(0.72, gasto_hoje=1.0, teto_video=1, teto_dia=3)
        self.assertEqual(ok, {"bloqueado": False, "motivos": []})

    def test_so_os_tetos_bloqueiam_o_saldo_fica_com_o_higgsfield(self):
        # A API não informa o saldo; um saldo calculado pela CENA ficava errado a cada recarga.
        self.assertEqual(logica.avaliar_gasto(9.5, gasto_hoje=2.0, teto_video=10, teto_dia=12),
                         {"bloqueado": False, "motivos": []})

    def test_acima_do_teto_bloqueia_sem_excecao(self):
        caro = logica.avaliar_gasto(20.43, gasto_hoje=0.0, teto_video=1, teto_dia=3)
        self.assertTrue(caro["bloqueado"])
        self.assertEqual(len(caro["motivos"]), 2)
        self.assertTrue(logica.avaliar_gasto(1.01, 0, 1, 3)["bloqueado"])
        self.assertTrue(logica.avaliar_gasto(0.8, 2.5, 1, 3)["bloqueado"])


if __name__ == "__main__":
    unittest.main()
