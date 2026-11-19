"""Ejecuta una consulta T-SQL contra el SQL analytics endpoint del Lakehouse (identidad de Azure CLI).

Uso: python infra/sql.py "SELECT TOP 5 * FROM dbo.dim_producto" [--key demo]
Lee .local/state.json (generado por infra/workspace.ps1). Requiere pyodbc y ODBC Driver 18.
"""
import json
import struct
import subprocess
import sys
from pathlib import Path

import pyodbc

root = Path(__file__).resolve().parent.parent
state = json.loads((root / ".local" / "state.json").read_text(encoding="utf-8-sig"))
args = sys.argv[1:]
if "--key" in args:
    clave = args[args.index("--key") + 1]
    del args[args.index("--key"): args.index("--key") + 2]
    state = {"workspaceId": state["workspaceId"], **state[clave]}

tok = subprocess.run("az account get-access-token --resource https://database.windows.net/ --query accessToken -o tsv",
                     shell=True, capture_output=True, text=True).stdout.strip()
raw = tok.encode("utf-16-le")
token_struct = struct.pack(f"<I{len(raw)}s", len(raw), raw)

conn = None
last_error = None
for database in (state.get("lakehouseName"), state["lakehouseId"]):
    if not database:
        continue
    try:
        conn = pyodbc.connect(
            f"Driver={{ODBC Driver 18 for SQL Server}};Server={state['sqlServer']};Database={database};Encrypt=yes;TrustServerCertificate=no;",
            attrs_before={1256: token_struct},  # SQL_COPT_SS_ACCESS_TOKEN
        )
        break
    except pyodbc.Error as e:
        last_error = e
if conn is None:
    raise last_error
cur = conn.cursor()
cur.execute(args[0])
if cur.description:
    cols = [d[0] for d in cur.description]
    print(" | ".join(cols))
    for row in cur.fetchmany(int(args[1]) if len(args) > 1 else 50):
        print(" | ".join("" if v is None else str(v) for v in row))
