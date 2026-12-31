import { useI18n } from "@/lib/i18n";
import { createElement, useMemo, useState, type ReactNode } from "react";

const safe = new Set(
  "p div b strong i em u s del sub sup br code pre kbd blockquote h1 h2 h3 h4 h5 h6 ul ol li".split(
    " ",
  ),
);
const skip = new Set(
  "script style noscript template title iframe object embed link meta base img audio video source canvas input button textarea select".split(
    " ",
  ),
);

/** Inert template content is never connected to the document. Build fresh React nodes without attributes. */
export function richContent(html: string): ReactNode {
  if (!html || html.length > 128 * 1024 || typeof document === "undefined")
    return null;
  let count = 0,
    hasText = false;
  function visit(node: Node, depth: number): ReactNode {
    if (++count > 4096 || depth > 32) throw Error("Rich text limit");
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue ?? "";
      if (text.trim()) hasText = true;
      return text;
    }
    if (!(
      node.nodeType === Node.ELEMENT_NODE ||
      node.nodeType === Node.DOCUMENT_FRAGMENT_NODE
    ))
      return null;
    const el = node as Element;
    if (el.namespaceURI && el.namespaceURI !== "http://www.w3.org/1999/xhtml")
      return null;
    const tag = el.localName;
    if (skip.has(tag)) return null;
    const key = count;
    if (tag === "br") return createElement("br", { key });
    const children = Array.from(node.childNodes, (c) => visit(c, depth + 1));
    return safe.has(tag) ? createElement(tag, { key }, children) : children;
  }
  try {
    const template = document.createElement("template");
    template.innerHTML = html;
    const result = visit(template.content, 0);
    return hasText ? result : null;
  } catch {
    return null;
  }
}
export function RichText({
  html,
  initial,
  children,
}: {
  html: string;
  initial: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const content = useMemo(() => richContent(html), [html]);
  const [rich, setRich] = useState(initial);
  if (!content) return children;
  return (
    <>
      <div className="sc-actions">
        <button
          className="sc-button"
          aria-pressed={rich}
          onClick={() => setRich(true)}
        >
          {t("Formatted", "富文本", "格式化文字")}
        </button>
        <button
          className="sc-button"
          aria-pressed={!rich}
          onClick={() => setRich(false)}
        >
          {t("Text & tools", "文本与工具", "文字與工具")}
        </button>
      </div>
      {rich ? <div className="sc-rich">{content}</div> : children}
    </>
  );
}
