"""
Thin wrappers around each AI provider so the rest of the engine can call
`ask("openai", prompt)` without caring about each API's specific format.

Swap in real HTTP calls once you have API keys — the interface below is
already what the rest of the engine expects, so nothing else needs to
change when you move from stub to real calls.
"""
from app.config import settings


class ProviderNotConfigured(RuntimeError):
    """Raised when a provider is called but its API key isn't set."""


def ask_openai(prompt: str, temperature: float = 0.0) -> str:
    if not settings.OPENAI_API_KEY:
        raise ProviderNotConfigured("OPENAI_API_KEY is not set")
    from openai import OpenAI
    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    response = client.chat.completions.create(
        model="gpt-4o-mini",
        temperature=temperature,
        messages=[{"role": "user", "content": prompt}],
    )
    return response.choices[0].message.content


def ask_perplexity(prompt: str, temperature: float = 0.0) -> str:
    if not settings.PERPLEXITY_API_KEY:
        raise ProviderNotConfigured("PERPLEXITY_API_KEY is not set")
    import requests
    resp = requests.post(
        "https://api.perplexity.ai/chat/completions",
        headers={"Authorization": f"Bearer {settings.PERPLEXITY_API_KEY}"},
        json={
            "model": "sonar",
            "temperature": temperature,
            "messages": [{"role": "user", "content": prompt}],
        },
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


def ask_gemini(prompt: str, temperature: float = 0.0, max_retries: int = 3) -> str:
    if not settings.GEMINI_API_KEY:
        raise ProviderNotConfigured("GEMINI_API_KEY is not set")
    import time
    import requests
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
    )

    def _retry_after_seconds(resp) -> float | None:
        """Pull Google's suggested retry delay out of a 429/503 body, if present."""
        try:
            for detail in resp.json().get("error", {}).get("details", []):
                delay = detail.get("retryDelay")  # e.g. "17s"
                if isinstance(delay, str) and delay.endswith("s"):
                    return float(delay[:-1])
        except Exception:
            pass
        return None

    last_exc: Exception | None = None
    for attempt in range(max_retries):
        resp = requests.post(
            url,
            json={"contents": [{"parts": [{"text": prompt}]}],
                  "generationConfig": {"temperature": temperature}},
            timeout=60,
        )
        # 429 (rate limit) and 5xx (transient server issues) are worth retrying;
        # everything else fails fast.
        if resp.status_code == 429 or resp.status_code >= 500:
            kind = "rate-limited (429)" if resp.status_code == 429 else f"server error ({resp.status_code})"
            last_exc = requests.HTTPError(
                f"Gemini {kind} after {attempt + 1}/{max_retries} attempts. "
                "Your API key has likely hit its quota — wait and retry, or "
                "use a key with higher limits.",
                response=resp,
            )
            if attempt < max_retries - 1:
                # Honor the API's suggested delay when given; else exponential backoff.
                wait = _retry_after_seconds(resp) or (2 ** attempt)
                time.sleep(min(wait, 30))  # cap so we never hang too long
                continue
            raise last_exc
        resp.raise_for_status()
        return resp.json()["candidates"][0]["content"]["parts"][0]["text"]

    # Unreachable, but keeps type checkers happy.
    raise last_exc if last_exc else RuntimeError("Gemini call failed")


def ask_anthropic(prompt: str, temperature: float = 0.0, max_retries: int = 3) -> str:
    if not settings.ANTHROPIC_API_KEY:
        raise ProviderNotConfigured("ANTHROPIC_API_KEY is not set")
    import time
    import requests

    last_exc: Exception | None = None
    for attempt in range(max_retries):
        resp = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": settings.ANTHROPIC_MODEL,
                "max_tokens": 1024,
                "temperature": temperature,
                "messages": [{"role": "user", "content": prompt}],
            },
            timeout=60,
        )
        # 429 (rate limit) and 5xx (transient server issues) are worth retrying;
        # everything else fails fast.
        if resp.status_code == 429 or resp.status_code >= 500:
            kind = "rate-limited (429)" if resp.status_code == 429 else f"server error ({resp.status_code})"
            last_exc = requests.HTTPError(
                f"Claude {kind} after {attempt + 1}/{max_retries} attempts.",
                response=resp,
            )
            if attempt < max_retries - 1:
                retry_after = resp.headers.get("retry-after")
                wait = float(retry_after) if retry_after else (2 ** attempt)
                time.sleep(min(wait, 30))
                continue
            raise last_exc
        # Surface Anthropic's own error message (e.g. billing/credit issues,
        # bad model name) instead of a bare "400 Bad Request".
        if not resp.ok:
            try:
                msg = resp.json().get("error", {}).get("message", resp.text[:200])
            except Exception:
                msg = resp.text[:200]
            raise requests.HTTPError(f"Claude {resp.status_code}: {msg}", response=resp)
        # Messages API returns content as a list of blocks; concatenate text blocks.
        blocks = resp.json().get("content", [])
        return "".join(b.get("text", "") for b in blocks if b.get("type") == "text")

    raise last_exc if last_exc else RuntimeError("Claude call failed")


