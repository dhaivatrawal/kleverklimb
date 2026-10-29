"""Listing generation prompt (versioned)."""

VERSION = "listing_v1"
VERSION_V2 = "listing_v2"
VERSION_V3 = "listing_v3"


def workspace_context(ws) -> str:
    parts = [
        f"Company: {ws.company_name}",
        f"Brand: {ws.brand_name}",
        f"Marketplace/platform: {ws.platform}",
        f"Country: {ws.country} (write for UK buyers, UK spelling, £ pricing)",
        f"Product category: {ws.category or 'unspecified'}",
        f"Communication style: {ws.communication_style or 'clear and benefit-driven'}",
        f"Budget tier: {ws.budget_tier or 'mid'}",
        f"Target audience: {ws.target_audience or 'general UK shoppers'}",
    ]
    if ws.usp:
        parts.append(f"Unique selling point: {ws.usp}")
    if ws.website:
        parts.append(f"Website: {ws.website}")
    if ws.keywords:
        parts.append(f"Seed keywords: {ws.keywords}")
    if ws.competitors:
        parts.append(f"Known competitors: {ws.competitors}")
    return "\n".join(parts)


def build(ws, inputs: dict, style_prefix: str = "", compliance_block: str = "") -> str:
    fields = [
        f"What makes it special: {inputs.get('whats_special', '')}",
        f"Who it's for: {inputs.get('who_for', '')}",
        f"Price positioning: {inputs.get('price', '')}",
        f"Desired vibe/tone: {inputs.get('vibe', '') or ws.communication_style or ''}",
        f"Brand name: {inputs.get('brand', ws.brand_name)}",
        f"SKU / product code: {inputs.get('sku', '')}",
        f"Buyer search terms: {inputs.get('search_terms', '')}",
        f"Safety warnings / certifications: {inputs.get('safety_certs', '')}",
        f"Product name: {inputs.get('product_name', '')}",
    ]
    return (
        f"{style_prefix}"
        "You are an expert UK e-commerce copywriter. Write a complete, honest, "
        "conversion-focused product listing for the marketplace below. Use UK "
        "spelling and £ pricing. Do not invent certifications or claims that "
        "were not provided.\n\n"
        f"{compliance_block}"
        "WORKSPACE CONTEXT:\n"
        f"{workspace_context(ws)}\n\n"
        "PRODUCT INPUTS:\n"
        + "\n".join(fields)
        + "\n\nReturn ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "title": "string, <= 150 chars, keyword-rich",\n'
        '  "bullets": ["5 concise benefit-led bullet strings"],\n'
        '  "description": "2-4 short paragraphs",\n'
        '  "keyword_block": "comma-separated buyer search terms",\n'
        '  "compliance_note": "any UK compliance/labelling reminders relevant '
        'to this product, or an empty string"\n'
        "}\n"
        "No markdown, no commentary, JSON only."
    )


def compliance_rules_block(rules: list[dict] | None) -> str:
    """
    Format checked UK compliance rules into a prompt block. These rules are
    extracted from official UK government guidance and checked against the
    source. They guide the compliance_note and any required on-listing wording —
    but they do NOT license unproven claims (evidence rules still apply).
    """
    if not rules:
        return ""
    lines = []
    for r in rules:
        basis = f" [{r.get('legal_basis')}]" if r.get("legal_basis") else ""
        lines.append(f"- {r.get('rule_text', '').strip()}{basis}")
    return (
        "\nUK COMPLIANCE RULES (based on official UK government guidance, checked "
        "against the source) — keep these in mind. Where relevant to this product, "
        "reflect them in the listing wording and summarise the applicable ones in "
        "compliance_note. Do not contradict them. They do not permit any claim that "
        "lacks confirmed evidence. When you write compliance_note, end it with "
        'exactly: "Based on official UK government guidance. This is not legal '
        'advice. Check the requirements for your own products with your own '
        'solicitor.":\n'
        + "\n".join(lines)
        + "\n"
    )


