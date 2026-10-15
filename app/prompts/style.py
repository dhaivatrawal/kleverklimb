"""Style-learning summary prompt (personalisation Layer A), versioned."""

VERSION = "style_v1"


def build(pairs: str) -> str:
    return (
        "A user repeatedly edits AI-generated UK e-commerce listing copy. Each "
        "record shows their instruction (if any) and the before/after text. "
        "From these, summarise their consistent preferences in 3-5 short "
        "imperative rules (tone, length, words/keywords they add or remove, "
        "recurring instructions). Output only the rules, one per line.\n\n" + pairs
    )
