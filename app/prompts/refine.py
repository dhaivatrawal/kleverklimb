"""Per-section refine prompt (versioned)."""

VERSION = "refine_v1"

# Format guidance per section, so refines respect expected structure.
SECTION_GUIDE = {
    "title": "a single product title line (no line breaks, keyword-rich)",
    "bullets": "5 concise benefit-led bullet points, one per line, no numbering",
    "description": "2-4 short paragraphs of description prose",
    "keywords": "a comma-separated list of buyer search keywords",
}


def build(section: str, current_text: str, instruction: str, style_prefix: str = "") -> str:
    guide = SECTION_GUIDE.get(section, SECTION_GUIDE["description"])
    return (
        f"{style_prefix}"
        "You are editing one section of a UK e-commerce product listing. "
        "Rewrite ONLY the text below according to the user's instruction. "
        f"Keep the output as {guide}. Use UK spelling and £ pricing. Return only "
        "the rewritten text — no preamble, no quotes, no markdown.\n\n"
        f"USER INSTRUCTION: {instruction}\n\n"
        f"CURRENT {section.upper()}:\n{current_text}"
    )
