import { useI18n } from "@/lib/i18n";
import { useState } from "react";
import { ChevronRight, Link2 } from "lucide-react";

type Props = {
  value: unknown;
  copy: (value: string) => void;
  path?: string;
  label?: string;
};
export function Tree({ value, copy, path = "$", label }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(path === "$");
  const [limit, setLimit] = useState(64);
  const array = Array.isArray(value);
  const branch = value !== null && typeof value === "object";
  const entries = branch ? Object.entries(value) : [];
  const count = entries.length;
  const start = array ? "[" : "{",
    end = array ? "]" : "}";
  const childPath = (key: string) =>
    path +
    (array
      ? "[" + key + "]"
      : /^[A-Za-z_$][\w$]*$/.test(key)
        ? "." + key
        : "[" + JSON.stringify(key) + "]");
  const content = (
    <>
      {label !== undefined && (
        <span className="sc-key">
          {label}
          <span className="sc-muted">: </span>
        </span>
      )}
      {branch ? (
        <span className="sc-muted">
          {start}
          {!open || !count
            ? (count
                ? " " +
                  count +
                  " " +
                  (array ? t("items", "项", "項") : t("keys", "个键", "個鍵")) +
                  " "
                : "") + end
            : ""}
        </span>
      ) : (
        <span className={"sc-" + typeof value}>
          {String(JSON.stringify(value))}
        </span>
      )}
    </>
  );
  return (
    <div className="sc-tree">
      <div className="sc-tree-line">
        {count ? (
          <button
            aria-expanded={open}
            className="sc-tree-branch"
            onClick={() => setOpen(!open)}
          >
            <ChevronRight
              size={13}
              style={{ transform: open ? "rotate(90deg)" : undefined }}
            />
            {content}
          </button>
        ) : (
          <span className="sc-leaf">{content}</span>
        )}
        <button
          className="sc-path"
          title={t("Copy path ", "复制路径 ", "複製路徑 ") + path}
          onClick={() => copy(path)}
        >
          <Link2 size={13} />
        </button>
      </div>
      {open && count > 0 && (
        <>
          <div className="sc-children">
            {entries.slice(0, limit).map(([key, v]) => (
              <Tree
                key={key}
                value={v}
                label={array ? key : JSON.stringify(key)}
                path={childPath(key)}
                copy={copy}
              />
            ))}
            {limit < count && (
              <button
                className="sc-button"
                onClick={() => setLimit(limit + 64)}
              >
                {t(
                  "Show more · " + (count - limit) + " remaining",
                  "显示更多 · 还剩 " + (count - limit) + " 项",
                  "顯示更多 · 還有 " + (count - limit) + " 項",
                )}
              </button>
            )}
          </div>
          <span className="sc-muted sc-leaf">{end}</span>
        </>
      )}
    </div>
  );
}
