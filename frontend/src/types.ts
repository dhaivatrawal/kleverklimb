export interface Meta {
  id: string;
  label: string;
  enabled?: boolean;
}

export interface Workspace {
  id: number;
  company_name: string;
  platform: string;
  country: string;
  brand_name: string;
  website?: string | null;
  usp?: string | null;
  communication_style?: string | null;
  budget_tier?: string | null;
  target_audience?: string | null;
  category?: string | null;
  keywords?: string | null;
  competitors?: string | null;
  your_unit_price?: number | null;
}

export interface WorkspaceCreate {
  company_name: string;
  platform: string;
  country: string;
  brand_name: string;
  website?: string;
  usp?: string;
  communication_style?: string;
  budget_tier?: string;
  target_audience?: string;
  category?: string;
  keywords?: string;
  competitors?: string;
  your_unit_price?: number | null;
}

export interface ListingResult {
  id: number;
  title: string;
  bullets: string[];
  description: string;
  keyword_block: string;
  compliance_note: string;
  personalized?: boolean;
  product_name?: string | null;
  marketplace?: string | null;
  created_at?: string | null;
  product_type?: string | null;
  barcode?: string | null;
  barcode_type?: string | null;
  price_gbp?: number | null;
  quantity?: number | null;
  images?: string[] | null;
  approved_compliance_rules?: ApprovedRule[];
  error?: string;
}

export interface EvidenceDocument {
  id: number;
  workspace_id: number;
  listing_id?: number | null;
  file_path: string;
  file_hash: string;
  doc_type?: string | null;
  standard?: string | null;
  issuer?: string | null;
  issued_on?: string | null;
  expires_on?: string | null;
  scope?: string | null;
  claim_types_supported: string[];
  confirmed: boolean;
  extracted_json: Record<string, unknown>;
  prompt_version?: string | null;
  expiry_status?: "ok" | "warn" | "expired";
}

export interface ListingClaim {
  id: number;
  listing_id: number;
  listing_version: number;
  section: string;
  text: string;
  claim_type: string;
  risk: boolean;
  status: "supported" | "needs_confirmation" | "unsupported";
  evidence_id?: number | null;
  match_reason?: string | null;
  rewritten_text?: string | null;
  can_undo?: boolean;
  blocks_publish: boolean;
  error?: string;
}

export interface ClaimsSummary {
  total: number;
  supported: number;
  needs_confirmation: number;
  unsupported: number;
  blocking: number;
}

export interface Pattern {
  marketplace?: string;
  change_feature: string;
  source: "own" | "pooled";
  available?: boolean;
  n_sellers?: number;
  mean_effect?: number;
  effect?: number;
  confidence?: string;
  message?: string;
}

export interface TimelineRow {
  listing_id: number;
  product_name?: string | null;
  version: number;
  trigger?: string;
  created_at?: string | null;
  marketplace?: string | null;
  change_features: string[];
  before_units: number;
  after_units: number;
  own_effect?: number | null;
  sample_size: number;
  confidence: string;
}

export interface WhatsWorking {
  timeline: TimelineRow[];
  units_by_marketplace: Record<string, number>;
  total_units_30d: number;
  pooled_patterns: Pattern[];
  pooled_locked?: boolean;
  next_steps: string[];
  pooling_opt_in: boolean;
}

export interface WhyThisListing {
  patterns: Pattern[];
  prompt_version?: string | null;
}

export interface ListingVersionRow {
  id: number;
  version: number;
  trigger?: string;
  marketplace?: string | null;
  change_features: string[];
  prompt_version?: string | null;
  created_at?: string | null;
}

export interface CsvPreview {
  headers: string[];
  preview: Record<string, string>[];
  total_rows: number;
  rows: Record<string, string>[];
  detected_format?: string | null;
  suggested_mapping?: Record<string, string | null>;
  mapping_summary?: {
    detected: Record<string, string>;
    missing_required: string[];
    ok: boolean;
  };
}