def build_v2(ws, inputs: dict, style_prefix: str = "",
             evidence_summary: str = "", compliance_block: str = "") -> str:
    """
    listing_v2 — grounded generation. Only state certifications, safety,
    environmental, and health/cosmetic claims that are present in the
    confirmed evidence passed in evidence_summary. Do not invent any.
    All other aspects of the listing are written normally.
    """
    fields = [
        f"What makes it special: {inputs.get('whats_special', '')}",
        f"Who it's for: {inputs.get('who_for', '')}",
        f"Price positioning: {inputs.get('price', '')}",
        f"Desired vibe/tone: {inputs.get('vibe', '') or ws.communication_style or ''}",
        f"Brand name: {inputs.get('brand', ws.brand_name)}",
        f"SKU / product code: {inputs.get('sku', '')}",
        f"Buyer search terms: {inputs.get('search_terms', '')}",
        f"Product name: {inputs.get('product_name', '')}",
    ]
    evidence_block = (
        f"\nCONFIRMED EVIDENCE — you MAY state claims from these documents:\n{evidence_summary}\n"
        if evidence_summary.strip()
        else "\nCONFIRMED EVIDENCE: none uploaded yet. Do NOT state any certifications, "
             "safety, environmental, or health/cosmetic claims.\n"
    )
    return (
        f"{style_prefix}"
        "You are an expert UK e-commerce copywriter. Write a complete, honest, "
        "conversion-focused product listing. Use UK spelling and £ pricing.\n\n"
        "CRITICAL RULE: For certifications, safety claims, environmental claims, "
        "and health or cosmetic claims, you MAY ONLY write what is listed in the "
        "CONFIRMED EVIDENCE block below. Do not invent or imply any claim that "
        "does not appear there. For all other content (materials, features, "
        "benefits, style, price positioning) write normally.\n"
        f"{evidence_block}"
        f"{compliance_block}\n"
        "WORKSPACE CONTEXT:\n"
        f"{workspace_context(ws)}\n\n"
        "PRODUCT INPUTS:\n"
        + "\n".join(fields)
        + "\n\nReturn ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "title": "string, <= 150 chars, keyword-rich",\n'
        '  "bullets": ["5 concise benefit-led bullet strings"],\n'
        '  "description": "2-4 short paragraphs",\n'
        '  "keyword_block": "comma-separated buyer search terms",\n'
        '  "compliance_note": "any UK compliance/labelling reminders relevant '
        'to this product, or an empty string"\n'
        "}\n"
        "No markdown, no commentary, JSON only."
    )



def workspace_context(ws) -> str:
    parts = [
        f"Company: {ws.company_name}",
        f"Brand: {ws.brand_name}",
        f"Marketplace/platform: {ws.platform}",
        f"Country: {ws.country} (write for UK buyers, UK spelling, £ pricing)",
        f"Product category: {ws.category or 'unspecified'}",
        f"Communication style: {ws.communication_style or 'clear and benefit-driven'}",
        f"Budget tier: {ws.budget_tier or 'mid'}",
        f"Target audience: {ws.target_audience or 'general UK shoppers'}",
    ]
    if ws.usp:
        parts.append(f"Unique selling point: {ws.usp}")
    if ws.website:
        parts.append(f"Website: {ws.website}")
    if ws.keywords:
        parts.append(f"Seed keywords: {ws.keywords}")
    if ws.competitors:
        parts.append(f"Known competitors: {ws.competitors}")
    return "\n".join(parts)


