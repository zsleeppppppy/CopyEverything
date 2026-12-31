import { actionError } from "../renderers/labels";
import { useI18n, categoryLabel } from "@/lib/i18n";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Columns2, Copy, Rows2 } from "lucide-react";
import type { ClipItem } from "@/types/clip";
import { clipBridge } from "@/lib/bridge";
import { formatJSON, parseJSON } from "../detectors/json";
import { Dialog } from "./Dialog";
import { compareText, type DiffLine } from "./comparison";

function Cell({ line, sign }: { line?: DiffLine; sign: string }) {
  if (!line) return <div className="sc-empty-line" />;
  const { text, words, n } = line;
  return (
    <div
      className={
        "sc-cell " + (sign === "+" ? "add" : sign === "-" ? "del" : "")
      }
    >
      <span>{n}</span>
      <span>{sign}</span>
      <code>
        {words
          ? words.map((w, i) =>
              w.changed ? <mark key={i}>{w.text}</mark> : w.text,
            )
          : text}
      </code>
    </div>
  );
}
export function DiffModal({
  left,
  right,
  onClose,
}: {
  left: ClipItem;
  right: ClipItem;
  onClose: () => void;
}) {
  const { lang, t } = useI18n();
  const [swap, setSwap] = useState(false);
  const [unified, setUnified] = useState(false);
  const [words, setWords] = useState(true);
  const [message, setMessage] = useState("");
  const [limit, setLimit] = useState(500);
  const [a, b] = swap ? [right, left] : [left, right];
  const json = useMemo(
    () =>
      !!(parseJSON(a.textContent.trim()) && parseJSON(b.textContent.trim())),
    [a, b],
  );
  const [normalized, setNormalized] = useState(json);
  const { rows, added, removed, patch } = useMemo(() => {
    const format = (text: string) =>
      json && normalized ? formatJSON(text) : text;
    return compareText(
      format(a.textContent),
      format(b.textContent),
      unified,
      words,
    );
  }, [a, b, json, normalized, unified, words]);
  function copy() {
    void clipBridge
      .copyText(patch)
      .then(() => setMessage(t("Patch copied", "已复制补丁", "已複製修補檔")))
      .catch((e: unknown) => setMessage(actionError(e, t)));
  }
  return (
    <Dialog
      title={t("Compare clips", "对比剪贴记录", "比對剪貼記錄")}
      onClose={onClose}
    >
      <div className="sc-tool-strip">
        <button
          className="sc-button"
          aria-pressed={!unified}
          onClick={() => setUnified(false)}
        >
          <Columns2 size={14} />
          {t("Side by side", "并排", "並排")}
        </button>
        <button
          className="sc-button"
          aria-pressed={unified}
          onClick={() => setUnified(true)}
        >
          <Rows2 size={14} />
          {t("Unified", "统一", "統一")}
        </button>
        <label>
          <input
            type="checkbox"
            checked={words}
            onChange={(e) => setWords(e.target.checked)}
          />{" "}
          {t("Word changes", "标出词语差异", "標示字詞差異")}
        </label>
        {json && (
          <label>
            <input
              type="checkbox"
              checked={normalized}
              onChange={(e) => setNormalized(e.target.checked)}
            />{" "}
            {t("Format JSON", "格式化 JSON", "格式化 JSON")}
          </label>
        )}
      </div>
      <div className="sc-diff-sources">
        <span>
          A &nbsp; {a.sourceApp || categoryLabel(a.detectedType, t)} ·{" "}
          {new Date(a.createdAt).toLocaleTimeString(lang)}
        </span>
        <button
          className="sc-button"
          title={t("Swap clips", "交换两条记录", "交換兩筆記錄")}
          onClick={() => {
            setSwap(!swap);
            setMessage("");
          }}
        >
          <ArrowLeftRight size={14} />
        </button>
        <span>
          B &nbsp; {b.sourceApp || categoryLabel(b.detectedType, t)} ·{" "}
          {new Date(b.createdAt).toLocaleTimeString(lang)}
        </span>
      </div>
      <div className="sc-diff">
        {rows.slice(0, limit).map(({ a, b, same }, i) => (
          <div key={i} className={"sc-diff-row" + (unified ? " unified" : "")}>
            {unified ? (
              <Cell line={a ?? b} sign={same ? " " : a ? "-" : "+"} />
            ) : (
              <>
                <Cell line={a} sign={same ? " " : "-"} />
                <Cell line={b} sign={same ? " " : "+"} />
              </>
            )}
          </div>
        ))}
        {rows.length > limit && (
          <button className="sc-button" onClick={() => setLimit(limit + 500)}>
            {t(
              "Show more · " + (rows.length - limit) + " remaining",
              "显示更多 · 还剩 " + (rows.length - limit) + " 行",
              "顯示更多 · 還有 " + (rows.length - limit) + " 行",
            )}
          </button>
        )}
      </div>
      <div className="sc-tool-footer">
        <strong
          className="sc-plus"
          title={t("Lines added", "新增行", "新增行")}
        >
          +{added}
        </strong>
        <strong
          className="sc-minus"
          title={t("Lines removed", "删除行", "刪除行")}
        >
          −{removed}
        </strong>
        <span role="status" className="sc-status">
          {!patch ? t("Identical contents", "内容相同", "內容相同") : message}
        </span>
        <button className="sc-button" disabled={!patch} onClick={copy}>
          <Copy size={14} />
          {t("Copy patch", "复制补丁", "複製修補檔")}
        </button>
      </div>
    </Dialog>
  );
}
