"use client";
import { useLanguage } from "./language";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X, BookOpen, PanelRightOpen, Feather } from "lucide-react";
export function Brand({ click }: { click?: () => void }) {
  const { t } = useLanguage();
  const logo = (
    <>
      <svg
        className="logomark"
        aria-hidden="true"
        viewBox="0 0 50 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 13c9 0 15 2.7 22 9.5C32 15.7 38 13 47 13v24c-9 0-16 2.5-22 8-6-5.5-13-8-22-8zM25 23v22M8 8c6 0 11 3 15 7.5M42 8c-6 0-11 3-15 7.5M9 19c4 .2 8 1.9 12 5.1m8 0c4-3.2 8-4.9 12-5.1" />
        <path
          d="m25 1 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"
          fill="currentColor"
          strokeWidth=".7"
        />
      </svg>
      <span className="wordmark">
        Notlib<span>.</span>
      </span>
    </>
  );
  return click ? (
    <button
      className="brand"
      aria-label={t("Notlib, về thư viện")}
      onClick={click}
    >
      {logo}
    </button>
  ) : (
    <div className="brand" aria-label="Notlib">
      {logo}
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const b = ref.current!.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            close();
        }
      }}
    >
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button className="icon-btn" aria-label={t("Đóng")} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Help({ close }: { close: () => void }) {
  const { t } = useLanguage();
  return (
    <Modal title={t("Cách dùng Notlib")} close={close}>
      <div className="help-row">
        <BookOpen />
        <div>
          <h3>{t("Thêm sách vào thư viện")}</h3>
          <p>
            {t(
              "Đăng nhập và chọn “Nhập sách”. Notlib mở PDF, EPUB và TXT, tối đa 25 MB mỗi tệp.",
            )}
          </p>
        </div>
      </div>
      <div className="help-row">
        <PanelRightOpen />
        <div>
          <h3>{t("Đọc và ghi song song")}</h3>
          <p>
            {t(
              "Mở Sổ tay hoặc Bảng trắng ngay cạnh cuốn sách. Mỗi trang có phần ghi chú riêng. Trên điện thoại, chạm “Sách” hoặc “Ghi chú” để chuyển khung.",
            )}
          </p>
        </div>
      </div>
      <div className="help-row">
        <Feather />
        <div>
          <h3>{t("Viết theo cách của bạn")}</h3>
          <p>
            {t(
              "Chọn Bảng vẽ để viết trực tiếp. Nét rõ có thể chuyển thành chữ. Chọn Giữ nét khi vẽ hình. Trong Sổ tay, chọn Toán để viết ký hiệu hoặc chèn công thức bằng bàn phím.",
              "Choose Pen tablet to write directly. Clear handwriting can turn into text. Choose Keep ink for drawings. In the notebook, choose Math to write symbols or insert a formula with the keyboard.",
            )}
          </p>
        </div>
      </div>
      <button className="primary full" onClick={close}>
        {t("Đã hiểu")}
      </button>
    </Modal>
  );
}
export function Cover({ open }: { open: () => void }) {
  const { t } = useLanguage();
  return (
    <article
      className="cover"
      aria-label={t("Sách đọc thử Giữa những tán rừng")}
    >
      <div className="cover-frame" />
      <div className="cover-meta">
        <i />
        {t("Ấn bản đọc thử")}
      </div>
      <svg
        className="ornament"
        aria-hidden="true"
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
      >
        <path d="m24 2 2.9 15.8 12.7-9.4-9.4 12.7L46 24l-15.8 2.9 9.4 12.7-12.7-9.4L24 46l-2.9-15.8-12.7 9.4 9.4-12.7L2 24l15.8-2.9L8.4 8.4l12.7 9.4z" />
        <circle cx="24" cy="24" r="3.3" />
      </svg>
      <h2>
        {t("Giữa những")}
        <br />
        <em>{t("tán rừng")}</em>
      </h2>
      <div className="cover-art">
        <img
          src="/notlib-forest.webp"
          alt={t("Tranh khắc một rừng thông mọc lên từ những trang sách mở")}
          width="1440"
          height="960"
          fetchPriority="high"
        />
      </div>
      <div className="cover-foot">
        <span>
          {t("Tản văn")} <b>·</b> {t("3 chương")}
        </span>
        <button className="cover-link" onClick={open}>
          <BookOpen />
          {t("Đọc thử")}
        </button>
      </div>
    </article>
  );
}
