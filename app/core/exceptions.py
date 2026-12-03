from __future__ import annotations


class SAACException(Exception):
    """Base exception for all SAAC domain and application errors."""

    def __init__(self, message: str) -> None:
        self.message = message
        super().__init__(message)


class DomainValidationError(SAACException):
    """Raised when a domain invariant or value object validation fails."""


class EntityNotFoundError(SAACException):
    """Raised when a requested entity does not exist."""


class EntityAlreadyExistsError(SAACException):
    """Raised when attempting to create a duplicate entity."""


class BusinessRuleViolationError(SAACException):
    """Raised when a business use-case rule is violated."""


class AuthenticationError(SAACException):
    """Raised when credentials or JWT tokens are invalid."""


class AuthorizationError(SAACException):
    """Raised when an authenticated user lacks the required RBAC role."""
