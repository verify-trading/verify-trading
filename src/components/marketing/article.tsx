import Link from "next/link";
import type { ReactNode } from "react";

import type { Block } from "@/lib/blog/posts";

const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Renders inline `[label](/href)` as internal Links and `[label](https://…)` as external source links; everything else stays plain text. */
export function renderInline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\((\/[^\s)]+|https:\/\/[^\s)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      m[2].startsWith("/") ? (
        <Link key={`${m.index}-${m[2]}`} href={m[2]} className="text-[var(--vt-blue)] hover:underline">
          {m[1]}
        </Link>
      ) : (
        <a key={`${m.index}-${m[2]}`} href={m[2]} target="_blank" rel="noopener noreferrer" className="text-[var(--vt-blue)] hover:underline">
          {m[1]}
        </a>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : text;
}

/** H2 headings become the table of contents. */
export const tocFromBlocks = (blocks: Block[]) =>
  blocks.filter((b): b is Extract<Block, { type: "h2" }> => b.type === "h2").map((b) => ({ id: slugify(b.text), label: b.text }));

/** Renders the typed blog blocks with readable article prose and clear H2 spacing. */
export function ArticleBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-6">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "h2":
            return (
              <h2
                key={i}
                id={slugify(block.text)}
                className="scroll-mt-24 pt-10 pb-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl first:pt-0"
              >
                {block.text}
              </h2>
            );
          case "h3":
            return (
              <h3 key={i} className="pt-6 text-xl font-semibold tracking-tight text-white">
                {block.text}
              </h3>
            );
          case "p":
            return (
              <p key={i} className="text-[17px] leading-8 text-slate-300">
                {renderInline(block.text)}
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-2.5 pl-6 text-[17px] leading-8 text-slate-300 marker:text-[var(--vt-coral)]">
                {block.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="list-decimal space-y-3 pl-6 text-[17px] leading-8 text-slate-300 marker:font-semibold marker:text-[var(--vt-coral)]">
                {block.items.map((item) => <li key={item}>{item}</li>)}
              </ol>
            );
          case "callout":
            return (
              <aside key={i} className="my-8 border-l-2 border-[var(--vt-amber)] pl-6 py-2 text-[17px] leading-8 text-slate-200">
                {renderInline(block.text)}
              </aside>
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto rounded-xl border border-white/[0.08]">
                <table className="w-full border-collapse text-[15px] leading-7">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-black/20 text-left">
                      {block.headers.map((h) => (
                        <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {block.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, c) => (
                          <td key={c} className={`px-4 py-2.5 align-top ${c === 0 ? "font-medium text-slate-100" : "text-slate-300"}`}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
