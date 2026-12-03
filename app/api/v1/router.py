from fastapi import APIRouter

from app.api.v1 import auth, enrollments, events, persons

api_v1_router = APIRouter()
api_v1_router.include_router(auth.router)
api_v1_router.include_router(events.router)
api_v1_router.include_router(persons.router)
api_v1_router.include_router(enrollments.router)
