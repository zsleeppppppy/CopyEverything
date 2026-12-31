import { useI18n } from "@/lib/i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "../renderers/smart.css";
import "./tools.css";

export function Dialog({
  title,
  onClose,
  children,
  keys,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  keys?: (e: React.KeyboardEvent) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className="sc-dialog"
      onKeyDown={(e) => {
        e.stopPropagation();
        keys?.(e);
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sc-dialog-body">
        <div className="sc-tool-header">
          <strong>{title}</strong>
          <button
            className="sc-button"
            onClick={onClose}
            title={t("Close (Esc)", "关闭 (Esc)", "關閉 (Esc)")}
          >
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
