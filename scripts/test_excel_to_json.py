import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from excel_to_json import convert, normalize_row, valid_url
from openpyxl import Workbook


class ConvertPublicationsTests(unittest.TestCase):
    def test_allowlist_stable_ids_and_duplicate_report(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "papers.xlsx"
            book = Workbook()
            sheet = book.active
            sheet.append(
                [
                    "Item",
                    " Título ",
                    "Autores USabana (minimo 5)",
                    "Año",
                    "Fecha del Producto",
                    "Doi",
                    "PURE",
                    "Bonificación",
                    "Ruta aprobación",
                ]
            )
            sheet.append(
                [
                    1,
                    " Salud  pública ",
                    "Autora Uno; Autor Dos",
                    "2024",
                    datetime(2024, 2, 1),
                    "10.1234/public",
                    "validado",
                    "valor administrativo secreto",
                    "ruta interna secreta",
                ]
            )
            sheet.append(
                [
                    2,
                    "Salud pública",
                    None,
                    "2024-2025",
                    None,
                    "10.1234/public",
                    "javascript:alert(1)",
                    "secreto",
                    "interno",
                ]
            )
            sheet.append([3, None, None, 1900, None, None, None, None, None])
            book.save(path)
            book.close()
            records, report = convert(path)
            self.assertEqual(len(records), 3)
            self.assertEqual(records[0]["title"], "Salud pública")
            self.assertEqual(records[0]["authors"], ["Autora Uno", "Autor Dos"])
            self.assertEqual(records[0]["publicationDate"], "2024-02-01")
            self.assertIsNone(records[1]["year"])
            self.assertEqual(records[1]["yearLabel"], "2024-2025")
            self.assertIsNone(records[0]["pureUrl"])
            self.assertIsNone(records[1]["pureUrl"])
            self.assertEqual(len(report["possibleDuplicates"]), 2)
            self.assertIsNone(records[2]["year"])
            public = json.dumps(records)
            for secret in ("Bonificación", "Ruta aprobación", "secreto", "validado", "javascript:"):
                self.assertNotIn(secret, public)
            sheet["B2"] = "Título corregido"
            book.save(path)
            refreshed, _ = convert(path)
            self.assertEqual(records[0]["id"], refreshed[0]["id"])

    def test_ambiguous_fields_are_preserved_without_inventing(self):
        issues = []
        row = normalize_row(
            {
                "title": "Publicación",
                "researchLine": "CUIDADO CRÍTICO - Coordinador",
                "publicationDate": "por confirmar",
                "doi": "pendiente",
                "quartile": "Q1/Q2",
                "authors": None,
                "pmid": "desconocido",
            },
            issues,
        )
        self.assertEqual(row["researchLine"], "Cuidado crítico")
        self.assertEqual(row["quartile"], "Q1/Q2")
        self.assertIsNone(row["doi"])
        self.assertEqual(row["authors"], [])
        self.assertIsNone(row["publicationDate"])
        self.assertEqual(row["originalValues"]["doi"], "pendiente")
        self.assertTrue(issues)

    def test_http_links_only_and_no_embedded_credentials(self):
        for url in (
            "javascript:alert(1)",
            "file:///tmp/test",
            "https://user:pass@example.org",
            "https://",
            "https://exa mple.org",
        ):
            self.assertIsNone(valid_url(url))
        self.assertEqual(valid_url("https://example.org/article"), "https://example.org/article")


if __name__ == "__main__":
    unittest.main()
