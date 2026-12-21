"""Guarda as gerações e os gastos num arquivo JSON dentro da pasta dados/."""
from __future__ import annotations

import json
import threading
from datetime import datetime
from pathlib import Path

# Em andamento ou sem resposta: conta o valor reservado, para nunca estourar o limite sem querer.
RESERVADOS = {"enviando", "queued", "in_progress", "sem_resposta"}


def agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def valor_cobrado(registro: dict) -> float:
    """Concluída conta o custo; em andamento, o valor reservado; o resto não foi cobrado."""
    if registro["status"] == "completed":
        return registro.get("custo_usd") or 0
    if registro["status"] in RESERVADOS:
        return registro.get("estimativa_usd") or 0
    return 0


class Banco:
    def __init__(self, arquivo: Path):
        self._arquivo = arquivo
        self._trava = threading.Lock()
        self._registros: list[dict] = []
        if arquivo.exists():
            self._registros = json.loads(arquivo.read_text(encoding="utf-8"))

    def _salvar(self) -> None:
        temporario = self._arquivo.with_name(self._arquivo.name + ".tmp")
        temporario.write_text(json.dumps(self._registros, ensure_ascii=False, indent=2), encoding="utf-8")
        temporario.replace(self._arquivo)

    def listar(self) -> list[dict]:
        with self._trava:
            return [dict(r) for r in self._registros]

    def obter(self, id_: str) -> dict | None:
        with self._trava:
            return next((dict(r) for r in self._registros if r["id"] == id_), None)

    def adicionar(self, registro: dict) -> None:
        with self._trava:
            self._registros.append(registro)
            self._salvar()

    def atualizar(self, id_: str, **campos) -> dict | None:
        with self._trava:
            for registro in self._registros:
                if registro["id"] == id_:
                    registro.update(campos, atualizado_em=agora())
                    self._salvar()
                    return dict(registro)
        return None

    def gasto_por_dia(self) -> dict[str, float]:
        """Concluídas contam o custo; em andamento contam o valor reservado; o resto não foi cobrado."""
        dias: dict[str, float] = {}
        with self._trava:
            for r in self._registros:
                if r["status"] == "completed":
                    valor = r.get("custo_usd") or 0
                elif r["status"] in RESERVADOS:
                    valor = r.get("estimativa_usd") or 0
                else:
                    continue
                dia = r["criado_em"][:10]
                dias[dia] = dias.get(dia, 0.0) + valor
        return dias

    def gasto_desde(self, instante: str) -> float:
        """O que a CENA gerou depois do instante, com a mesma regra do gasto por dia."""
        with self._trava:
            return sum(valor_cobrado(r) for r in self._registros if r["criado_em"] > instante)

    # O Higgsfield não informa o saldo pela API: guarda o valor que a pessoa viu no site e quando.
    def saldo_informado(self) -> dict | None:
        try:
            dados = json.loads(self._arquivo.with_name("saldo.json").read_text(encoding="utf-8"))
            return {"usd": float(dados["usd"]), "em": str(dados["em"])}
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def informar_saldo(self, usd: float) -> dict:
        dados = {"usd": usd, "em": agora()}
        arquivo = self._arquivo.with_name("saldo.json")
        temporario = arquivo.with_name("saldo.json.tmp")
        with self._trava:
            temporario.write_text(json.dumps(dados), encoding="utf-8")
            temporario.replace(arquivo)
        return dados