def ask_anthropic_vision(prompt: str, images: list[tuple[str, bytes]],
                         temperature: float = 0.0, max_retries: int = 3) -> str:
    """
    Send one or more images plus a text prompt to Claude's vision model and
    return the text answer. `images` is a list of (media_type, raw_bytes),
    e.g. ("image/jpeg", b"..."). Used to read packaging text, nutrition, and
    hazard/safety warnings off uploaded product photos.
    """
    if not settings.ANTHROPIC_API_KEY:
        raise ProviderNotConfigured("ANTHROPIC_API_KEY is not set")
    import base64
    import time
    import requests

    content: list[dict] = []
    for media_type, data in images[:4]:  # cap at 4 images per request
        content.append({
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": media_type,
                "data": base64.b64encode(data).decode("ascii"),
            },
        })
    content.append({"type": "text", "text": prompt})

    last_exc: Exception | None = None
    for attempt in range(max_retries):
        resp = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": settings.ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": settings.ANTHROPIC_MODEL,
                "max_tokens": 1500,
                "temperature": temperature,
                "messages": [{"role": "user", "content": content}],
            },
            timeout=90,
        )
        if resp.status_code == 429 or resp.status_code >= 500:
            last_exc = requests.HTTPError(
                f"Claude vision transient error {resp.status_code} "
                f"(attempt {attempt + 1}/{max_retries}).",
                response=resp,
            )
            if attempt < max_retries - 1:
                retry_after = resp.headers.get("retry-after")
                wait = float(retry_after) if retry_after else (2 ** attempt)
                time.sleep(min(wait, 30))
                continue
            raise last_exc
        if not resp.ok:
            try:
                msg = resp.json().get("error", {}).get("message", resp.text[:200])
            except Exception:
                msg = resp.text[:200]
            raise requests.HTTPError(f"Claude vision {resp.status_code}: {msg}", response=resp)
        blocks = resp.json().get("content", [])
        return "".join(b.get("text", "") for b in blocks if b.get("type") == "text")

    raise last_exc if last_exc else RuntimeError("Claude vision call failed")


PROVIDERS = {
    "openai": ask_openai,
    "perplexity": ask_perplexity,
    "gemini": ask_gemini,
    "anthropic": ask_anthropic,
}


# Which env var backs each provider — used to detect what's configured.
_PROVIDER_KEYS = {
    "openai": lambda: settings.OPENAI_API_KEY,
    "perplexity": lambda: settings.PERPLEXITY_API_KEY,
    "gemini": lambda: settings.GEMINI_API_KEY,
    "anthropic": lambda: settings.ANTHROPIC_API_KEY,
}


def is_configured(provider: str) -> bool:
    """True if the given provider has an API key set."""
    getter = _PROVIDER_KEYS.get(provider)
    return bool(getter and getter())


def configured_providers() -> list[str]:
    """List of providers that currently have an API key set."""
    return [p for p in PROVIDERS if is_configured(p)]


def default_provider() -> str:
    """
    The provider to use when a caller doesn't specify one. Prefers whatever
    is actually configured, so the engine runs with just one key set.
    """
    available = configured_providers()
    if not available:
        raise ProviderNotConfigured(
            "No AI provider is configured. Set at least one of "
            "OPENAI_API_KEY, PERPLEXITY_API_KEY, GEMINI_API_KEY, or "
            "ANTHROPIC_API_KEY in .env."
        )
    # Prefer the configured DEFAULT_PROVIDER if it's usable, else first available.
    if settings.DEFAULT_PROVIDER in available:
        return settings.DEFAULT_PROVIDER
    return available[0]


def ask(provider: str, prompt: str, temperature: float = 0.0) -> str:
    """Route a prompt to the given provider with the given temperature. Raises if the key is missing."""
    if provider not in PROVIDERS:
        raise ValueError(f"Unknown provider: {provider}")
    return PROVIDERS[provider](prompt, temperature=temperature)
