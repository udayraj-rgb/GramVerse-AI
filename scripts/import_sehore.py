"""Rebuild the public baseline from the two original ORGI Excel downloads."""
import hashlib
import json
import sys
import zipfile
import re
import xml.etree.ElementTree as ET
from pathlib import Path


def rows(path):
    """Read the pinned workbooks by cell address so blank columns never shift."""
    with zipfile.ZipFile(path) as archive:
        strings = [''.join(si.itertext()) for si in ET.fromstring(archive.read('xl/sharedStrings.xml'))]
        sheet = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
        for row in sheet.find('{*}sheetData'):
            data = {}
            for cell in row.findall('{*}c'):
                value = cell.findtext('{*}v')
                if value is not None:
                    column = re.sub('[0-9]', '', cell.get('r'))
                    data[column] = strings[int(value)] if cell.get('t') == 's' else value
            yield data


SOURCES = [
    ("https://censusindia.gov.in/nada/index.php/catalog/6636/download/9713/DDW_PCA2328_2011_MDDS%20with%20UI.xlsx",
     "67a74022b83b7dadc75db1268b46bc9ffe4ae1ff79257688a10b4bcfc07e99d4"),
    ("https://censusindia.gov.in/nada/index.php/catalog/9743/download/12855/HLPCA-23445-2011_H14_census.xlsx",
     "09aa22aeb1f2cfe9daee5647ec41d3c82de06b75b223229ddc5ae0bf1c883a79"),
]
PLACES = {
    "802316": ("Kothri Kalan", "Kothri (NP)"),
    "483161": ("Amlaha", "Amlaha"),
    "483095": ("Metwada", "Metwara"),
    "483011": ("Bhaunra", "Bhonra"),
    "482989": ("Lasudiya Khas", "Lasudiya Khas"),
}


def extract(pca, hl):
    for path, (url, expected) in zip([pca, hl], SOURCES):
        if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise ValueError(f"Unexpected workbook. Check schema and source before importing {url}")
    population = {r['D']:r for r in rows(pca) if r.get('D') in PLACES and r.get('G') in ('VILLAGE','TOWN')}
    housing = {r['G']:r for r in rows(hl) if r.get('G') in PLACES and r.get('H') == '0000'}
    result = {}
    for code, (key, name) in PLACES.items():
        p, h = population[code], housing[code]
        if not (p['B'] == h['C'] == '445' and p['C'] == h['E'] and p['H'] == h['I'] == name):
            raise ValueError(f"Unmatched area {code}")
        result[key] = dict(code=code, censusName=name, subdistrict=h['F'], residence=h['J'],
                           households=int(p['J']), population=int(p['K']), underSeven=int(p['N']),
                           literate=int(p['W']), tapTreated=float(h['BT']), tapUntreated=float(h['BU']),
                           electricity=float(h['CG']), sanitation=float(h['CM']))
    return result


if __name__ == "__main__":
    output = Path(__file__).resolve().parents[1] / "backend/app/services/sehore2011.json"
    output.write_text(json.dumps(extract(*map(Path, sys.argv[1:])), indent=2) + "\n", encoding="utf8")
