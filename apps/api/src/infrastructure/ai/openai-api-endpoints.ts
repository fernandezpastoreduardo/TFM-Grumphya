const OPENAI_API_BASE_URL = "https://eu.api.openai.com/v1";

export const OPENAI_API_ENDPOINTS = {
  responses: `${OPENAI_API_BASE_URL}/responses`,
  embeddings: `${OPENAI_API_BASE_URL}/embeddings`,
  moderations: `${OPENAI_API_BASE_URL}/moderations`,
} as const;
