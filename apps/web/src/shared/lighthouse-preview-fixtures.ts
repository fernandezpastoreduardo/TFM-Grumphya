import {
  ACCREDITATION_ID,
  type AccreditationRecord,
} from "./accreditation-verification";
import type { AnonymousUsage } from "./hooks/use-anonymous-usage";
import type { RoastRankingItem } from "../features/roast/services/get-roast-ranking";

export const LIGHTHOUSE_ANONYMOUS_USAGE_RESPONSE: AnonymousUsage = {
  ideas: { limit: 3, used: 0, remaining: 3 },
  roasts: { limit: 3, used: 0, remaining: 3 },
};

// Public record shape needed by the shared seal during isolated preview audits.
export const LIGHTHOUSE_ACCREDITATION_RESPONSE: AccreditationRecord = {
  id: ACCREDITATION_ID,
  issuer: "Grumphya · revisión interna",
  application: "Grumphya",
  authorizedDomains: ["grumphya.com"],
  status: "demonstration",
  issuedAt: null,
  validatedAt: null,
  validationMethod: "Vista de laboratorio",
  expiresAt: null,
  scope: "Vista sintética para Lighthouse",
  criteria: [],
  assurances: [],
  disclaimer: "Demostración académica sin certificación externa.",
};

// Synthetic ranking rows that satisfy the public roast ranking contract.
export const LIGHTHOUSE_ROAST_RANKING_RESPONSE: RoastRankingItem[] = [
  { username: "sintetico-lhci-01", roastMessagesSent: 42, avatarUrl: null },
  { username: "sintetico-lhci-02", roastMessagesSent: 37, avatarUrl: null },
  { username: "sintetico-lhci-03", roastMessagesSent: 25, avatarUrl: null },
  { username: "sintetico-lhci-04", roastMessagesSent: 14, avatarUrl: null },
  { username: "sintetico-lhci-05", roastMessagesSent: 6, avatarUrl: null },
];
