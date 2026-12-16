import {
  SENDING_HELP_TEXT,
  UNLIMITED_HELP_TEXT,
} from "./roast-input.constants";

export function getRoastHelpText(
  isSending: boolean,
  displayRemaining: number | null,
  quotaLimit: number,
  quotaDescription: string,
): string | null {
  if (isSending) return SENDING_HELP_TEXT;
  if (displayRemaining === null) return null;
  if (!Number.isFinite(quotaLimit)) return UNLIMITED_HELP_TEXT;
  return `Te quedan ${displayRemaining} de ${quotaLimit} ${quotaDescription}.`;
}
