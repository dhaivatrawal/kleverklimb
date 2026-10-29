"""Pydantic request/response schemas for the KleverKlimb API."""
from __future__ import annotations

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=8)
    full_name: str | None = None
    plan: str | None = None


class LoginRequest(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=1)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str | None = None
    is_admin: bool = False
    plan: str = "growth"


class WorkspaceCreate(BaseModel):
    company_name: str = Field(min_length=1)
    platform: str = Field(min_length=1)
    country: str = "United Kingdom"
    brand_name: str = Field(min_length=1)
    website: str | None = None
    usp: str | None = None
    communication_style: str | None = None
    budget_tier: str | None = None
    target_audience: str | None = None
    category: str | None = None
    keywords: str | None = None
    competitors: str | None = None
    your_unit_price: float | None = None


class WorkspaceOut(BaseModel):
    id: int
    company_name: str
    platform: str
    country: str
    brand_name: str
    website: str | None = None
    usp: str | None = None
    communication_style: str | None = None
    budget_tier: str | None = None
    target_audience: str | None = None
    category: str | None = None
    keywords: str | None = None
    competitors: str | None = None
    your_unit_price: float | None = None


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1)


class ListingGenerate(BaseModel):
    product_name: str | None = None
    marketplace: str | None = None
    whats_special: str = ""
    who_for: str | None = ""
    price: str | None = ""
    vibe: str | None = ""
    brand: str | None = None
    sku: str | None = None
    search_terms: str | None = ""
    safety_certs: str | None = ""
    # Optional result of product-image analysis (from analyze-images endpoint),
    # so generation can personalise copy and tick met compliance requirements.
    image_extraction: dict | None = None
    image_compliance: list[dict] | None = None


class SectionEdit(BaseModel):
    section: str
    before: str = ""
    after: str = ""
    instruction: str | None = None


class SectionRefine(BaseModel):
    section: str
    current_text: str = ""
    instruction: str = Field(min_length=1)


class OutcomeCreate(BaseModel):
    units_sold: int = 0
    views: int = 0
    conversion_rate: float | None = None
    period_label: str | None = None


class AnalysisRequest(BaseModel):
    your_text: str = Field(min_length=1)
    competitor_texts: list[str] | None = None


class CompetitorAdd(BaseModel):
    name: str = Field(min_length=1)
    url: str | None = None
    note: str | None = None


class CompetitorStatus(BaseModel):
    status: str  # kept | removed


class PublishFields(BaseModel):
    """The extra fields a marketplace (Amazon) needs, set before publishing."""
    product_type: str | None = None
    barcode: str | None = None
    barcode_type: str | None = None
    price_gbp: float | None = None
    quantity: int | None = None
    images: list[str] | None = None


class ConnectRequest(BaseModel):
    marketplace: str = "amazon"
    account_label: str | None = None
