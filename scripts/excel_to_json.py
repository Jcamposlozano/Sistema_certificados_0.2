"""Convert public publication metadata from Papers.xlsx, with an explicit field allowlist."""

import argparse
import hashlib
import json
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from urllib.parse import unquote, urlsplit
from uuid import NAMESPACE_URL, uuid5

from openpyxl import load_workbook

# Unrecognized columns never enter the public document or the row-level report.
COLUMNS = {
    "item": "sourceId",
    "linea de investigacion": "researchLine",
    "proyecto": "project",
    "fecha del producto": "publicationDate",
    "pmid": "pmid",
    "titulo": "title",
    "ano": "year",
    "autores usabana (minimo 5)": "authors",
    "revista": "journal",
    "doi": "doi",
    "link de articulo": "articleUrl",
    "scopus - q quartil": "quartile",
    "type": "publicationType",
    "issn": "issn",
    "pure": "pureUrl",
}
EMPTY = {"", "n/d", "n/a", "na", "nan", "none", "-", "no disponible"}


def clean(value):
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    text = " ".join(str(value).split())
    return None if text.casefold() in EMPTY else text


def key(value):
    return "".join(
        c
        for c in unicodedata.normalize("NFD", clean(value) or "").casefold()
        if not unicodedata.combining(c)
    )


def valid_url(value):
    if not value or any(c.isspace() for c in value):
        return None
    try:
        parsed = urlsplit(value)
        if (
            parsed.scheme.lower() in {"http", "https"}
            and parsed.hostname
            and not (parsed.username or parsed.password)
        ):
            return value
    except ValueError:
        pass
    return None


def normalized_doi(value):
    if not value:
        return None
    value = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", value, flags=re.I)
    value = unquote(value)
    # Remove a full stop only when the Excel explicitly included a citation prefix.
    if re.fullmatch(r"10\.\d{4,9}/\S+", value, flags=re.I):
        return value
    return None


def normalize_row(raw, issues):
    original = {}

    def issue(field, reason):
        issues.append({"field": field, "reason": reason})
        if raw.get(field) is not None:
            original[field] = clean(raw[field])

    title = clean(raw.get("title")) or ""
    if not title:
        issue("title", "Título ausente")
    date_value = raw.get("publicationDate")
    iso_date = None
    if isinstance(date_value, (date, datetime)):
        iso_date = (
            date_value.date().isoformat()
            if isinstance(date_value, datetime)
            else date_value.isoformat()
        )
    elif clean(date_value):
        for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%y"):
            try:
                iso_date = datetime.strptime(clean(date_value), fmt).date().isoformat()
                break
            except ValueError:
                continue
        if iso_date is None:
            issue("publicationDate", "Fecha sin normalización segura")
    label = clean(raw.get("year"))
    year = None
    if label and re.fullmatch(r"(19|20)\d{2}", label):
        year = int(label)
        if year == 1900 and not title and iso_date is None:
            year = None
            issue("year", "Posible resultado de fórmula para una fila sin fecha")
            label = None
    elif label:
        issue("year", "Año ambiguo o rango; excluido del gráfico anual")
    elif iso_date:
        year, label = int(iso_date[:4]), iso_date[:4]
    if year is not None and iso_date and year != int(iso_date[:4]):
        issue("publicationDate", "El año declarado y el de la fecha difieren; se conservan ambos")

    line = clean(raw.get("researchLine"))
    if line:
        # Only these explicit labels are consolidated. No inferred research assignment.
        category = line.split(" - ", 1)[0]
        labels = {
            "enfermedades infecciosas": "Enfermedades infecciosas",
            "cuidado critico": "Cuidado crítico",
        }
        line = labels.get(key(category), line)
    authors = str(raw.get("authors") or "")
    authors = list(dict.fromkeys(clean(s) for s in re.split(r";|\n|,\s*", authors) if clean(s)))
    quartile = clean(raw.get("quartile"))
    if quartile:
        candidate = quartile.upper().replace(" ", "")
        if re.fullmatch(r"Q[1-4]", candidate):
            quartile = candidate
        else:
            issue("quartile", "Cuartil compuesto o no estándar conservado")

    doi_raw = clean(raw.get("doi"))
    doi = normalized_doi(doi_raw)
    if doi_raw and not doi:
        issue("doi", "DOI sin sintaxis válida")
    if doi and doi.endswith(".") and re.match(r"doi:", doi_raw, re.I):
        doi = doi[:-1]
    pmid = clean(raw.get("pmid"))
    if pmid and not re.fullmatch(r"[1-9]\d{0,9}", pmid):
        issue("pmid", "PMID sin sintaxis válida")
        pmid = None
    urls = {}
    for field in ("articleUrl", "pureUrl"):
        value = clean(raw.get(field))
        urls[field] = valid_url(value)
        if value and not urls[field]:
            issue(field, "Valor sin URL HTTP(S) válida; no se publica como enlace")
    return {
        "title": title,
        "year": year,
        "yearLabel": label,
        "publicationDate": iso_date,
        "researchLine": line,
        "project": clean(raw.get("project")),
        "authors": authors,
        "journal": clean(raw.get("journal")),
        "quartile": quartile,
        "publicationType": clean(raw.get("publicationType")),
        "doi": doi,
        "pmid": pmid,
        "issn": clean(raw.get("issn")),
        **urls,
        # Preserve only bibliographic ambiguity, never administrative PURE flags.
        "originalValues": {k: v for k, v in original.items() if k != "pureUrl"},
    }