def build(ws, inputs: dict, style_prefix: str = "", compliance_block: str = "") -> str:
    fields = [
        f"What makes it special: {inputs.get('whats_special', '')}",
        f"Who it's for: {inputs.get('who_for', '')}",
        f"Price positioning: {inputs.get('price', '')}",
        f"Desired vibe/tone: {inputs.get('vibe', '') or ws.communication_style or ''}",
        f"Brand name: {inputs.get('brand', ws.brand_name)}",
        f"SKU / product code: {inputs.get('sku', '')}",
        f"Buyer search terms: {inputs.get('search_terms', '')}",
        f"Safety warnings / certifications: {inputs.get('safety_certs', '')}",
        f"Product name: {inputs.get('product_name', '')}",
    ]
    return (
        f"{style_prefix}"
        "You are an expert UK e-commerce copywriter. Write a complete, honest, "
        "conversion-focused product listing for the marketplace below. Use UK "
        "spelling and £ pricing. Do not invent certifications or claims that "
        "were not provided.\n\n"
        f"{compliance_block}"
        "WORKSPACE CONTEXT:\n"
        f"{workspace_context(ws)}\n\n"
        "PRODUCT INPUTS:\n"
        + "\n".join(fields)
        + "\n\nReturn ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "title": "string, <= 150 chars, keyword-rich",\n'
        '  "bullets": ["5 concise benefit-led bullet strings"],\n'
        '  "description": "2-4 short paragraphs",\n'
        '  "keyword_block": "comma-separated buyer search terms",\n'
        '  "compliance_note": "any UK compliance/labelling reminders relevant '
        'to this product, or an empty string"\n'
        "}\n"
        "No markdown, no commentary, JSON only."
    )


def build_v3(ws, inputs: dict, style_prefix: str = "",
             evidence_summary: str = "",
             patterns_block: str = "",
             compliance_block: str = "") -> str:
    """
    listing_v3 — grounded + outcome-informed generation.
    Adds a 'What has worked' block derived from cross-marketplace learning,
    alongside the evidence safety constraints of listing_v2.
    """
    fields = [
        f"What makes it special: {inputs.get('whats_special', '')}",
        f"Who it's for: {inputs.get('who_for', '')}",
        f"Price positioning: {inputs.get('price', '')}",
        f"Desired vibe/tone: {inputs.get('vibe', '') or ws.communication_style or ''}",
        f"Brand name: {inputs.get('brand', ws.brand_name)}",
        f"SKU / product code: {inputs.get('sku', '')}",
        f"Buyer search terms: {inputs.get('search_terms', '')}",
        f"Product name: {inputs.get('product_name', '')}",
    ]
    evidence_block = (
        f"\nCONFIRMED EVIDENCE:\n{evidence_summary}\n"
        if evidence_summary.strip()
        else "\nCONFIRMED EVIDENCE: none uploaded. Do NOT state certifications, "
             "safety, environmental, or health/cosmetic claims.\n"
    )
    patterns_section = (
        f"\nWHAT HAS WORKED (from sales data — apply these where relevant):\n{patterns_block}\n"
        if patterns_block.strip()
        else ""
    )
    return (
        f"{style_prefix}"
        "You are an expert UK e-commerce copywriter. Write a complete, honest, "
        "conversion-focused product listing. Use UK spelling and £ pricing.\n\n"
        "CRITICAL RULE: Only state certifications, safety, environmental, and health "
        "or cosmetic claims that appear in the CONFIRMED EVIDENCE block.\n"
        f"{evidence_block}"
        f"{compliance_block}"
        f"{patterns_section}\n"
        "WORKSPACE CONTEXT:\n"
        f"{workspace_context(ws)}\n\n"
        "PRODUCT INPUTS:\n"
        + "\n".join(fields)
        + "\n\nReturn ONLY valid JSON with exactly these keys:\n"
        "{\n"
        '  "title": "string, <= 150 chars, keyword-rich",\n'
        '  "bullets": ["5 concise benefit-led bullet strings"],\n'
        '  "description": "2-4 short paragraphs",\n'
        '  "keyword_block": "comma-separated buyer search terms",\n'
        '  "compliance_note": "any UK compliance/labelling reminders or empty string"\n'
        "}\n"
        "No markdown, no commentary, JSON only."
    )
