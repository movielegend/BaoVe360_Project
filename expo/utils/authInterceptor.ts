// SEC-03: tự động đăng xuất khi phiên bị thu hồi.
//
// App gọi `fetch` rời rạc ở khắp nơi (không có client tập trung), nên thay vì sửa từng
// call-site, ta bọc `globalThis.fetch` MỘT lần. Mỗi response 401 mang code
// TOKEN_REVOKED / SESSION_REVOKED (do authMiddleware trả về khi tokenVersion lệch hoặc
// session bị thu hồi) sẽ kích hoạt handler đăng xuất đã đăng ký từ AuthProvider.

type RevokeHandler = (code: string) => void;

const REVOKE_CODES = new Set(["TOKEN_REVOKED", "SESSION_REVOKED"]);

let handler: RevokeHandler | null = null;
let installed = false;
let firing = false; // gộp cụm 401 (nhiều request in-flight) thành 1 lần đăng xuất

export function setSessionRevokedHandler(fn: RevokeHandler | null): void {
  handler = fn;
}

export function installAuthInterceptor(): void {
  if (installed) return;
  installed = true;

  const originalFetch: typeof fetch = globalThis.fetch;

  globalThis.fetch = (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1]
  ): Promise<Response> => {
    const res = await originalFetch(input, init);
    if (res.status === 401 && handler && !firing) {
      try {
        // clone() để không tiêu thụ body gốc mà call-site vẫn cần đọc.
        const data = await res.clone().json();
        const code = data?.code;
        if (typeof code === "string" && REVOKE_CODES.has(code)) {
          firing = true;
          try {
            handler(code);
          } finally {
            setTimeout(() => {
              firing = false;
            }, 2000);
          }
        }
      } catch {
        // 401 không phải JSON (vd lỗi hạ tầng) — bỏ qua.
      }
    }
    return res;
  }) as typeof fetch;
}
