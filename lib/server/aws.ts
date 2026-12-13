import "server-only";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createGroq } from "@ai-sdk/groq";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { S3Client } from "@aws-sdk/client-s3";
import { SESv2Client } from "@aws-sdk/client-sesv2";

const credentials = fromNodeProviderChain();

/**
 * The assistant's model. Amazon Bedrock first (BEDROCK_MODEL_ID from the `bedrock` integration, or
 * AI_MODEL_ID, in BEDROCK_REGION). When GROQ_API_KEY is also set, Groq (GROQ_MODEL, default
 * openai/gpt-oss-120b) answers whenever Bedrock is throttled or unavailable, and only Groq is
 * tried for a minute after that. With just one of the two set, that one is used alone.
 */
export function aiModel(): LanguageModelV4 | null {
  const id = process.env.BEDROCK_MODEL_ID || process.env.AI_MODEL_ID;
  const primary = id
    ? createAmazonBedrock({ region: process.env.BEDROCK_REGION || "eu-north-1", credentialProvider: credentials })(id)
    : null;
  const backup = process.env.GROQ_API_KEY
    ? createGroq({ apiKey: process.env.GROQ_API_KEY })(process.env.GROQ_MODEL || "openai/gpt-oss-120b")
    : null;
  if (!primary || !backup) return primary || backup;
  return withFailover(primary, backup);
}

/** Until this time Bedrock is skipped, after it answered with a throttle or an outage. */
let bedrockRestUntil = 0;
const FAILOVER_REST_MS = 60_000;

/** A throttle (429), an outage (5xx), access refused or a network failure: worth asking the backup. */
function shouldFailOver(e: unknown) {
  const err = e as { name?: string; statusCode?: number; message?: string };
  if (err?.name === "AbortError") return false;
  const s = err?.statusCode;
  if (s === 429 || s === 403 || (s !== undefined && s >= 500)) return true;
  return s === undefined || /throttl|too many|quota|not available|access/i.test(err?.message || "");
}

function withFailover(primary: LanguageModelV4, backup: LanguageModelV4): LanguageModelV4 {
  const run = async <T>(call: (m: LanguageModelV4) => PromiseLike<T>): Promise<T> => {
    if (Date.now() < bedrockRestUntil) return call(backup);
    try {
      return await call(primary);
    } catch (e) {
      if (!shouldFailOver(e)) throw e;
      const err = e as { name?: string; statusCode?: number; message?: string };
      console.warn("ai: Bedrock failed, answering with Groq", err.name, err.statusCode, err.message?.slice(0, 160));
      bedrockRestUntil = Date.now() + FAILOVER_REST_MS;
      return call(backup);
    }
  };
  return {
    specificationVersion: "v4",
    provider: primary.provider,
    modelId: primary.modelId,
    supportedUrls: {},
    doGenerate: (options) => run((m) => m.doGenerate(options)),
    doStream: (options) => run((m) => m.doStream(options)),
  };
}

/** The photo bucket from the `s3` integration (BUCKET_NAME / BUCKET_REGION). */
export const bucket = () => process.env.BUCKET_NAME || "";
let s3c: S3Client | null = null;
export const s3 = () => (s3c ||= new S3Client({ region: process.env.BUCKET_REGION || "eu-north-1", credentials }));

let ses: SESv2Client | null = null;
export const sesClient = () => (ses ||= new SESv2Client({ region: process.env.SES_REGION || "eu-north-1", credentials }));
