import { useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "./ui";
import { translate, type Locale } from "./i18n";

const isTauri = "__TAURI_INTERNALS__" in window;

function CodeBlock({ children, locale }: { children: ReactNode; locale: Locale }) {
  const code = useRef<HTMLPreElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code.current?.textContent ?? "");
      setCopyState("copied");
    } catch { setCopyState("failed"); }
  }
  return <div className="markdown-code-block">
    <div className="markdown-code-actions"><Button variant="ghost" onClick={() => void copy()}>
      {translate(locale, copyState === "copied" ? "codeCopied" : copyState === "failed" ? "codeCopyFailed" : "copyCode")}
    </Button></div>
    <pre ref={code}>{children}</pre>
  </div>;
}

export function MarkdownMessage({ children, locale = "ru" }: { children: string; locale?: Locale }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          pre: ({ children: content }) => <CodeBlock locale={locale}>{content}</CodeBlock>,
          table: ({ children: content }) => <div className="markdown-table-scroll"><table>{content}</table></div>,
          a: ({ href, children: label }) => <a href={href} onClick={(event) => {
            if (isTauri && href) {
              event.preventDefault();
              if (/^(https?:|mailto:)/i.test(href)) void openUrl(href);
            }
          }} target="_blank" rel="noreferrer">{label}</a>,
        }}
      >{children}</ReactMarkdown>
    </div>
  );
}
