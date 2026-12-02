import type { MediaAssetRecord } from "@/lib/db/repositories/media";

export async function uploadLocalMediaFile(
  file: File,
): Promise<{ asset: MediaAssetRecord; url: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch("/api/media/upload", {
    method: "POST",
    body: formData,
  });
  const data = (await res.json()) as {
    ok: boolean;
    asset?: MediaAssetRecord;
    url?: string;
    message?: string;
  };
  if (!res.ok || !data.ok || !data.asset || !data.url) {
    throw new Error(data.message ?? "이미지 업로드에 실패했습니다.");
  }
  return { asset: data.asset, url: data.url };
}
