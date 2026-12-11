"""Pruebas del control de cobertura con dos revisiones Git y reportes Cobertura."""
import os
import runpy
import subprocess
import tempfile
import unittest
from contextlib import chdir, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as XML


SCRIPT = Path(__file__).resolve().parents[1] / "cobertura-cambios.py"
API = Path("backend/src/Servicio.cs")
WEB = Path("web/src/vista.ts")


class CoberturaCambiosTests(unittest.TestCase):
    def setUp(self):
        directorio = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(chdir(directorio))
        self.git("init", "-q")
        self.git("config", "user.name", "CI")
        self.git("config", "user.email", "ci@example.invalid")
        self.git("commit", "--allow-empty", "-qm", "Base del MR")
        self.enterContext(patch.dict(os.environ, {
            "CI_MERGE_REQUEST_DIFF_BASE_SHA": self.git("rev-parse", "HEAD").strip(),
            "WEB_DIR": "web", "BACKEND_DIR": "backend", "CI_SELECTIVO": "true",
        }))

    def git(self, *args):
        return subprocess.check_output(["git", *args], text=True)

    def cambio(self, ruta, texto):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(texto)
        self.git("add", str(ruta))
        self.git("commit", "-qm", "Cambio del MR")

    def informe(self, ruta, fuente, archivo, hits):
        raiz = XML.Element("coverage")
        XML.SubElement(XML.SubElement(raiz, "sources"), "source").text = fuente
        clase = XML.SubElement(raiz, "class", filename=archivo)
        lineas = XML.SubElement(clase, "lines")
        for numero, veces in hits.items():
            XML.SubElement(lineas, "line", number=str(numero), hits=str(veces))
        destino = Path(ruta)
        destino.parent.mkdir(parents=True, exist_ok=True)
        XML.ElementTree(raiz).write(destino)

    def ejecutar(self):
        salida = StringIO()
        with redirect_stdout(salida):
            runpy.run_path(str(SCRIPT), run_name="__main__")
        return salida.getvalue()

    def test_combina_suites_y_rutas_de_otro_runner(self):
        self.cambio(API, "primera\nsegunda\n")
        self.cambio(WEB, "vista\n")
        for suite, hits in [("unit", {1: 1, 2: 0}), ("integration", {1: 0, 2: 1})]:
            self.informe(f"TestResults/{suite}/coverage.cobertura.xml",
                         "/otro/runner/backend/src", "Servicio.cs", hits)
        self.informe("web/coverage/app/cobertura.xml", "/otro/runner/web", "src/vista.ts", {1: 1})
        self.assertIn("instrumentadas: 3", self.ejecutar())

    def test_linea_modificada_sin_ejecutar(self):
        self.cambio(WEB, "primera\nsegunda\n")
        self.informe("web/coverage/cobertura.xml", "web", "src/vista.ts", {1: 1, 2: 0})
        with self.assertRaisesRegex(SystemExit, r"web/src/vista.ts:2 sin cobertura"):
            self.ejecutar()

    def test_informe_de_otro_archivo_no_acredita_cobertura(self):
        self.cambio(API, "nueva\n")
        self.informe("TestResults/coverage.cobertura.xml", "backend/src", "Otro.cs", {1: 1})
        with self.assertRaisesRegex(SystemExit, "archivo ausente"):
            self.ejecutar()

    def test_falla_si_el_mr_cambia_una_carpeta_desconocida(self):
        self.cambio(Path("desconocida/codigo"), "nuevo\n")
        with self.assertRaisesRegex(SystemExit, "Ruta sin reglas"):
            self.ejecutar()

    def test_solo_lineas_nuevas_de_codigo_productivo(self):
        self.cambio(API, "antigua\nsegunda\n")
        os.environ["CI_MERGE_REQUEST_DIFF_BASE_SHA"] = self.git("rev-parse", "HEAD").strip()
        self.cambio(API, "antigua\nactualizada\n")
        self.cambio(Path("web/src/vista.spec.ts"), "prueba\n")
        self.informe("TestResults/coverage.cobertura.xml", "backend/src", "Servicio.cs", {1: 0, 2: 1})
        self.assertIn("instrumentadas: 1", self.ejecutar())

    def test_eliminar_lineas_no_requiere_informe(self):
        self.cambio(WEB, "primera\nsegunda\n")
        os.environ["CI_MERGE_REQUEST_DIFF_BASE_SHA"] = self.git("rev-parse", "HEAD").strip()
        self.cambio(WEB, "primera\n")
        self.assertIn("instrumentadas: 0", self.ejecutar())

    def test_renombrado_puro_sin_cambios_no_requiere_informe(self):
        origen = Path("dosier_web/src/vista.ts")
        self.cambio(origen, "primera\nsegunda\n")
        os.environ["CI_MERGE_REQUEST_DIFF_BASE_SHA"] = self.git("rev-parse", "HEAD").strip()
        WEB.parent.mkdir(parents=True, exist_ok=True)
        self.git("mv", str(origen), str(WEB))
        self.git("commit", "-qm", "Mover carpeta web")
        self.assertIn("instrumentadas: 0", self.ejecutar())
