"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Languages } from "lucide-react";
import { translate, type Language } from "@/lib/language";

const Locale = createContext<{
  lang: Language;
  setLang: (value: Language) => void;
}>({ lang: "vi", setLang() {} });
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, update] = useState<Language>("vi");
  useEffect(() => {
    try {
      if (localStorage.getItem("notlib.language") === "en") update("en");
    } catch {}
    const sync = (e: StorageEvent) => {
      if (e.key === "notlib.language")
        update(e.newValue === "en" ? "en" : "vi");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, "Notlib · Thư viện và ghi chú");
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        translate(
          lang,
          "Phòng đọc cá nhân. Đọc sách và mở sổ tay hoặc bảng trắng ngay cạnh trang sách.",
        ),
      );
  }, [lang]);
  function setLang(value: Language) {
    update(value);
    try {
      localStorage.setItem("notlib.language", value);
    } catch {}
  }
  return (
    <Locale.Provider value={{ lang, setLang }}>{children}</Locale.Provider>
  );
}
export function useLanguage() {
  const value = useContext(Locale);
  return {
    ...value,
    t: (vi: string, en?: string) => translate(value.lang, vi, en),
  };
}
export function LanguageSwitch() {
  const { lang, setLang } = useLanguage();
  return (
    <label className="language-switch">
      <Languages aria-hidden="true" />
      <select
        aria-label={lang === "vi" ? "Ngôn ngữ" : "Language"}
        value={lang}
        onChange={(e) => setLang(e.target.value === "en" ? "en" : "vi")}
      >
        <option value="vi" lang="vi">
          Tiếng Việt
        </option>
        <option value="en" lang="en">
          English
        </option>
      </select>
    </label>
  );
}
