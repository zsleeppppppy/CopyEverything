import { useMemo } from "react";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import rust from "highlight.js/lib/languages/rust";
import bash from "highlight.js/lib/languages/bash";
import python from "highlight.js/lib/languages/python";
import css from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import sql from "highlight.js/lib/languages/sql";
import json from "highlight.js/lib/languages/json";

for (const [name, grammar] of Object.entries({
  JavaScript: javascript,
  TypeScript: typescript,
  Rust: rust,
  Shell: bash,
  Python: python,
  CSS: css,
  HTML: xml,
  SQL: sql,
  JSON: json,
}))
  hljs.registerLanguage(name.toLowerCase(), grammar);
export default function Highlight({
  text,
  language,
}: {
  text: string;
  language: string;
}) {
  const html = useMemo(
    () =>
      text.length <= 64000 && hljs.getLanguage(language)
        ? hljs.highlight(text, { language, ignoreIllegals: true }).value
        : null,
    [language, text],
  );
  // Only highlight.js markup is injected. Raw clip content always goes through React's text escaping.
  return (
    <pre className="sc-code">
      {html !== null ? (
        <>
          <span aria-hidden className="sc-gutter">
            {text
              .split("\n")
              .map((_, n) => n + 1)
              .join("\n")}
          </span>
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </>
      ) : (
        <code>{text}</code>
      )}
    </pre>
  );
}
