import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { bucket, s3 } from "@/lib/server/aws";

/**
 * Shows an uploaded image: redirects to a short-lived presigned S3 URL (the bucket stays private).
 * Keys are random UUIDs under media/<user>/, so they can't be guessed or listed.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const key = (await ctx.params).key.join("/");
  if (!/^media\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key) || !bucket()) return new Response("Not found", { status: 404 });
  const url = await getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: 3600 });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=3000" } });
}
