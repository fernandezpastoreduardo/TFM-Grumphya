export const CSP_NONCE_PLACEHOLDER: string;

export function neutralizeTemplateDelimiters(html: string): string;

export function addCspNonceToScripts(html: string): string;

export function countScriptsWithoutNonce(html: string): number;
