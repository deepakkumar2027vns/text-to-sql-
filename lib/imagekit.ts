import { AppError } from "@/lib/errors";

export type ImageKitUpload = {
  fileId: string;
  name: string;
  url: string;
  filePath: string;
  thumbnailUrl?: string;
  size?: number;
  fileType?: string;
};

function imageKitCredentials() {
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY;
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new AppError("Add ImageKit public and private keys to enable uploads.", 503, "IMAGEKIT_NOT_CONFIGURED");
  }
  return {
    publicKey,
    authorization: `Basic ${Buffer.from(`${privateKey}:`).toString("base64")}`,
  };
}

export async function uploadToImageKit(input: {
  file: Buffer;
  fileName: string;
  folder: string;
  isPrivateFile: boolean;
}) {
  const credentials = imageKitCredentials();
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(input.file)]));
  form.set("fileName", input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_"));
  form.set("folder", input.folder);
  form.set("useUniqueFileName", "true");
  form.set("isPrivateFile", String(input.isPrivateFile));

  const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
    method: "POST",
    headers: { Authorization: credentials.authorization },
    body: form,
  });

  const result = (await response.json().catch(() => null)) as ImageKitUpload | null;
  if (!response.ok || !result?.fileId || !result.url) {
    throw new AppError("ImageKit could not store this file. Check your ImageKit settings and try again.", 502, "IMAGEKIT_UPLOAD_FAILED");
  }
  return result;
}

export async function deleteFromImageKit(fileId: string) {
  const credentials = imageKitCredentials();
  const response = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
    headers: { Authorization: credentials.authorization },
  });
  if (!response.ok && response.status !== 404) {
    throw new AppError("ImageKit could not remove the stored file.", 502, "IMAGEKIT_DELETE_FAILED");
  }
}
