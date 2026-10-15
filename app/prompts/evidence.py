"""Evidence vault + claim verification prompts (versioned)."""

EVIDENCE_EXTRACT_VERSION = "evidence_extract_v1"
CLAIM_EXTRACT_VERSION = "claim_extract_v1"
CLAIM_MATCH_VERSION = "claim_match_v1"
CLAIM_REWRITE_VERSION = "claim_rewrite_v1"


def build_evidence_extract(raw_text: str, filename: str) -> str:
    return (
        "You are extracting structured fields from a product compliance document. "
        "The document is: " + repr(filename) + "\n\n"
        "TEXT EXTRACTED FROM DOCUMENT:\n" + raw_text[:4000] + "\n\n"
        "Extract the following fields. If a field is not present, use null.\n"
        "Return ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "doc_type": "certificate|test_report|declaration_of_conformity|safety_report|specification|other",\n'
        '  "standard": "e.g. EN 71-1:2014, BS 8888, ISO 9001 — or null",\n'
        '  "issuer": "name of the issuing body or test lab — or null",\n'
        '  "issued_on": "YYYY-MM-DD — or null",\n'
        '  "expires_on": "YYYY-MM-DD — or null (omit if no expiry stated)",\n'
        '  "scope": "which products, models or categories are covered — or null",\n'
        '  "claim_types_supported": ["certification","safety","environmental","health_or_cosmetic_effect","material","age_suitability","performance"]\n'
        "  (include only types this document actually evidences)\n"
        "}\n"
        "No markdown, no commentary, JSON only."
    )


def build_claim_extract(title: str, bullets: list, description: str) -> str:
    bullets_text = "\n".join(f"- {b}" for b in bullets)
    return (
        "You are extracting every atomic factual claim from a product listing. "
        "An atomic claim is a single, verifiable statement (not a general phrase). "
        "Include only claims that could potentially be verified against evidence.\n\n"
        f"TITLE: {title}\n\nBULLETS:\n{bullets_text}\n\nDESCRIPTION:\n{description}\n\n"
        "Claim types: certification, safety, age_suitability, material, environmental, "
        "health_or_cosmetic_effect, performance, comparative.\n"
        "Risk types (extra scrutiny needed): certification, safety, "
        "health_or_cosmetic_effect, environmental.\n\n"
        "Return ONLY a JSON array:\n"
        '[{"section":"title|bullets|description","text":"verbatim claim","claim_type":"...",'
        '"risk":true|false}]\n'
        "No markdown, no commentary, JSON only."
    )


def build_claim_match(claim_text: str, claim_type: str, evidence_scope: str,
                      evidence_standard: str, evidence_doc_type: str) -> str:
    return (
        "You are checking whether a piece of evidence supports a product claim.\n\n"
        f"CLAIM: {claim_text}\n"
        f"CLAIM TYPE: {claim_type}\n\n"
        f"EVIDENCE DOC TYPE: {evidence_doc_type}\n"
        f"STANDARD: {evidence_standard or 'not stated'}\n"
        f"SCOPE: {evidence_scope or 'not stated'}\n\n"
        "Does this evidence support the claim?\n"
        "Return ONLY JSON: "
        '{"supports":"yes|no|partial","reason":"one short sentence explaining why"}\n'
        "yes = evidence clearly and directly supports the claim.\n"
        "partial = evidence is related but does not fully cover this specific claim.\n"
        "no = evidence does not support this claim.\n"
        "No markdown, no commentary, JSON only."
    )


def build_claim_rewrite(claim_text: str, claim_type: str, section: str) -> str:
    return (
        "A product listing contains a claim that cannot be verified against the "
        "seller's evidence. Rewrite it as a safe, accurate alternative that makes "
        "no unverifiable assertion. Keep the same general meaning where possible.\n\n"
        f"SECTION: {section}\n"
        f"CLAIM TYPE: {claim_type}\n"
        f"ORIGINAL CLAIM: {claim_text}\n\n"
        "Write a single replacement phrase or sentence. "
        "Do not invent certifications or regulatory claims. "
        "Return only the rewritten text, no explanation."
    )
