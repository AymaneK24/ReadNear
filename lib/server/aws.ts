import "server-only";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createGroq } from "@ai-sdk/groq";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { S3Client } from "@aws-sdk/client-s3";
import { SESv2Client } from "@aws-sdk/client-sesv2";

const credentials = fromNodeProviderChain();

/**
 * The assistant's model. Groq when GROQ_API_KEY is set (GROQ_MODEL, default openai/gpt-oss-120b),
 * otherwise Bedrock from the `bedrock` integration (BEDROCK_MODEL_ID) or AI_MODEL_ID.
 */
export function aiModel() {
  if (process.env.GROQ_API_KEY) {
    const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
    return groq(process.env.GROQ_MODEL || "openai/gpt-oss-120b");
  }
  const id = process.env.BEDROCK_MODEL_ID || process.env.AI_MODEL_ID;
  if (!id) return null;
  const bedrock = createAmazonBedrock({ region: process.env.BEDROCK_REGION || "eu-north-1", credentialProvider: credentials });
  return bedrock(id);
}

/** The photo bucket from the `s3` integration (BUCKET_NAME / BUCKET_REGION). */
export const bucket = () => process.env.BUCKET_NAME || "";
let s3c: S3Client | null = null;
export const s3 = () => (s3c ||= new S3Client({ region: process.env.BUCKET_REGION || "eu-north-1", credentials }));

let ses: SESv2Client | null = null;
export const sesClient = () => (ses ||= new SESv2Client({ region: process.env.SES_REGION || "eu-north-1", credentials }));