export interface CsvImportResult {
  imported: number;
  matched_kleverklimb_listings?: number;
  skipped?: number;
  skipped_no_sku?: number;
  skipped_not_kleverklimb?: number;
  errored?: number;
  kleverklimb_listings_available?: number;
  skipped_rows?: Record<string, string>[];
  message?: string;
  // legacy
  unmatched?: number;
  unmatched_rows?: Record<string, string>[];
}

export interface GeoRecommendation {
  rank: number;
  name: string;
  why?: string;
}

export interface GeoQueryResult {
  query: string;
  recommendations: GeoRecommendation[];
  seller_found: boolean;
  seller_rank?: number | null;
}

export interface GeoTopProduct {
  name: string;
  count: number;
  best_rank: number;
}

export interface GeoRun {
  id?: number;
  created_at?: string | null;
  brand?: string;
  product_name?: string | null;
  queries: string[];
  results: GeoQueryResult[];
  top_products: GeoTopProduct[];
  share_of_recommendation: number;
  seller_appearances: number;
  query_count: number;
  previous_share?: number | null;
  change_since_last?: number | null;
  label?: string;
  error?: string;
}

export interface GeoHistoryPoint {
  id: number;
  created_at?: string | null;
  share_of_recommendation: number;
  seller_appearances: number;
  query_count: number;
}

export interface PublishConnection {
  connected?: boolean;
  id?: number;
  marketplace: string;
  account_label?: string;
  demo?: boolean;
  connected_at?: string | null;
}

export interface PublishRecord {
  id: number;
  marketplace: string;
  status: string;
  external_id?: string | null;
  detail?: string | null;
  demo?: boolean;
  created_at?: string | null;
}

export interface PublishResult {
  status: string; // submitted | needs_fields | not_connected | error | blocked_by_claims
  demo?: boolean;
  external_id?: string | null;
  sku?: string | null;
  detail?: string | null;
  message?: string | null;
  missing?: string[];
  blocking?: ListingClaim[];
  record?: PublishRecord;
}

export interface ListingSummary {
  id: number;
  product_name?: string | null;
  title: string;
  marketplace?: string | null;
  created_at?: string | null;
}

export interface MarketRow {
  keyword: string;
  why_it_works: string;
}

export interface Competitor {
  id: number;
  workspace_id: number;
  name: string;
  product?: string | null;
  marketplace?: string | null;
  url?: string | null;
  why_competes?: string | null;
  source: string;
  status: "kept" | "removed";
  verification?: "verified_public_data" | "user_added" | "unverified_suggestion";
  data_source?: string;
  est_metrics: Record<string, any>;
}

export interface TrendPoint {
  date: string;
  label: string;
  units: number;
}

export interface Surge {
  index: number;
  date: string;
  label: string;
  month: string;
  reason: string;
}

export interface PackVariant {
  title: string;
  price: string;
  pack_size?: number | null;
  per_unit?: string | null;
  per_unit_value?: number | null;
  subscribe_price?: string | null;
  subscribe_per_unit?: string | null;
  available?: boolean;
}

export interface CompetitorProfile {
  estimated?: boolean;
  sample_data?: boolean;
  demo_mode?: boolean;
  sample_unavailable?: string | null;
  has_live?: boolean;
  live?: {
    name?: string | null;
    price?: string | null;
    per_unit?: string | null;
    pack_size?: number | null;
    rating?: string | null;
    review_count?: string | null;
    trustpilot_handle?: string | null;
    trustpilot_url?: string | null;
    site?: string | null;
    variants?: PackVariant[];
  };
  data_source?: string;
  estimate_label?: string;
  est_price_band?: string;
  est_rating?: number;
  est_review_count?: number;
  est_monthly_units?: number;
  est_monthly_revenue_gbp?: number;
  trend_points?: TrendPoint[];
  surges?: Surge[];
  sales_trend_12w?: number[];
  surge_weeks?: number[];
  sentiment?: { positive: number; neutral: number; negative: number };
  sentiment_themes?: { loved?: string[]; complaints?: string[] };
  stock_signal?: string;
  assortment_note?: string;
  error?: string;
}

