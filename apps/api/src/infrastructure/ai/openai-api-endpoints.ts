export const OPENAI_API_REGION_ENV = "OPENAI_API_REGION";

const DEFAULT_OPENAI_API_REGION = "global";
const OPENAI_API_BASE_URL_BY_REGION = {
  global: "https://api.openai.com/v1",
  eu: "https://eu.api.openai.com/v1",
} as const;

export type OpenAiApiRegion = keyof typeof OPENAI_API_BASE_URL_BY_REGION;

function parseOpenAiApiRegion(value: string | undefined): OpenAiApiRegion {
  const configuredRegion = value?.trim() || DEFAULT_OPENAI_API_REGION;
  if (configuredRegion === "global" || configuredRegion === "eu") {
    return configuredRegion;
  }
  throw new Error("OPENAI_API_REGION must be 'global' or 'eu'.");
}

export function createOpenAiApiEndpoints(regionValue: string | undefined) {
  const region = parseOpenAiApiRegion(regionValue);
  const baseUrl = OPENAI_API_BASE_URL_BY_REGION[region];

  return {
    responses: `${baseUrl}/responses`,
    embeddings: `${baseUrl}/embeddings`,
    moderations: `${baseUrl}/moderations`,
  } as const;
}

export const OPENAI_API_REGION = parseOpenAiApiRegion(
  process.env[OPENAI_API_REGION_ENV],
);
export const OPENAI_API_ENDPOINTS = createOpenAiApiEndpoints(OPENAI_API_REGION);
