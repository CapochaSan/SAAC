from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import require_roles
from app.core.database import get_db_session
from app.domain.entities import UserEntity
from app.domain.enums import RoleName
from app.services.excel_importer import ExcelImporterService

router = APIRouter(prefix="/admin", tags=["Administración e Importación"])


class ExcelImportReportResponse(BaseModel):
    evento_id: int
    evento_nombre: str
    personas_creadas: int
    personas_actualizadas: int
    inscripciones_creadas: int
    inscripciones_actualizadas: int
    fichas_medicas_actualizadas: int
    registros_financieros_cargados: int
    asignaciones_grupos_cargadas: int
    registros_transporte_cargados: int
    errores: List[str]


@router.post(
    "/import-excel",
    response_model=ExcelImportReportResponse,
    status_code=status.HTTP_200_OK,
    summary="Importar masivamente planillas oficiales .xlsx o .csv (solo Admin)",
)
async def import_excel_spreadsheet(
    file: UploadFile = File(
        ..., description="Archivo .xlsx o .csv de planillas oficiales SAAC."
    ),
    evento_id: Optional[int] = Form(
        default=None,
        description="ID del evento destino (opcional; crea/usa 'Campa Ados 2026' si se omite).",
    ),
    session: AsyncSession = Depends(get_db_session),
    current_user: UserEntity = Depends(require_roles(RoleName.ADMIN)),
) -> ExcelImportReportResponse:
    content = await file.read()
    importer = ExcelImporterService(session)
    report = await importer.import_file(
        file_bytes=content,
        filename=file.filename or "planilla.xlsx",
        evento_id=evento_id,
        actor_user_id=current_user.id,
    )
    return ExcelImportReportResponse(**report.to_dict())
