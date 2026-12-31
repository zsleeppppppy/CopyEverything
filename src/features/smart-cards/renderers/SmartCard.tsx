import { useI18n, type Language } from "@/lib/i18n";
import {
  actionError,
  mathHint,
  transformationLabels,
  lineCount,
} from "./labels";
import { lazy, memo, Suspense, useEffect, useMemo, useState } from "react";
import {
  Braces,
  Clipboard,
  Copy,
  Eye,
  GitCompareArrows,
  Link2,
} from "lucide-react";
import { clipBridge } from "@/lib/bridge";
import type { CardProps } from "@/types/actions";
import { detectContentType, type DetectionResult } from "../registry";
import { nearestTailwind } from "../detectors/color";
import { nextRuns } from "../detectors/cron";
import { formatJSON } from "../detectors/json";
import { transformations } from "../detectors/plain";
import { relativeTime } from "../detectors/timestamp";
import { Tree } from "./Tree";
import { ImageCard, FileCard } from "./ImageCard";
import { RichText } from "./RichText";
import "./smart.css";

const Highlight = lazy(() => import("./Highlight"));
type Meta<T extends DetectionResult["type"]> = Extract<
  DetectionResult,
  { type: T }
>["meta"];
type WithCopy = { copy: (text: string) => void };
const timeString = (ms: number, lang: Language) =>
  new Date(ms).toLocaleString(lang, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
function useClock(step: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), step);
    return () => clearInterval(timer);
  }, [step]);
  return now;
}
function Code({ language, text }: { language: string; text: string }) {
  return (
    <Suspense fallback={<pre className="sc-pre">{text}</pre>}>
      <Highlight language={language} text={text} />
    </Suspense>
  );
}

