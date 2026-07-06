import { API } from "@/constants/api";

const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

function parseDateInput(input: string): Date | null {
  const s = (input ?? "").trim();
  if (!s) return null;

  const isoLike = /^\d{4}-\d{2}-\d{2}T/.test(s);
  if (isoLike) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const sqlLike = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s);
  if (sqlLike) {
    const d = new Date(`${s.replace(/\s+/, "T")}Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const ymd = /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (ymd) {
    const d = new Date(`${s}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const formatVietnamTime = (timeString: string, format: "short" | "long" = "long"): string => {
  try {
    const date = parseDateInput(timeString);
    if (!date) return timeString;

    const dtf = new Intl.DateTimeFormat("vi-VN", {
      timeZone: VN_TIME_ZONE,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const parts = dtf.formatToParts(date);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }

    const dd = map.day ?? "";
    const mm = map.month ?? "";
    const yyyy = map.year ?? "";
    const hh = map.hour ?? "";
    const min = map.minute ?? "";

    if (!dd || !mm || !yyyy || !hh || !min) return timeString;
    if (format === "short") return `${hh}:${min}`;
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
  } catch (e) {
    return timeString;
  }
};

export const getVietnamDateKey = (timeString: string): string | null => {
  try {
    const date = parseDateInput(timeString);
    if (!date) return null;

    const dtf = new Intl.DateTimeFormat("en-CA", {
      timeZone: VN_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = dtf.formatToParts(date);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    const yyyy = map.year ?? "";
    const mm = map.month ?? "";
    const dd = map.day ?? "";
    if (!yyyy || !mm || !dd) return null;
    return `${yyyy}-${mm}-${dd}`;
  } catch {
    return null;
  }
};

export const getValidImageUri = (photoUri: string | null | undefined): string | null => {
  if (!photoUri || photoUri.trim() === "") return null;
  
  try {
    const cleanUri = photoUri.trim();

    if (cleanUri.startsWith("file://")) return cleanUri;
    
    if (cleanUri.startsWith("http://") || cleanUri.startsWith("https://")) {
      return cleanUri;
    }
    
    if (cleanUri.startsWith("/uploads")) {
      const baseUrl = API.BASE_URL.endsWith("/api")
        ? API.BASE_URL.slice(0, -4)
        : API.BASE_URL;
      return `${baseUrl}${cleanUri}`;
    }

    if (!cleanUri.includes("/")) {
      const baseUrl = API.BASE_URL.endsWith("/api")
        ? API.BASE_URL.slice(0, -4)
        : API.BASE_URL;
      return `${baseUrl}/uploads/${cleanUri}`;
    }

    return cleanUri;
  } catch {
    return null;
  }
};

type CheckInPhotoRecord = {
  displayPhotoUri?: string | null;
  originalPhotoUri?: string | null;
  photoUri?: string | null;
};

export const getPreferredCheckInPhotoUri = (record: CheckInPhotoRecord | null | undefined): string | null => {
  if (!record) return null;
  return record.displayPhotoUri || record.originalPhotoUri || record.photoUri || null;
};

export const getPreferredCheckInImageUri = (record: CheckInPhotoRecord | null | undefined): string | null => {
  return getValidImageUri(getPreferredCheckInPhotoUri(record));
};

// Returns the full authenticated URL for checkin photos.
// wm_checkin_* files are protected — append ?token= so React Native <Image> can load them.
export const getCheckinImageUri = (
  record: CheckInPhotoRecord | null | undefined,
  token?: string | null,
): string | null => {
  const rawUri = getPreferredCheckInPhotoUri(record);
  const imageUri = getValidImageUri(rawUri);
  if (!imageUri) return null;
  if (token && rawUri && /\/(wm_)?checkin_/.test(rawUri)) {
    return `${imageUri}?token=${encodeURIComponent(token)}`;
  }
  return imageUri;
};

export { imageUriToVector, cosineSimilarity, verifyFaceMatch, FACE_HOLD_MS, FACE_CAPTURE_TICK_MS, FACE_MATCH_THRESHOLD } from "./faceEmbedding";
