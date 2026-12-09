import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAiSemanticIdeaFingerprintPort } from "./openai-semantic-idea-fingerprint.port";

const API_KEY = "test-openai-key";
const IDEA_TEXT = "Una web tipo tinder pero para grillos";
const FINGERPRINT = "Servicio de citas para que los grillos encuentren pareja.";
const RESPONSES_ENDPOINT = "https://eu.api.openai.com/v1/responses";
const DEFAULT_FINGERPRINT_TIMEOUT_MS = 30_000;

function createResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createFingerprintResponse(value: unknown): Response {
  return createResponse({
    output: [
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: JSON.stringify({ semanticFingerprint: value }),
          },
        ],
      },
    ],
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("OpenAiSemanticIdeaFingerprintPort", () => {
  it("records cached input tokens from the provider usage response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      createResponse({
        usage: {
          input_tokens: 80,
          input_tokens_details: { cached_tokens: 25 },
          output_tokens: 10,
        },
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({ semanticFingerprint: FINGERPRINT }),
              },
            ],
          },
        ],
      }),
    );
    const record = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("fetch", fetchMock);
    const port = new OpenAiSemanticIdeaFingerprintPort({
      apiKey: API_KEY,
      usageRecorder: { record },
    });

    await port.createFingerprint(IDEA_TEXT, "registered-user");

    expect(record).toHaveBeenCalledWith({
      userId: "registered-user",
      operation: "idea_fingerprint",
      model: "gpt-5.4-mini",
      inputTokens: 80,
      cachedInputTokens: 25,
      outputTokens: 10,
    });
  });

  it("requests a short canonical meaning and disables provider storage", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(createFingerprintResponse(FINGERPRINT));
    vi.stubGlobal("fetch", fetchMock);
    const port = new OpenAiSemanticIdeaFingerprintPort({ apiKey: API_KEY });

    await expect(port.createFingerprint(IDEA_TEXT)).resolves.toBe(FINGERPRINT);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(RESPONSES_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init.headers).get("authorization")).toBe(
      `Bearer ${API_KEY}`,
    );
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ model: "gpt-5.4-mini", store: false });
    expect(JSON.stringify(body)).toContain(IDEA_TEXT);
  });

  it.each([
    ["too short", "corta"],
    ["too long", "x".repeat(401)],
    ["control character", "Aplicación de citas\npara grillos"],
  ])("rejects a %s fingerprint", async (_case, fingerprint) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(createFingerprintResponse(fingerprint));
    vi.stubGlobal("fetch", fetchMock);
    const port = new OpenAiSemanticIdeaFingerprintPort({ apiKey: API_KEY });

    await expect(port.createFingerprint(IDEA_TEXT)).rejects.toThrow(
      "OpenAI idea normalization response is invalid.",
    );
  });

  it("does not include provider response content or the key in errors", async () => {
    const privateData = `${API_KEY} ${IDEA_TEXT}`;
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        createResponse({ error: { message: privateData } }, 401),
      );
    vi.stubGlobal("fetch", fetchMock);
    const port = new OpenAiSemanticIdeaFingerprintPort({ apiKey: API_KEY });

    await expect(port.createFingerprint(IDEA_TEXT)).rejects.toThrow(
      "OpenAI idea normalization failed.",
    );
  });

  it("hides a malformed provider JSON body behind the response error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("private malformed body")),
    );
    const port = new OpenAiSemanticIdeaFingerprintPort({ apiKey: API_KEY });

    await expect(port.createFingerprint(IDEA_TEXT)).rejects.toThrow(
      "OpenAI idea normalization response is invalid.",
    );
  });

  it("allows up to 30 seconds for a long idea to be normalized", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const port = new OpenAiSemanticIdeaFingerprintPort({ apiKey: API_KEY });
    const result = port.createFingerprint(IDEA_TEXT);
    const rejection = expect(result).rejects.toThrow(
      "OpenAI idea normalization failed.",
    );

    await vi.advanceTimersByTimeAsync(DEFAULT_FINGERPRINT_TIMEOUT_MS - 1);
    expect(fetchMock).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await rejection;
  });
});