function Fields({
  rows,
  copy,
}: { rows: [string, string, string?][] } & WithCopy) {
  const { t } = useI18n();
  return (
    <div className="sc-fields">
      {rows.map(([key, value, original = value]) => (
        <button
          key={key}
          className="sc-field"
          title={t("Copy ", "复制 ", "複製 ") + key}
          onClick={() => copy(original)}
        >
          <span>{key}</span>
          <code>{value}</code>
          <Copy size={13} />
        </button>
      ))}
    </div>
  );
}
function Contrast({
  value,
  dark,
  ink,
}: {
  value: number;
  dark?: boolean;
  ink: string;
}) {
  const { t } = useI18n();
  const level =
    value >= 7
      ? "AAA"
      : value >= 4.5
        ? "AA"
        : value >= 3
          ? t("AA Large", "AA 大字", "AA 大字")
          : t("Fail", "未通过", "未通過");
  return (
    <div
      className="sc-contrast"
      title={t(
        "WCAG 2.1 text contrast",
        "WCAG 2.1 文本对比度",
        "WCAG 2.1 文字對比度",
      )}
    >
      <span
        className="sc-sample"
        style={{
          background: dark ? "#09090B" : "#fff",
          color: ink,
        }}
      >
        Aa
      </span>
      <div>
        <small>
          {dark
            ? t("On black", "黑色背景", "黑色背景")
            : t("On white", "白色背景", "白色背景")}
        </small>
        <b>{value.toFixed(2)}:1</b>
      </div>
      <span
        className={
          "sc-score " + (value >= 4.5 ? "pass" : value >= 3 ? "large" : "fail")
        }
      >
        {level}
      </span>
    </div>
  );
}
function ColorCard({
  data,
  copy,
  compact,
}: { data: Meta<"color">; compact?: boolean } & WithCopy) {
  const { t } = useI18n();
  const tw = useMemo(() => nearestTailwind(data.hex), [data.hex]);
  return (
    <>
      <button
        className={"sc-swatch" + (data.hex.length > 7 ? " translucent" : "")}
        title={t("Copy HEX", "复制 HEX", "複製 HEX")}
        onClick={() => copy(data.hex)}
      >
        <span
          style={{
            backgroundColor: data.hex,
            color: data.onBlack > data.onWhite ? "#09090B" : "#fff",
          }}
        >
          <b>{data.hex}</b>
          <Copy size={16} />
        </span>
      </button>
      <Fields
        copy={copy}
        rows={[
          ["RGB", data.rgb],
          ["HSL", data.hsl],
          ["OKLCH", data.oklch],
        ]}
      />
      <div className="sc-spread">
        <h4>
          {t(
            "Nearest Tailwind",
            "最接近的 Tailwind 颜色",
            "最接近的 Tailwind 顏色",
          )}
        </h4>
        <div className="sc-actions">
          <button
            className="sc-button"
            title={t(
              "Copy Tailwind token",
              "复制 Tailwind 色号",
              "複製 Tailwind 色碼",
            )}
            onClick={() => copy(tw.name)}
          >
            <i className="sc-mini" style={{ backgroundColor: tw.hex }} />
            {tw.name}
          </button>
          <button
            className="sc-button"
            title={t(
              "Copy nearest HEX",
              "复制相近的 HEX 色值",
              "複製相近的 HEX 色碼",
            )}
            onClick={() => copy(tw.hex)}
          >
            {tw.hex}
          </button>
          <button
            className="sc-button"
            title={t("Copy CSS variable", "复制 CSS 变量", "複製 CSS 變數")}
            onClick={() => copy("var(--color-" + tw.name + ")")}
          >
            var()
          </button>
        </div>
      </div>
      {!compact && (
        <section>
          <h4>
            {t("Contrast · WCAG 2.1", "对比度 · WCAG 2.1", "對比度 · WCAG 2.1")}
          </h4>
          <div className="sc-contrasts">
            <Contrast value={data.onWhite} ink={data.hex} />
            <Contrast value={data.onBlack} dark ink={data.hex} />
          </div>
        </section>
      )}
    </>
  );
}
function TimeCard({ data, copy }: { data: Meta<"timestamp"> } & WithCopy) {
  const { lang, t } = useI18n();
  const now = useClock(1000);
  return (
    <>
      <h3>{relativeTime(data.ms, now, lang)}</h3>
      <Fields
        copy={copy}
        rows={[
          [t("Local", "本地时间", "當地時間"), timeString(data.ms, lang)],
          [
            "UTC",
            lang === "en"
              ? new Date(data.ms).toUTCString()
              : new Date(data.ms).toLocaleString(lang, {
                  dateStyle: "medium",
                  timeStyle: "medium",
                  timeZone: "UTC",
                }),
            new Date(data.ms).toUTCString(),
          ],
          [t("Seconds", "秒", "秒"), String(data.seconds)],
          [t("Millis", "毫秒", "毫秒"), String(data.ms)],
          ["ISO 8601", data.iso],
        ]}
      />
    </>
  );
}
function TokenCard({ data, copy }: { data: Meta<"jwt"> } & WithCopy) {
  const { lang, t } = useI18n();
  const now = useClock(1000);
  const expired = data.expires !== null && data.expires <= now;
  let status: string;
  if (data.validFrom !== null && data.validFrom > now) {
    const relative = relativeTime(data.validFrom, now, lang);
    status = t("Active " + relative, relative + "生效", relative + "生效");
  } else if (data.expires === null) {
    status = t("No expiration", "未设置过期时间", "未設定到期時間");
  } else if (expired) {
    const relative = relativeTime(data.expires, now, lang);
    status = t("Expired " + relative, relative + "过期", relative + "過期");
  } else {
    status =
      t("Valid until ", "有效期至 ", "有效期限至 ") +
      timeString(data.expires, lang);
  }
  return (
    <>
      <div className="sc-spread">
        <h3>{data.algorithm}</h3>
        <b className={expired ? "sc-warn" : "sc-muted"}>{status}</b>
      </div>
      <p className="sc-muted">
        {t(
          "Time claims only · Signature unverified",
          "仅检查时间声明 · 未验证签名",
          "僅檢查時間宣告 · 未驗證簽章",
        )}
      </p>
      <Fields
        copy={copy}
        rows={[
          ...(data.issued === null
            ? []
            : [
                [
                  t("Issued · iat", "签发 · iat", "核發 · iat"),
                  timeString(data.issued, lang),
                ] as [string, string],
              ]),
          ...(data.expires === null
            ? []
            : [
                [
                  t("Expiry · exp", "过期 · exp", "到期 · exp"),
                  timeString(data.expires, lang),
                ] as [string, string],
              ]),
        ]}
      />
      <section>
        <h4>{t("Header", "标头", "標頭")}</h4>
        <Code language="JSON" text={formatJSON(data.header)} />
      </section>
      <section>
        <div className="sc-spread">
          <h4>{t("Payload", "载荷", "承載資料")}</h4>
          <button className="sc-button" onClick={() => copy(data.payload)}>
            <Copy size={13} />
            {t("Copy payload", "复制载荷", "複製承載資料")}
          </button>
        </div>
        <Code language="JSON" text={formatJSON(data.payload)} />
      </section>
    </>
  );
}
function ScheduleCard({ data, copy }: { data: Meta<"cron"> } & WithCopy) {
  const { lang, t } = useI18n();
  const now = useClock(10000);
  const minute = Math.floor(now / 60000);
  const runs = useMemo(
    () => nextRuns(data, new Date(minute * 60000)),
    [minute, data],
  );
  return (
    <>
      <h3>
        <code>{data.expression}</code>
      </h3>
      <div>
        <span lang="en">{data.en}</span>
        <p className="sc-muted" lang={lang === "zh-TW" ? "zh-TW" : "zh-CN"}>
          {lang === "zh-TW" ? data.tw : data.zh}
        </p>
      </div>
      <section>
        <h4>
          {t("Next runs", "接下来的执行时间", "接下來的執行時間")} ·{" "}
          {Intl.DateTimeFormat().resolvedOptions().timeZone}
        </h4>
        {runs.length ? (
          <Fields
            copy={copy}
            rows={runs.map((date, i) => [
              "#" + (i + 1),
              timeString(+date, lang),
            ])}
          />
        ) : (
          <p className="sc-warn">
            {t(
              "No matching calendar date",
              "没有符合条件的日期",
              "沒有符合條件的日期",
            )}
          </p>
        )}
      </section>
    </>
  );
}
function JsonCard({
  text,
  data,
  copy,
  compare,
}: { text: string; data: Meta<"json">; compare?: () => void } & WithCopy) {
  const { t } = useI18n();
  const [tree, setTree] = useState(true);
  return (
    <>
      <div className="sc-actions">
        <button className="sc-button" onClick={() => setTree(!tree)}>
          <Eye size={14} />
          {tree
            ? t("Source", "原文", "原文")
            : t("Tree", "树形视图", "樹狀檢視")}
        </button>
        <button className="sc-button" onClick={() => copy(formatJSON(text))}>
          <Braces size={14} />
          {t("Copy pretty", "格式化复制", "格式化後複製")}
        </button>
        <button
          className="sc-button"
          onClick={() => copy(formatJSON(text, false))}
        >
          <Copy size={14} />
          {t("Minify", "压缩复制", "壓縮後複製")}
        </button>
        {compare && <CompareButton compare={compare} />}
      </div>
      {tree ? (
        <div className="sc-json">
          <Tree copy={copy} value={data.value} />
        </div>
      ) : (
        <Code language="JSON" text={text} />
      )}
    </>
  );
}
function UrlCard({
  text,
  data,
  copy,
}: { text: string; data: Meta<"url"> } & WithCopy) {
  const { t } = useI18n();
  const [limit, setLimit] = useState(64);
  return (
    <>
      <h3>{data.host}</h3>
      <div className="sc-pre">{text}</div>
      <div className="sc-actions">
        <button className="sc-button featured" onClick={() => copy(data.clean)}>
          <Link2 size={14} />
          {t("Copy clean URL", "复制干净链接", "複製乾淨連結")}
        </button>
        <span className="sc-muted">
          {data.removedCount
            ? t(
                data.removedCount +
                  " tracker" +
                  (data.removedCount === 1 ? "" : "s") +
                  " removed",
                "已移除 " + data.removedCount + " 个跟踪参数",
                "已移除 " + data.removedCount + " 個追蹤參數",
              )
            : t("No trackers found", "未发现跟踪参数", "未發現追蹤參數")}
        </span>
      </div>
      <Fields
        copy={copy}
        rows={[
          [t("Protocol", "协议", "通訊協定"), data.protocol],
          [t("Path", "路径", "路徑"), data.path],
          ...(data.hash
            ? [[t("Hash", "片段", "片段"), data.hash] as [string, string]]
            : []),
        ]}
      />
      {!!data.params.length && (
        <section>
          <h4>
            {t("Query parameters", "查询参数", "查詢參數")} ·{" "}
            {data.params.length}
          </h4>
          <table className="sc-query">
            <tbody>
              {data.params.slice(0, limit).map(({ key, value, tracker }, i) => (
                <tr key={i} className={tracker ? "sc-tracker" : undefined}>
                  <th>{key || "∅"}</th>
                  <td>
                    <button
                      title={t(
                        "Copy parameter value",
                        "复制参数值",
                        "複製參數值",
                      )}
                      onClick={() => copy(value)}
                    >
                      {value || "∅"}
                    </button>
                  </td>
                  <td>{tracker && t("Removed", "已移除", "已移除")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {limit < data.params.length && (
            <button className="sc-button" onClick={() => setLimit(limit + 64)}>
              {t("Show more parameters", "显示更多参数", "顯示更多參數")}
            </button>
          )}
        </section>
      )}
    </>
  );
}
function CompareButton({ compare }: { compare: () => void }) {
  const { t } = useI18n();
  return (
    <button className="sc-button" onClick={compare}>
      <GitCompareArrows size={14} />
      {t("Compare", "对比", "比對")}
    </button>
  );
}
function TextCard({ item, notify, onCompare, compact }: CardProps) {
  const { t } = useI18n();
  const labels = transformationLabels(t);
  const text = item.textContent;
  const data = useMemo(() => detectContentType(text), [text]);
  const [encoded, setEncoded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const copy = (value: string) =>
    void clipBridge
      .copyText(value)
      .then(() =>
        notify(t("Copied to clipboard", "已复制到剪贴板", "已複製到剪貼簿")),
      )
      .catch((error: unknown) => notify(actionError(error, t)));
  const compare =
    compact || item.isSensitive ? undefined : () => onCompare(item);
  switch (data.type) {
    case "color":
      return <ColorCard data={data.meta} copy={copy} compact={compact} />;
    case "timestamp":
      return <TimeCard data={data.meta} copy={copy} />;
    case "jwt":
      return <TokenCard data={data.meta} copy={copy} />;
    case "cron":
      return <ScheduleCard data={data.meta} copy={copy} />;
    case "json":
      return (
        <JsonCard data={data.meta} copy={copy} text={text} compare={compare} />
      );
    case "url":
      return <UrlCard data={data.meta} text={text} copy={copy} />;
    case "math":
      return (
        <>
          <div className="sc-pre">{text}</div>
          <button
            className="sc-math"
            title={t("Copy result", "复制结果", "複製結果")}
            onClick={() => copy(data.meta.result)}
          >
            <span>
              <small>{mathHint(data.meta.hint, t)}</small>
              <b>{data.meta.result}</b>
            </span>
            <Copy size={17} />
          </button>
        </>
      );
    case "base64":
      return (
        <>
          <div className="sc-spread">
            <h4>
              {encoded
                ? t("Encoded", "编码内容", "編碼內容")
                : t("Decoded UTF-8", "解码结果 · UTF-8", "解碼結果 · UTF-8")}
            </h4>
            <div className="sc-actions">
              <button
                className="sc-button"
                onClick={() => setEncoded(!encoded)}
              >
                {encoded
                  ? t("Decode", "解码", "解碼")
                  : t("Show Base64", "显示 Base64", "顯示 Base64")}
              </button>
              <button
                className="sc-button"
                onClick={() => copy(encoded ? text : data.meta.decoded)}
              >
                <Clipboard size={14} />
                {encoded
                  ? t("Copy Base64", "复制 Base64", "複製 Base64")
                  : t("Copy decoded", "复制解码结果", "複製解碼結果")}
              </button>
            </div>
          </div>
          <pre className="sc-pre">{encoded ? text : data.meta.decoded}</pre>
        </>
      );
    case "code":
      return (
        <>
          <div className="sc-spread">
            <h4>
              {data.meta.language} · {lineCount(data.meta.lines, t)}
            </h4>
            {compare && <CompareButton compare={compare} />}
          </div>
          <Code text={text} language={data.meta.language} />
        </>
      );
    case "plain":
      return (
        <>
          <div className="sc-spread">
            <span className="sc-muted">
              {data.meta.chars} {t("chars", "字符", "字元")} · {data.meta.words}{" "}
              {t("words", "词", "詞")} · {lineCount(data.meta.lines, t)}
            </span>
            {compare && <CompareButton compare={compare} />}
          </div>
          <div className="sc-text">
            {expanded ? text : text.slice(0, 64000)}
          </div>
          {!expanded && text.length > 64000 && (
            <button className="sc-button" onClick={() => setExpanded(true)}>
              {t("Show full text", "显示全文", "顯示全文")}
            </button>
          )}
          <section>
            <h4>{t("Transform & copy", "转换并复制", "轉換並複製")}</h4>
            <div className="sc-actions">
              {Object.entries(transformations).map(([name, apply]) => (
                <button
                  key={name}
                  className="sc-button"
                  onClick={() => copy(apply(text))}
                >
                  {labels[name as keyof typeof labels]}
                </button>
              ))}
            </div>
          </section>
        </>
      );
  }
}
export const SmartCard = memo(function SmartCard(props: CardProps) {
  const { item, compact } = props;
  return (
    <div key={item.id} className={"sc-card" + (compact ? " sc-compact" : "")}>
      {item.kind === "image" ? (
        <ImageCard {...props} />
      ) : item.kind === "file" ? (
        <FileCard {...props} />
      ) : item.kind === "html" && typeof item.previewMeta.html === "string" ? (
        <RichText
          html={item.previewMeta.html}
          initial={item.detectedType === "plain"}
        >
          <TextCard {...props} />
        </RichText>
      ) : (
        <TextCard {...props} />
      )}
    </div>
  );
});
