import { PutObjectCommand } from "@aws-sdk/client-s3";
import { bucket, s3 } from "@/lib/server/aws";
import { unauthorized, userFromRequest } from "@/lib/server/user";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Upload one image (article cover or photo) to the S3 bucket. Signed-in users only, max 5 MB. */
export async function POST(req: Request) {
  const user = await userFromRequest(req);
  if (!user) return unauthorized();
  if (!bucket()) return Response.json({ error: "Photo storage is not set up." }, { status: 503 });
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return Response.json({ error: "Use a JPEG, PNG or WebP image." }, { status: 415 });
  if (file.size > 5 * 1024 * 1024) return Response.json({ error: "That image is too large." }, { status: 413 });
  const key = `media/${user.id.replace(/[^A-Za-z0-9_-]/g, "")}/${crypto.randomUUID()}.${ext}`;
  await s3().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
      CacheControl: "private, max-age=31536000, immutable",
    }),
  );
  return Response.json({ key });
}
