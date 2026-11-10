"""Evidence vault + claim verification prompts (versioned)."""

EVIDENCE_EXTRACT_VERSION = "evidence_extract_v1"
CLAIM_EXTRACT_VERSION = "claim_extract_v1"
CLAIM_MATCH_VERSION = "claim_match_v1"
CLAIM_REWRITE_VERSION = "claim_rewrite_v1"


def build_evidence_extract(raw_text: str, filename: str) -> str:
    return (
        "You are extracting structured fields from a product compliance document. "
        "The document is: " + repr(filename) + "\n\n"
        "TEXT EXTRACTED FROM DOCUMENT:\n" + raw_text[:6000] + "\n\n"
        "Extract the following fields. If a field is not present, use null.\n"
        "Return ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "doc_type": "certificate|test_report|declaration_of_conformity|safety_report|specification|other",\n'
        '  "standard": "the primary standard tested, e.g. EN 71-1:2014+A1:2018 — or null",\n'
        '  "issuer": "name of the issuing body or test lab — or null",\n'
        '  "issued_on": "YYYY-MM-DD — or null",\n'
        '  "expires_on": "YYYY-MM-DD — or null (omit if no expiry stated)",\n'
        '  "scope": "concise description: product name/model, materials, and minimum intended age if stated — or null",\n'
        '  "claim_types_supported": []\n'
        "}\n\n"
        "For claim_types_supported include EVERY type this document actually evidences, "
        "choosing only from: certification, safety, age_suitability, material, environmental, "
        "health_or_cosmetic_effect, performance.\n\n"
        "Mapping guidance (use ALL that apply):\n"
        "- safety: any mechanical/physical safety test (sharp edges, flammability, toxicity, "
        "choking hazard, etc.)\n"
        "- age_suitability: include this when the document tests or states a minimum/maximum "
        "age, e.g. EN 71-1 small-parts test for 'under 36 months' means the toy is SAFE FOR "
        "12 months+; stated 'Intended age: 12 months and over' also qualifies\n"
        "- material: when the document tests materials (e.g. EN 71-3 element migration, wood "
        "type stated, paint type stated)\n"
        "- certification: when the document IS a certificate or declaration of conformity, "
        "or the product carries a conformity mark (UKCA, CE, etc.)\n"
        "- performance: when the document confirms a performance property (e.g. load bearing, "
        "waterproofing, durability)\n\n"
        "Example for an EN 71 toy safety test report covering a wooden toy for 12 months+:\n"
        '  "claim_types_supported": ["safety","age_suitability","material","certification"]\n\n'
        "No markdown, no commentary, JSON only."
    )


def build_claim_extract(title: str, bullets: list, description: str) -> str:
    bullets_text = "\n".join(f"- {b}" for b in bullets)
    return (
        "You are extracting atomic factual claims from a product listing. "
        "An atomic claim is a single, verifiable statement — not a vague marketing phrase.\n"
        "Include ONLY claims that could be verified against a test report, certificate, "
        "or other compliance document. Exclude pure opinion, style, or general marketing language.\n\n"
        f"TITLE: {title}\n\nBULLETS:\n{bullets_text}\n\nDESCRIPTION:\n{description}\n\n"
        "Claim types (pick the BEST single fit for each claim):\n"
        "- certification: a conformity mark (UKCA, CE) or compliance standard claimed\n"
        "- safety: a safety property (sharp-edge free, flame resistant, non-toxic, etc.)\n"
        "- age_suitability: a minimum or maximum age stated for the product (e.g. 'Ages 1-3', 'suitable for 12 months+')\n"
        "- material: a material composition claim (e.g. 'made from wood', '100% cotton')\n"
        "- environmental: an eco or sustainability claim ('eco-friendly', 'recycled')\n"
        "- health_or_cosmetic_effect: a claimed health benefit or cosmetic result\n"
        "- performance: a measurable performance property (e.g. 'holds 150kg', 'waterproof')\n"
        "- comparative: a comparison with competitors\n\n"
        "Risk types (block publishing if unsupported): certification, safety, "
        "health_or_cosmetic_effect, environmental.\n\n"
        "Return ONLY a JSON array. Be consistent — extract the same claims every time:\n"
        '[{"section":"title|bullets|description","text":"verbatim claim text","claim_type":"...",'
        '"risk":true|false}]\n'
        "No markdown, no commentary, JSON only."
    )


def build_claim_match(claim_text: str, claim_type: str, evidence_scope: str,
                      evidence_standard: str, evidence_doc_type: str,
                      evidence_text: str = "") -> str:
    evidence_summary = []
    if evidence_doc_type:
        evidence_summary.append(f"Document type: {evidence_doc_type}")
    if evidence_standard:
        evidence_summary.append(f"Standard(s): {evidence_standard}")
    if evidence_scope:
        evidence_summary.append(f"Scope: {evidence_scope}")
    if evidence_text:
        evidence_summary.append(f"Extracted content:\n{evidence_text[:1200]}")
    evidence_block = "\n".join(evidence_summary) if evidence_summary else "No details available"

    return (
        "You are checking whether a piece of compliance evidence supports a product claim.\n\n"
        f"CLAIM: {claim_text}\n"
        f"CLAIM TYPE: {claim_type}\n\n"
        "EVIDENCE:\n"
        + evidence_block
        + "\n\n"
        "Guidance:\n"
        "- 'age_suitability' claims can be supported by a toy safety test that tests the product "
        "for a specific age group (e.g. EN 71-1 small-parts test PASS for 12 months+ directly "
        "supports 'suitable for ages 1-3 years').\n"
        "- 'material' claims can be supported by a test report that states the material tested "
        "(e.g. 'beech wood' in scope or test description).\n"
        "- 'safety' claims require a relevant passed safety test.\n"
        "- 'certification' claims require a certificate or declaration of conformity.\n\n"
        "Does this evidence support the claim?\n"
        "Return ONLY JSON: "
        '{"supports":"yes|no|partial","reason":"one short sentence"}\n'
        "yes = evidence clearly and directly supports this claim.\n"
        "partial = evidence is related but does not fully cover the specific claim.\n"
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
