// Fábricas y umbrales compartidos de las señales de auditoría. Las usan el
// constructor de evidencias de release (CI) y el refresco programado de
// producción, para que ambos publiquen exactamente la misma semántica.

import assert from "node:assert/strict";

export const MAX_DEPENDENCY_RISKS = 1000;
export const MAX_THIRD_PARTY_ORIGINS = 1;
export const ACCESSIBILITY_LIMIT = 0;
export const RESPONSE_TIME_LIMIT_MS = 2500;
export const FIRST_CONTENTFUL_PAINT_LIMIT_MS = 1800;
export const INTERACTION_LIMIT_MS = 200;

export function booleanSignal(
  criterionId,
  reasonCode,
  failReasonCode,
  observed,
) {
  return {
    criterionId,
    status: observed ? "pass" : "fail",
    reasonCode: observed ? reasonCode : failReasonCode,
    value: observed ? 1 : 0,
    unit: "boolean",
  };
}

export function unobservedBooleanSignal(criterionId, unobservedReasonCode) {
  return {
    criterionId,
    status: "unknown",
    reasonCode: unobservedReasonCode,
    value: null,
    unit: "boolean",
  };
}

export function countSignal(
  criterionId,
  reasonCode,
  failReasonCode,
  value,
  limit,
) {
  assert.ok(Number.isInteger(value) && value >= 0 && value <= 1000);
  return {
    criterionId,
    status: value <= limit ? "pass" : "fail",
    reasonCode: value <= limit ? reasonCode : failReasonCode,
    value,
    unit: "count",
    limit,
  };
}

export function timingSignal(criterionId, reasonCode, value, limit) {
  assert.ok(Number.isInteger(value) && value >= 0 && value <= 120_000);
  return {
    criterionId,
    status: value <= limit ? "pass" : "fail",
    reasonCode,
    value,
    unit: "milliseconds",
    limit,
  };
}

// Calidad medida en el navegador (sin la puerta E2E de CI).
export function browserQualitySignals(browser) {
  return [
    countSignal(
      "quality.accessibility",
      "accessibility_critical_violations",
      "accessibility_critical_violations",
      browser.criticalAccessibilityViolations,
      ACCESSIBILITY_LIMIT,
    ),
    timingSignal(
      "performance.page_load",
      "response_time",
      browser.responseTimeMs,
      RESPONSE_TIME_LIMIT_MS,
    ),
    timingSignal(
      "performance.page_load",
      "first_contentful_paint",
      browser.firstContentfulPaintMs,
      FIRST_CONTENTFUL_PAINT_LIMIT_MS,
    ),
    timingSignal(
      "performance.page_load",
      "interaction_to_next_paint",
      browser.interactionToNextPaintMs,
      INTERACTION_LIMIT_MS,
    ),
  ];
}

export function browserPrivacySignals(browser) {
  const observedStorageIsEssential =
    browser.firstPartyCookiesOnly === true &&
    browser.essentialStorageOnly === true;
  return [
    booleanSignal(
      "privacy.cookies",
      "essential_storage_only_before_consent",
      "nonessential_storage_before_consent",
      observedStorageIsEssential,
    ),
    countSignal(
      "privacy.third_parties",
      "third_party_origin_count",
      "third_party_origin_count",
      browser.thirdPartyOriginCount,
      MAX_THIRD_PARTY_ORIGINS,
    ),
    booleanSignal(
      "privacy.third_parties",
      "third_party_origins_allowlisted",
      "third_party_origin_not_allowlisted",
      browser.thirdPartyOriginsAllowlisted === true,
    ),
    booleanSignal(
      "privacy.consent",
      "consent_choice_selected",
      "consent_choice_not_selected",
      browser.privacyChoiceSelected === true,
    ),
    booleanSignal(
      "ethics.transparency",
      "privacy_notice_present",
      "privacy_notice_missing",
      browser.privacyPolicyVisible === true,
    ),
  ];
}

export function browserAiSignals(browser) {
  return [
    booleanSignal(
      "ai.disclosure",
      "ai_disclosure_present",
      "ai_disclosure_missing",
      browser.aiDisclosureVisible === true,
    ),
  ];
}
