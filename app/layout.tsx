import type { Metadata } from "next";
import "./fonts.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Notlib · Thư viện và ghi chú",
  description:
    "Phòng đọc cá nhân. Đọc sách và mở sổ tay hoặc bảng trắng ngay cạnh trang sách.",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
