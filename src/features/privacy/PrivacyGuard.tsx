import { useEffect, useState, type ReactNode } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ClipItem } from "@/types/clip";

export function PrivacyGuard({
  item,
  children,
}: {
  item: ClipItem;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [revealed, set] = useState("");
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!item.isSensitive) return;
    function hide() {
      set("");
    }
    window.addEventListener("blur", hide);
    const timer = window.setInterval(() => tick(Date.now()), 1000);
    return () => {
      window.removeEventListener("blur", hide);
      clearInterval(timer);
    };
  }, [item.id, item.isSensitive]);
  if (!item.isSensitive) return children;
  const left = item.expiresAt ? Math.ceil((item.expiresAt - now) / 1000) : null;
  if (left !== null && left <= 0)
    return <small>{t("Expired", "已过期", "已過期")}</small>;
  const countdown =
    left === null
      ? null
      : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const open = revealed === item.id;
  return (
    <>
      <div className="protected" onPointerDown={(e) => e.stopPropagation()}>
        <ShieldCheck size={15} />
        {countdown === null
          ? t("Sensitive", "敏感内容", "敏感內容")
          : t(
              `Burns in ${countdown}`,
              `${countdown} 后销毁`,
              `${countdown} 後銷毀`,
            )}
        <button aria-expanded={open} onClick={() => set(open ? "" : item.id)}>
          {open ? <EyeOff size={15} /> : <Eye size={15} />}
          {open ? t("Hide", "隐藏", "隱藏") : t("Reveal", "显示", "顯示")}
        </button>
      </div>
      {open ? (
        children
      ) : (
        <div
          className="hidden-data"
          role="img"
          aria-label={t(
            "Sensitive content hidden",
            "敏感内容已隐藏",
            "已隱藏敏感內容",
          )}
        >
          ••••••••••• •••••••••••
        </div>
      )}
    </>
  );
}
