import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.auth import AdminCreateUserRequest, UpdateUserRoleRequest, UserResponse
from app.services.auth_service import admin_create_user, list_users, update_user_role

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=list[UserResponse])
def admin_list_users(
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[UserResponse]:
    return [UserResponse.model_validate(u) for u in list_users(db)]


@router.post("/users", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def admin_provision_user(
    payload: AdminCreateUserRequest,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserResponse:
    user = admin_create_user(db, payload)
    return UserResponse.model_validate(user)


@router.patch("/users/{user_id}/role", response_model=UserResponse)
def admin_update_user_role(
    user_id: uuid.UUID,
    payload: UpdateUserRoleRequest,
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserResponse:
    user = update_user_role(db, user_id, payload)
    return UserResponse.model_validate(user)
