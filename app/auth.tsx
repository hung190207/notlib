"use client";
import { useLanguage } from "./language";
import { useState, type FormEvent } from "react";
import {
  BookOpen,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  LoaderCircle,
} from "lucide-react";
import { Cover } from "./parts";
import { api, jsonOptions, errorText } from "@/lib/client-api";
import type { Account } from "@/lib/types";
export default function Auth({
  success,
  demo,
  sessionError,
}: {
  success: (a: Account) => void;
  demo: () => void;
  sessionError: string;
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"login" | "register">("login"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false),
    [remember, setRemember] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const register = mode === "register";
  function change(m: "login" | "register") {
    if (busy || m === mode) return;
    setMode(m);
    setPassword("");
    setVisible(false);
    setError("");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const n = await api<{ account: Account }>(
        "auth/" + mode,
        jsonOptions("POST", { email, password, remember }),
      );
      success(n.account);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="entry-wrap">
      <Cover open={demo} />
      <section className="auth-pane" aria-label={t("Tài khoản Notlib")}>
        <div className="auth-inner">
          <div className="kicker">
            <i />
            {t("Phòng đọc cá nhân")}
          </div>
          <h1>
            {t("Thư viện của bạn")}
            <span>.</span>
          </h1>
          <p className="auth-intro">
            {register
              ? t("Tạo tài khoản để lưu sách và ghi chú vào một góc riêng.")
              : t("Mở sách, viết lên trang và tiếp tục từ nơi bạn đã dừng.")}
          </p>
          <div className="auth-tabs" aria-label={t("Tài khoản")}>
            <button
              disabled={busy}
              aria-pressed={!register}
              onClick={() => change("login")}
            >
              {t("Đăng nhập")}
            </button>
            <button
              disabled={busy}
              aria-pressed={register}
              onClick={() => change("register")}
            >
              {t("Tạo tài khoản")}
            </button>
          </div>
          <form onSubmit={submit}>
            <label htmlFor="email">{t("Địa chỉ email")}</label>
            <div className="input-shell">
              <Mail />
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                placeholder={t("ban@example.com")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <label htmlFor="password">{t("Mật khẩu")}</label>
            <div className="input-shell">
              <LockKeyhole />
              <input
                id="password"
                name="password"
                type={visible ? "text" : "password"}
                required
                autoComplete={register ? "new-password" : "current-password"}
                minLength={register ? 10 : 1}
                maxLength={256}
                placeholder={
                  register ? t("Ít nhất 10 ký tự") : t("Nhập mật khẩu của bạn")
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                className="eye"
                type="button"
                onClick={() => setVisible(!visible)}
                aria-label={visible ? t("Ẩn mật khẩu") : t("Hiện mật khẩu")}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <label className="remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              {t("Ghi nhớ đăng nhập")}
            </label>
            {(error || sessionError) && (
              <p className="error" role="alert">
                {t(error || sessionError)}
              </p>
            )}
            <button
              className="primary full auth-submit"
              type="submit"
              disabled={busy}
            >
              {busy ? <LoaderCircle className="spin" /> : <BookOpen />}
              {busy
                ? t("Đang xử lý…")
                : register
                  ? t("Tạo tài khoản")
                  : t("Đăng nhập")}
            </button>
          </form>
          <p className="privacy-foot">
            <LockKeyhole />
            {t("Sách và ghi chú chỉ hiển thị trong tài khoản của bạn.")}
          </p>
        </div>
      </section>
    </main>
  );
}
