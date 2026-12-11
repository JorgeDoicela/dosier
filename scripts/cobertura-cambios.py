"""Exige cobertura de cada línea ejecutable añadida o modificada en el MR."""
import os
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree


def git(*args):
    return subprocess.check_output(["git", *args])


def lineas_modificadas(base, ruta):
    diff = git("diff", "--no-renames", "--no-ext-diff", "--unified=0", base, "HEAD", "--", str(ruta))
    numeros = set()
    for inicio, cantidad in re.findall(rb"^@@ -[0-9,]+ \+(\d+)(?:,(\d+))? @@", diff, re.M):
        numeros.update(range(int(inicio), int(inicio) + int(cantidad or 1)))
    return numeros


def leer_informes(informes, rutas, directorio):
    # Los informes de cada proyecto de pruebas pueden cubrir la misma línea.
    # Las rutas absolutas del job productor pueden tener otro prefijo de runner.
    medidas = {}
    for informe in informes:
        raiz = ElementTree.parse(informe)
        fuentes = [Path(f.text) for f in raiz.findall(".//sources/source") if f.text]
        for clase in raiz.iter("class"):
            archivo = Path(clase.attrib["filename"].replace("\\", "/"))
            opciones = [archivo, directorio / archivo, *(fuente / archivo for fuente in fuentes)]
            coincidentes = [r for r in rutas if any(
                opcion == r or str(opcion).endswith("/" + str(r))

                for opcion in opciones)]
            if len(coincidentes) != 1:
                continue
            lineas = medidas.setdefault(coincidentes[0], {})
            for linea in clase.findall("./lines/line"):
                numero = int(linea.attrib["number"])
                lineas[numero] = lineas.get(numero, False) or int(linea.attrib["hits"]) > 0
    return medidas


def main():
    base = os.environ["CI_MERGE_REQUEST_DIFF_BASE_SHA"]
    api = Path(os.environ["BACKEND_DIR"])
    web = Path(os.environ["WEB_DIR"])
    archivos = git("diff", "--no-renames", "--name-only", "-z", base, "HEAD")
    rutas = [Path(os.fsdecode(r)) for r in archivos.split(b"\0") if r]
    conocidas = {api, web, *(Path(d) for d in ("docs", ".gitlab", "deploy", "scripts", "openapi"))}
    if os.environ.get("CI_SELECTIVO") == "true":
        for ruta in rutas:
            if len(ruta.parts) > 1 and not any(ruta.is_relative_to(d) for d in conocidas):
                sys.exit(f"Ruta sin reglas de CI: {ruta}. Amplía las reglas o configura CI_SELECTIVO=false.")

    fuentes_api = [r for r in rutas if r.is_file() and r.is_relative_to(api / "src")
                   and r.suffix == ".cs" and not {"Migraciones", "Migrations"}.intersection(r.parts)]
    fuentes_web = [r for r in rutas if r.is_file() and r.is_relative_to(web / "src")
                   and r.suffix in {".ts", ".tsx", ".js", ".jsx"}
                   and not r.name.endswith((".d.ts", ".spec.ts", ".spec.tsx", ".test.ts", ".test.tsx",
                                            ".spec.js", ".spec.jsx", ".test.js", ".test.jsx"))
                   and not r.is_relative_to(web / "src/app/api-client")]
    fallos = []
    total = 0
    for grupo, directorio, informes in [(fuentes_api, api / "src", Path("TestResults").rglob("coverage.cobertura.xml")),
                            (fuentes_web, web, (web / "coverage").rglob("cobertura*.xml"))]:
        medidas = leer_informes(informes, grupo, directorio) if grupo else {}
        for ruta in grupo:
            nuevas = lineas_modificadas(base, ruta)
            if not nuevas:
                continue
            if ruta not in medidas:
                fallos.append(f"{ruta}: archivo ausente del informe de cobertura")
                continue
            for numero in sorted(nuevas.intersection(medidas[ruta])):
                total += 1
                if not medidas[ruta][numero]:
                    fallos.append(f"{ruta}:{numero} sin cobertura")
    print(f"Líneas modificadas instrumentadas: {total}")
    if fallos:
        sys.exit("\n".join(fallos))


if __name__ == "__main__":
    main()
