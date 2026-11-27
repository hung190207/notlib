export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch("/api/" + path, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok)
    throw new ApiError(
      res.status,
      typeof data.error === "string"
        ? data.error
        : "Không thể kết nối với Notlib.",
      data,
    );
  return data as T;
}
export function jsonOptions(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Không thể hoàn tất thao tác.";
const scripts = new Map<string, Promise<void>>();
export function script(src: string, type = "text/javascript") {
  const cached = scripts.get(src);
  if (cached) return cached;
  const promise = new Promise<void>((ok, no) => {
    const el = document.createElement("script");
    el.src = src;
    el.type = type;
    el.async = true;
    el.onload = () => ok();
    el.onerror = () => {
      el.remove();
      scripts.delete(src);
      no(Error("Không tải được bộ đọc. Hãy kiểm tra kết nối rồi thử lại."));
    };
    document.head.appendChild(el);
  });
  scripts.set(src, promise);
  return promise;
}
