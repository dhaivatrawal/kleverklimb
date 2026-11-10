import type {
  AnalysisResult,
  AuthResponse,
  AuthUser,
  Competitor,
  CompetitorProfile,
  CsvImportResult,
  CsvPreview,
  EvidenceDocument,
  ListingClaim,
  ClaimsSummary,
  ListingResult,
  ListingSummary,
  ListingVersionRow,
  Meta,
  GeoRun,
  GeoHistoryPoint,
  Pattern,
  PublishConnection,
  PublishRecord,
  PublishResult,
  RuleProposal,
  RuleProposalGroup,
  RuleChange,
  ApprovedRule,
  ImageComplianceItem,
  TrainingDocument,
  Workspace,
  WhatsWorking,
  WhyThisListing,
  WorkspaceCreate,
} from "../types";

const BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000/api";

const TOKEN_KEY = "kk_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// When a token expires mid-session, clear it and bounce to the login screen
// (unless we're already there, to avoid a redirect loop).
function handleAuthExpired() {
  setToken(null);
  localStorage.removeItem("kk_workspace_id");
  if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    window.location.assign("/login");
  }
}

function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { authorization: `Bearer ${t}` } : {};
}

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...authHeaders(),
      ...(options?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    // Token invalid/expired. For auth-check endpoints let the caller handle it
    // (AuthContext shows the login screen); for everything else, actively
    // bounce the user to login so an expired session never leaves them stuck.
    if (path.startsWith("/auth/")) {
      setToken(null);
    } else {
      handleAuthExpired();
    }
    throw new Error("401: Not authenticated");
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

// FormData upload helper that also attaches the auth header.
async function upload<T>(path: string, form: FormData): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { ...authHeaders() },
    body: form,
  });
  if (res.status === 401) {
    handleAuthExpired();
    throw new Error("401: Not authenticated");
  }
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<{ status: string }>("/health"),

  // --- Auth ---
  register: (email: string, password: string, fullName?: string, plan?: string) =>
    req<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, full_name: fullName, plan }),
    }),
  login: (email: string, password: string) =>
    req<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => req<AuthUser>("/auth/me"),

  // --- Billing (demo: payments not live) ---
  billingConfig: () =>
    req<{ demo_mode: boolean; provider: string; all_features_unlocked: boolean; trial_days: number }>(
      "/billing/config",
    ),
  selectPlan: (plan: string) =>
    req<AuthUser>("/billing/select-plan", { method: "POST", body: JSON.stringify({ plan }) }),

  platforms: () => req<Meta[]>("/meta/platforms"),
  styles: () => req<Meta[]>("/meta/styles"),
  budgets: () => req<Meta[]>("/meta/budgets"),
  countries: () => req<Meta[]>("/meta/countries"),
  categories: () => req<string[]>("/meta/categories"),

  createWorkspace: (body: WorkspaceCreate) =>
    req<Workspace>("/workspaces", { method: "POST", body: JSON.stringify(body) }),
  listWorkspaces: () => req<Workspace[]>("/workspaces"),
  getWorkspace: (id: number) => req<Workspace>(`/workspaces/${id}`),
  updateWorkspace: (id: number, patch: Partial<Workspace>) =>
    req<Workspace>(`/workspaces/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  deleteWorkspace: (id: number) =>
    req<{ status: string; id: number }>(`/workspaces/${id}`, { method: "DELETE" }),

  analyzeProductImages: (workspaceId: number, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return upload<{
      extraction: Record<string, unknown>;
      compliance_checklist: ImageComplianceItem[];
      compliance_note: string;
    }>(`/workspaces/${workspaceId}/listings/analyze-images`, form);
  },
  generateListing: (workspaceId: number, body: Record<string, unknown>) =>
    req<ListingResult>(`/workspaces/${workspaceId}/listings`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listListings: (workspaceId: number) =>
    req<ListingSummary[]>(`/workspaces/${workspaceId}/listings`),
  getListing: (listingId: number) => req<ListingResult>(`/listings/${listingId}`),

  recordEdit: (
    listingId: number,
    section: string,
    before: string,
    after: string,
    instruction?: string
  ) =>
    req<{ status: string }>(`/listings/${listingId}/edits`, {
      method: "POST",
      body: JSON.stringify({ section, before, after, instruction }),
    }),

  refineSection: (listingId: number, section: string, currentText: string, instruction: string) =>
    req<{ section: string; text: string; error?: string }>(
      `/listings/${listingId}/refine`,
      {
        method: "POST",
        body: JSON.stringify({ section, current_text: currentText, instruction }),
      }
    ),

  discoverCompetitors: (workspaceId: number, listingId?: number) =>
    req<{ candidates: Competitor[]; source_label?: string; error?: string }>(
      `/workspaces/${workspaceId}/competitors/discover${listingId ? `?listing_id=${listingId}` : ""}`,
      { method: "POST" }
    ),
  listCompetitors: (workspaceId: number, onlyKept = false) =>
    req<Competitor[]>(`/workspaces/${workspaceId}/competitors?only_kept=${onlyKept}`),
  addCompetitor: (workspaceId: number, name: string, url?: string, note?: string) =>
    req<Competitor & { fetch_status?: string | null; fetch_note?: string | null }>(
      `/workspaces/${workspaceId}/competitors`,
      {
        method: "POST",
        body: JSON.stringify({ name, url, note }),
      }
    ),
  setCompetitorStatus: (competitorId: number, status: "kept" | "removed") =>
    req<Competitor>(`/competitors/${competitorId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  competitorProfile: (competitorId: number) =>
    req<CompetitorProfile>(`/competitors/${competitorId}/profile`),

  // --- GEO / AI-visibility ---
  geoRun: (workspaceId: number, listingId?: number) =>
    req<GeoRun>(
      `/workspaces/${workspaceId}/geo/run${listingId ? `?listing_id=${listingId}` : ""}`,
      { method: "POST" }
    ),
  geoHistory: (workspaceId: number, listingId?: number) =>
    req<GeoHistoryPoint[]>(
      `/workspaces/${workspaceId}/geo/history${listingId ? `?listing_id=${listingId}` : ""}`
    ),
  refetchCompetitor: (competitorId: number) =>
    req<{ status: string; message?: string; live?: any }>(
      `/competitors/${competitorId}/refetch`,
      { method: "POST" }
    ),

  // --- Publish to marketplace (demo flow) ---
  publishConnection: (workspaceId: number, marketplace = "amazon") =>
    req<PublishConnection>(`/workspaces/${workspaceId}/publish/connection?marketplace=${marketplace}`),
  publishConnect: (workspaceId: number, marketplace: string, accountLabel?: string) =>
    req<PublishConnection>(`/workspaces/${workspaceId}/publish/connect`, {
      method: "POST",
      body: JSON.stringify({ marketplace, account_label: accountLabel }),
    }),
  publishDisconnect: (workspaceId: number, marketplace = "amazon") =>
    req<PublishConnection>(`/workspaces/${workspaceId}/publish/disconnect?marketplace=${marketplace}`, {
      method: "POST",
    }),
  setPublishFields: (listingId: number, fields: Record<string, unknown>) =>
    req<{ status: string }>(`/listings/${listingId}/publish-fields`, {
      method: "PATCH",
      body: JSON.stringify(fields),
    }),
  publishListing: (listingId: number, marketplace = "amazon") =>
    req<PublishResult>(`/listings/${listingId}/publish?marketplace=${marketplace}`, {
      method: "POST",
    }),
  publishHistory: (listingId: number) =>
    req<PublishRecord[]>(`/listings/${listingId}/publish-history`),

  // --- Evidence vault & claim verification (Part A) ---
  uploadEvidence: (workspaceId: number, listingId: number, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return upload<EvidenceDocument>(
      `/listings/${listingId}/evidence/upload?workspace_id=${workspaceId}`,
      form,
    );
  },
  listEvidence: (workspaceId: number, listingId: number) =>
    req<EvidenceDocument[]>(`/listings/${listingId}/evidence?workspace_id=${workspaceId}`),
  deleteEvidence: (workspaceId: number, docId: number) =>
    req<{ deleted: boolean; id: number }>(`/evidence/${docId}?workspace_id=${workspaceId}`, {
      method: "DELETE",
    }),
  extractEvidenceFields: (docId: number) =>
    req<{ status: string; doc_id: number; message: string }>(`/evidence/${docId}/extract`, { method: "POST" }),
  getEvidenceDoc: (docId: number) =>
    req<EvidenceDocument>(`/evidence/${docId}`),
  confirmEvidence: (docId: number, fields?: Record<string, unknown>) =>
    req<EvidenceDocument>(`/evidence/${docId}/confirm`, {
      method: "POST",
      body: JSON.stringify(fields ?? {}),
    }),
  extractClaims: (listingId: number) =>
    req<ListingClaim[]>(`/listings/${listingId}/claims/extract`, { method: "POST" }),
  matchClaims: (listingId: number) =>
    req<ListingClaim[]>(`/listings/${listingId}/claims/match`, { method: "POST" }),
  getClaimsSummary: (listingId: number) =>
    req<{ claims: ListingClaim[]; summary: ClaimsSummary }>(`/listings/${listingId}/claims`),
  reextractEvidenceFields: (docId: number) =>
    req<{ status: string; doc_id: number; message: string }>(`/evidence/${docId}/reextract`, { method: "POST" }),
  rewriteClaim: (claimId: number) =>
    req<ListingClaim>(`/claims/${claimId}/rewrite`, { method: "POST" }),
  acceptRewrite: (claimId: number) =>
    req<ListingClaim>(`/claims/${claimId}/accept-rewrite`, { method: "POST" }),
  undoRewrite: (claimId: number) =>
    req<ListingClaim>(`/claims/${claimId}/undo-rewrite`, { method: "POST" }),
  generateGrounded: (workspaceId: number, listingId: number, inputs: Record<string, unknown>) =>
    req<ListingResult>(`/listings/${listingId}/generate-grounded?workspace_id=${workspaceId}`, {
      method: "POST",
      body: JSON.stringify(inputs),
    }),
  rdmetrics: () => req<Record<string, unknown>>("/rdmetrics"),

  // --- R&D infrastructure: training docs + rule proposals ---
  rdListTrainingDocs: () => req<TrainingDocument[]>("/rd/training-documents"),
  rdUploadTrainingDoc: (
    file: File,
    meta: {
      title?: string; source_type?: string; category?: string; notes?: string;
      issuing_body?: string; source_url?: string; published_date?: string; accessed_date?: string;
    },
  ) => {
    const form = new FormData();
    form.append("file", file);
    const q = new URLSearchParams();
    if (meta.title) q.set("title", meta.title);
    if (meta.source_type) q.set("source_type", meta.source_type);
    if (meta.category) q.set("category", meta.category);
    if (meta.notes) q.set("notes", meta.notes);
    if (meta.issuing_body) q.set("issuing_body", meta.issuing_body);
    if (meta.source_url) q.set("source_url", meta.source_url);
    if (meta.published_date) q.set("published_date", meta.published_date);
    if (meta.accessed_date) q.set("accessed_date", meta.accessed_date);
    const qs = q.toString();
    return upload<TrainingDocument>(`/rd/training-documents/upload${qs ? "?" + qs : ""}`, form);
  },
  rdUpdateTrainingDoc: (docId: number, fields: Partial<TrainingDocument>) =>
    req<TrainingDocument>(`/rd/training-documents/${docId}`, {
      method: "PATCH", body: JSON.stringify(fields),
    }),
  rdDeleteTrainingDoc: (docId: number) =>
    req<{ deleted: number }>(`/rd/training-documents/${docId}`, { method: "DELETE" }),
  rdReviewTrainingDoc: (docId: number, reviewStatus: string, reviewedBy: string, note?: string) =>
    req<TrainingDocument>(`/rd/training-documents/${docId}/review`, {
      method: "POST",
      body: JSON.stringify({ review_status: reviewStatus, reviewed_by: reviewedBy, note }),
    }),
  rdQueueExtraction: (docIds?: number[]) =>
    req<{ run_id: string; queued_count: number; queued_at: string; note: string }>("/rd/extract", {
      method: "POST", body: JSON.stringify({ doc_ids: docIds ?? null }),
    }),
  rdListRuleProposals: () => req<RuleProposal[]>("/rd/rule-proposals"),
  rdListRuleProposalsGrouped: () => req<RuleProposalGroup[]>("/rd/rule-proposals/grouped"),
  approvedRules: (category?: string) =>
    req<{ approved_rules: ApprovedRule[]; disclaimer: string }>(
      `/compliance/approved-rules${category ? `?category=${encodeURIComponent(category)}` : ""}`,
    ),
  rdReviewRuleProposal: (proposalId: number, reviewStatus: string, reviewedBy: string, note?: string) =>
    req<RuleProposal>(`/rd/rule-proposals/${proposalId}/review`, {
      method: "POST",
      body: JSON.stringify({ review_status: reviewStatus, reviewed_by: reviewedBy, note }),
    }),
  rdUpdateRuleProposal: (proposalId: number, fields: Record<string, unknown>) =>
    req<RuleProposal>(`/rd/rule-proposals/${proposalId}`, {
      method: "PATCH", body: JSON.stringify(fields),
    }),
  rdRuleProposalHistory: (proposalId: number) =>
    req<RuleChange[]>(`/rd/rule-proposals/${proposalId}/history`),

  analyze: (workspaceId: number, yourText: string, competitorTexts: string[] | null) =>
    req<AnalysisResult>(`/workspaces/${workspaceId}/analysis`, {
      method: "POST",
      body: JSON.stringify({ your_text: yourText, competitor_texts: competitorTexts }),
    }),

  // --- Part B: outcome learning ---
  recordOutcomeV2: (listingId: number, body: Record<string, unknown>) =>
    req<Record<string, unknown>>(`/listings/${listingId}/outcomes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  csvPreview: (workspaceId: number, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return upload<CsvPreview>(`/workspaces/${workspaceId}/outcomes/csv-preview`, form);
  },
  csvImport: (workspaceId: number, file: File, colMap: Record<string, string>) => {
    const form = new FormData();
    form.append("file", file);
    const qs = new URLSearchParams(colMap).toString();
    return upload<CsvImportResult>(`/workspaces/${workspaceId}/outcomes/csv-import?${qs}`, form);
  },
  whatsWorking: (workspaceId: number) =>
    req<WhatsWorking>(`/workspaces/${workspaceId}/whats-working`),
  patterns: (workspaceId: number) =>
    req<Pattern[]>(`/workspaces/${workspaceId}/patterns`),
  poolingOptIn: (workspaceId: number, optIn: boolean) =>
    req<{ pooling_opt_in: boolean }>(`/workspaces/${workspaceId}/pooling-opt-in?opt_in=${optIn}`, {
      method: "PATCH",
    }),
  whyThisListing: (listingId: number) =>
    req<WhyThisListing>(`/listings/${listingId}/why-this-listing`),
  listingVersions: (listingId: number) =>
    req<ListingVersionRow[]>(`/listings/${listingId}/versions`),
};
