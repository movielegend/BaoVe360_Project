import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { API } from "@/constants/api";

/** Thời gian giữ yên trước khi tự động chụp (ms) */
export const FACE_HOLD_MS = 5000;
export const FACE_CAPTURE_TICK_MS = 50;

/** Ngưỡng histogram fallback (client) */
export const FACE_MATCH_THRESHOLD = 0.985;
/** Khoảng cách Euclidean tối đa cho descriptor face-api phía server. */
export const FACE_API_MATCH_THRESHOLD = 0.45;

const VECTOR_BINS = 128;
const FACE_IMAGE_SIZE = 160;

export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

export function bytesToVector(bytes: Uint8Array, bins = VECTOR_BINS): number[] {
  const v = new Array<number>(bins).fill(0);
  for (let i = 0; i < bytes.length; i++) {
    v[i % bins] += bytes[i] / 255.0;
  }
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < v.length; i++) v[i] /= norm;
  }
  return v;
}

function base64ToBytes(base64: string): Uint8Array {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(256);
  for (let i = 0; i < lookup.length; i++) lookup[i] = 255;
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;

  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const len = clean.length;
  let padding = 0;
  if (len >= 2) {
    if (clean[len - 1] === "=") padding++;
    if (clean[len - 2] === "=") padding++;
  }
  const outLen = ((len * 3) >> 2) - padding;
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = lookup[clean.charCodeAt(i)];
    const c2 = lookup[clean.charCodeAt(i + 1)];
    const c3 = lookup[clean.charCodeAt(i + 2)];
    const c4 = lookup[clean.charCodeAt(i + 3)];
    const n = (c1 << 18) | (c2 << 12) | ((c3 & 63) << 6) | (c4 & 63);
    if (o < outLen) out[o++] = (n >> 16) & 255;
    if (o < outLen) out[o++] = (n >> 8) & 255;
    if (o < outLen) out[o++] = n & 255;
  }
  return out;
}

export function getUploadUrl(photoUri: string): string {
  const clean = photoUri.trim();
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  if (clean.startsWith("/uploads")) {
    const base = API.BASE_URL.endsWith("/api") ? API.BASE_URL.slice(0, -4) : API.BASE_URL.replace(/\/api$/, "");
    return `${base}${clean}`;
  }
  return clean;
}

/** Chuẩn hóa ảnh khuôn mặt về cùng kích thước/nén trước khi tạo embedding */
export async function normalizeFaceImage(uri: string): Promise<string | null> {
  try {
    const out = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: FACE_IMAGE_SIZE, height: FACE_IMAGE_SIZE } }],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    return out.uri;
  } catch {
    return null;
  }
}

/** Ảnh preview sau khi chụp (đồng bộ với chấm công).
 *  Giữ độ phân giải cao (1280px) và nén nhẹ (0.92) để
 *  face-api server có đủ chi tiết cho landmark detection chính xác.
 */
export async function prepareFacePreview(uri: string): Promise<string | null> {
  try {
    const out = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1280 } }],
      { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG }
    );
    return out.uri;
  } catch {
    return null;
  }
}

async function resolveToLocalUri(uri: string): Promise<string> {
  const clean = uri.trim();
  if (clean.startsWith("file://") || clean.startsWith("data:image")) return clean;
  if (clean.startsWith("/uploads") || clean.startsWith("http://") || clean.startsWith("https://")) {
    const url = getUploadUrl(clean);
    const dest = `${FileSystem.cacheDirectory}face_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
    const dl = await FileSystem.downloadAsync(url, dest);
    return dl.uri;
  }
  return clean;
}

/** Tạo embedding từ URI ảnh (cùng pipeline cho đăng ký & chấm công) */
export async function imageUriToVector(uri: string): Promise<number[] | null> {
  try {
    const localUri = await resolveToLocalUri(uri);
    const normalized = await normalizeFaceImage(localUri);
    if (!normalized) return null;

    const out = await ImageManipulator.manipulateAsync(
      normalized,
      [],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    if (!out.base64) return null;
    return bytesToVector(base64ToBytes(out.base64));
  } catch (e) {
    console.error("imageUriToVector failed:", e);
    return null;
  }
}

export function verifyFaceMatch(
  reference: number[],
  live: number[],
  threshold = FACE_MATCH_THRESHOLD
): { ok: boolean; score: number } {
  const score = cosineSimilarity(reference, live);
  return { ok: score >= threshold, score };
}

export async function uriToBase64DataUrl(uri: string): Promise<string | null> {
  try {
    const clean = uri.trim();
    if (clean.startsWith("data:image/")) return clean;
    const base64 = await FileSystem.readAsStringAsync(clean, { encoding: "base64" as any });
    return `data:image/jpeg;base64,${base64}`;
  } catch {
    return null;
  }
}

/** Xác thực khuôn mặt qua server (FaceNet-style / face-api) */
export async function verifyFaceOnServer(
  token: string,
  photoUri: string
): Promise<{ ok: boolean; score: number; threshold?: number; model?: string; error?: string }> {
  try {
    const photoDataUrl = await uriToBase64DataUrl(photoUri);
    if (!photoDataUrl) return { ok: false, score: 0, error: "Không đọc được ảnh" };

    const res = await fetch(API.FACE.VERIFY, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ photoUri: photoDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, score: data?.score ?? 0, error: data?.error || "Xác thực thất bại" };
    }
    const threshold = data.threshold ?? FACE_API_MATCH_THRESHOLD;
    return {
      ok: !!data.ok,
      score: data.score ?? 0,
      threshold,
      model: data.model,
    };
  } catch (e: any) {
    return { ok: false, score: 0, error: e?.message || "Lỗi mạng" };
  }
}

/** Đồng bộ embedding từ ảnh đã lưu trên server */
export async function syncFaceEmbeddingToServer(token: string): Promise<boolean> {
  try {
    const res = await fetch(API.FACE.SYNC_EMBEDDING, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    return res.ok;
  } catch {
    return false;
  }
}
