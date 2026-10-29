"""
Payment provider seam.

Payments are NOT live yet. This module defines the interface a real provider
(e.g. Stripe) will implement later, plus a DemoPaymentProvider that makes no
network calls and never takes money. While BILLING_DEMO_MODE is on, every plan
unlocks every feature, so nothing here gates access.

To go live: implement PaymentProvider for the chosen provider, return it from
get_payment_provider(), and turn BILLING_DEMO_MODE off. No other code needs to
change.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.config import settings

VALID_PLANS = ("starter", "growth", "pro", "agency")
VALID_INTERVALS = ("monthly", "annual")


@dataclass
class CheckoutSession:
    """Result of starting a checkout. `url` is where to send the customer."""
    provider: str
    plan: str
    interval: str
    url: str | None
    status: str  # "unavailable" in demo mode
    message: str


class PaymentProvider(ABC):
    """Interface every payment provider must implement."""

    name: str

    @abstractmethod
    def create_checkout_session(
        self, user_id: int, plan: str, interval: str
    ) -> CheckoutSession:
        """Start a checkout for the given user and plan."""

    @abstractmethod
    def cancel_subscription(self, user_id: int) -> bool:
        """Cancel the user's subscription. Returns True if cancelled."""


class DemoPaymentProvider(PaymentProvider):
    """No-op provider used while payments are not live."""

    name = "demo"

    def create_checkout_session(self, user_id: int, plan: str, interval: str) -> CheckoutSession:
        return CheckoutSession(
            provider=self.name,
            plan=plan,
            interval=interval,
            url=None,
            status="unavailable",
            message="Payments coming soon. This is a demo version; no payment is taken.",
        )

    def cancel_subscription(self, user_id: int) -> bool:
        return False


def get_payment_provider() -> PaymentProvider:
    """Return the active provider. Always the demo provider until payments launch."""
    return DemoPaymentProvider()


def billing_config() -> dict:
    """Public billing config consumed by the frontend (demo banner, etc.)."""
    return {
        "demo_mode": settings.BILLING_DEMO_MODE,
        "provider": get_payment_provider().name,
        "all_features_unlocked": settings.BILLING_DEMO_MODE,
        "trial_days": 14,
    }
