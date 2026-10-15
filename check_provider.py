"""
Quick health check: confirms your configured AI provider(s) actually work.

Tests every provider that has a key set in .env (Gemini, Claude/Anthropic,
OpenAI, Perplexity). Prints a clear PASS/FAIL per provider.

Run:            venv/bin/python check_provider.py
Or one only:    venv/bin/python check_provider.py anthropic

Exits 0 only if every tested provider passes.
"""
import sys

from app.ai_clients import PROVIDERS, ask, configured_providers, default_provider
from app.config import settings

# Human-friendly model label per provider, for the printout.
_MODEL_LABEL = {
    "gemini": lambda: settings.GEMINI_MODEL,
    "anthropic": lambda: settings.ANTHROPIC_MODEL,
    "openai": lambda: "gpt-4o-mini",
    "perplexity": lambda: "sonar",
}


def check_one(provider: str) -> bool:
    model = _MODEL_LABEL.get(provider, lambda: "?")()
    print(f"\n--- {provider} (model: {model}) ---")
    print("Sending a test prompt...")
    try:
        reply = ask(provider, "Reply with exactly: OK")
    except Exception as exc:  # noqa: BLE001 - we want the reason printed
        print(f"FAIL: {provider} call raised: {exc}")
        return False
    print(f"{provider} replied:", repr(reply.strip()))
    print(f"PASS: {provider} is reachable and returning completions.")
    return True


def main() -> int:
    configured = configured_providers()
    print("Configured providers:", configured or "(none)")
    if not configured:
        print("FAIL: no provider configured. Set a key in .env.")
        return 1
    print("Default provider:", default_provider())

    # Allow testing a single named provider via CLI arg.
    if len(sys.argv) > 1:
        target = sys.argv[1]
        if target not in PROVIDERS:
            print(f"Unknown provider '{target}'. Known: {list(PROVIDERS)}")
            return 1
        to_test = [target]
    else:
        to_test = configured

    results = {p: check_one(p) for p in to_test}

    print("\n=== Summary ===")
    for p, ok in results.items():
        print(f"  {p}: {'PASS' if ok else 'FAIL'}")
    return 0 if all(results.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
