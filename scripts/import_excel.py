"""Standalone CLI seeder to import official SAAC Excel (.xlsx) or CSV spreadsheets.

Usage:
    python scripts/import_excel.py --file data/campa_ados_2026.xlsx
    python scripts/import_excel.py --file ruta_al_archivo.xlsx --evento-id 1
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

# Allow running directly as `python scripts/import_excel.py` from project root
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.core.database import AsyncSessionLocal, engine  # noqa: E402
from app.services.excel_importer import ExcelImporterService  # noqa: E402


async def run_import(file_path: Path, evento_id: int | None = None) -> None:
    if not file_path.exists():
        print(f"[ERROR] El archivo no existe: {file_path}", file=sys.stderr)
        sys.exit(1)

    content = file_path.read_bytes()
    try:
        async with AsyncSessionLocal() as session:
            try:
                importer = ExcelImporterService(session)
                report = await importer.import_file(
                    file_bytes=content,
                    filename=file_path.name,
                    evento_id=evento_id,
                    progress_callback=lambda msg: print(
                        f"[SAAC Import] {msg}", flush=True
                    ),
                )
                print("[SAAC Import] Confirmando transacción (COMMIT)...", flush=True)
                await session.commit()
                print(json.dumps(report.to_dict(), indent=2, ensure_ascii=False))
            except Exception as exc:
                await session.rollback()
                print(f"[ERROR] Falló la importación: {exc}", file=sys.stderr)
                raise
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Importador masivo de planillas Excel/CSV para SAAC."
    )
    parser.add_argument(
        "--file",
        required=True,
        help="Ruta al archivo .xlsx o .csv con las planillas oficiales.",
    )
    parser.add_argument(
        "--evento-id",
        type=int,
        default=None,
        help="ID del evento destino (opcional; si se omite usa o crea 'Campa Ados 2026').",
    )
    args = parser.parse_args()
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(run_import(Path(args.file), evento_id=args.evento_id))


if __name__ == "__main__":
    main()