def convert(path):
    records, row_report = [], []
    duplicates = {field: defaultdict(list) for field in ("doi", "pmid", "title")}
    identities = set()
    sheets = []
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet in book:
            rows = sheet.iter_rows(values_only=True)
            headers = list(next(rows, ()))
            columns = {}
            for index, heading in enumerate(headers):
                normalized = key(heading)
                if normalized in COLUMNS:
                    field = COLUMNS[normalized]
                    if field in columns.values():
                        raise ValueError(f"Columna pública repetida en {sheet.title}: {field}")
                    columns[index] = field
            if "title" not in columns.values():
                raise ValueError(f"Hoja sin encabezado Titulo reconocido: {sheet.title}")
            count = 0
            for number, cells in enumerate(rows, 2):
                if all(value is None for value in cells):
                    continue
                raw = {field: cells[index] for index, field in columns.items()}
                issues = []
                record = normalize_row(raw, issues)
                source_id = clean(raw.get("sourceId"))
                identity = source_id or record["doi"] or record["pmid"] or record["title"]
                if not identity:
                    identity = f"fila-{number}"
                    issues.append({"field": "id", "reason": "Sin clave de origen; se usó la fila"})
                stable = f"ucts-publications:{sheet.title}:{identity}"
                if stable in identities:
                    issues.append(
                        {"field": "id", "reason": "Clave de origen repetida; se conserva la fila"}
                    )
                    stable += f":fila-{number}"
                identities.add(stable)
                record = {"id": str(uuid5(NAMESPACE_URL, stable)), **record}
                records.append(record)
                count += 1
                for field in duplicates:
                    if record[field]:
                        duplicates[field][key(record[field])].append(
                            {"sheet": sheet.title, "row": number}
                        )
                if issues:
                    row_report.append(
                        {"sheet": sheet.title, "row": number, "id": record["id"], "issues": issues}
                    )
            sheets.append(
                {
                    "sheet": sheet.title,
                    "rows": count,
                    "publicColumns": list(columns.values()),
                    "excludedColumnCount": len(headers) - len(columns),
                }
            )
    finally:
        book.close()
    report = {
        "sourceFile": path.name,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "sheets": sheets,
        "publicRecords": len(records),
        "rowsWithIssues": len(row_report),
        "rows": row_report,
        "possibleDuplicates": [
            {"field": field, "rows": rows}
            for field, groups in duplicates.items()
            for rows in groups.values()
            if len(rows) > 1
        ],
    }
    return records, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    records, report = convert(args.input)
    report_path = args.report or args.output.with_name("papers-quality.json")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Publicaciones: {len(records)}. Filas con incidencias: {report['rowsWithIssues']}.")
    print(f"Grupos de posibles duplicados: {len(report['possibleDuplicates'])}.")


if __name__ == "__main__":
    main()
