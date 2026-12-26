from fastapi import APIRouter

from app.api.v1 import auth, enrollments, events, persons
from app.api.v1.endpoints import (
    admin_import,
    financial,
    logistics,
    medical,
    schedule,
    subgroups,
    users,
    webhooks,
)

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(admin_import.router)
api_v1_router.include_router(events.router)
api_v1_router.include_router(persons.router)
api_v1_router.include_router(enrollments.router)
api_v1_router.include_router(financial.router)
api_v1_router.include_router(medical.router)
api_v1_router.include_router(webhooks.router)
api_v1_router.include_router(subgroups.router)
api_v1_router.include_router(logistics.router)
api_v1_router.include_router(schedule.router)
