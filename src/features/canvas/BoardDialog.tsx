import { useI18n, type Translator } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export interface DialogOptions {
  title: (t: Translator) => string;
  initial?: string;
  confirm: (t: Translator) => string;
  detail?: (t: Translator) => string;
  allowEmpty?: boolean;
  dangerous?: boolean;
  onSave: (value: string) => void;
  onRemove?: () => void;
}

export function BoardDialog({
  options,
  close,
}: {
  options: DialogOptions;
  close: () => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(options.initial ?? "");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.select();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      role="dialog"
      ref={ref}
      className="cv-dialog"
      aria-label={options.title(t)}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          options.onSave(value.trim());
          close();
        }}
      >
        <header>
          {options.title(t)}
          <button
            type="button"
            title={t("Close", "关闭", "關閉")}
            onClick={close}
          >
            <X />
          </button>
        </header>
        {options.detail && <p>{options.detail(t)}</p>}
        {options.initial !== undefined && (
          <input
            aria-label={options.title(t)}
            maxLength={80}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        )}
        <footer>
          {options.onRemove && (
            <button
              type="button"
              className="cv-delete"
              onClick={() => {
                options.onRemove?.();
                close();
              }}
            >
              {t("Remove link", "移除连线", "移除連線")}
            </button>
          )}
          <button type="button" onClick={close}>
            {t("Cancel", "取消", "取消")}
          </button>
          <button
            className={options.dangerous ? "cv-delete" : "cv-save"}
            disabled={
              options.initial !== undefined &&
              !options.allowEmpty &&
              !value.trim()
            }
          >
            {options.confirm(t)}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