export interface AnalysisResult {
  competitor_source: string;
  ai_suggested?: { competitors: string[]; buyer_searches: string[] } | null;
  seo_score: number;
  geo_score: number;
  score_label: string;
  projected_score: number;
  gaps: string[];
  steps: string[];
  uk_suggestions: string[];
  market_gaps: string[];
  competitor_weaknesses: string[];
  pricing_strategy: { positioning: string; recommendations: string[] };
  market_table: MarketRow[];
  market_table_label: string;
  market_table_unavailable?: string | null;
  demo_mode?: boolean;
  compliance: {
    category?: string | null;
    flags: string[];
    review_status: string;
    vat?: {
      applicable: {
        rule_id: string;
        title: string;
        requirement_detail: string;
        severity?: string;
        source_url?: string;
        review_status: string;
        approaching_threshold?: boolean | null;
      }[];
      disclaimer: string;
      all_draft: boolean;
    };
    missing_certs: string[];
  };
  charts: {
    score_breakdown: {
      listing_quality: number;
      ai_readiness: number;
      projected_quality: number;
      seo?: number;
      geo?: number;
      projected_seo?: number;
    };
    attribute_coverage: Record<string, number>;
  };
  error?: string;
}

export interface TrainingTimelineEvent {
  label: string;
  at: string | null;
  done: boolean;
}

export interface RuleSource {
  source_title: string | null;
  issuing_body: string | null;
  source_url: string | null;
  source_page: string | null;
  source_quote: string | null;
  source_published_date: string | null;
  source_accessed_date: string | null;
  source_document_id?: number | null;
  document_url?: string | null;
}

export interface TrainingDocument {
  id: number;
  title: string;
  original_filename: string;
  source_type: string | null;
  issuing_body: string | null;
  jurisdiction: string | null;
  category: string | null;
  notes: string | null;
  source_url: string | null;
  published_date: string | null;
  accessed_date: string | null;
  status: string; // uploaded | queued_for_extraction | extracted | superseded
  uploaded_at: string | null;
  queued_at: string | null;
  extracted_at: string | null;
  extraction_run_id: string | null;
  review_status: string; // draft | checked | legal_reviewed | retired
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  document_url?: string | null;
  timeline: TrainingTimelineEvent[];
}

export interface RuleProposal {
  id: number;
  category: string;
  rule_text: string;
  rationale: string | null;
  source_document_id: number | null;
  source_title: string | null;
  issuing_body: string | null;
  source_url: string | null;
  source_page: string | null;
  source_quote: string | null;
  source_published_date: string | null;
  source_accessed_date: string | null;
  source: RuleSource;
  has_source_and_page: boolean;
  legal_basis: string | null;
  confidence: number | null;
  model_version: string | null;
  status: string; // draft | proposed | published | archived
  review_status: string; // draft | checked | legal_reviewed | retired
  seller_visible: boolean;
  checked_by: string | null;
  checked_at: string | null;
  check_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string | null;
}

export interface RuleChange {
  id: number;
  changed_by: string | null;
  change_type: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  created_at: string | null;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string | null;
  is_admin: boolean;
  plan?: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface RuleProposalGroupCounts {
  draft: number;
  checked: number;
  legal_reviewed: number;
  retired: number;
  total: number;
}

export interface RuleProposalGroup {
  category: string;
  counts: RuleProposalGroupCounts;
  rules: RuleProposal[];
}

export interface ApprovedRule {
  id: number;
  category: string;
  rule_text: string;
  legal_basis: string | null;
  source_url: string | null;
  review_status: string;
  checked_by: string | null;
  checked_at: string | null;
  source: RuleSource;
}

export interface ImageComplianceItem {
  rule_id: number | null;
  rule_text: string | null;
  legal_basis: string | null;
  status: "met" | "not_found" | "na";
  matched_signals: string[];
}
