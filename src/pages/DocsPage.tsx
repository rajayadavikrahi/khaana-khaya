import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { teleManas } from "../../config/helplines";
import { BrandMark } from "../components/BrandMark";
import { Icon } from "../components/Icon";
import { ThemeToggle } from "../components/ThemeToggle";
import { docGroups, docs, sectionText, type Block, type DocSection } from "../../shared/docs";

/** /docs: help for everyone, with search, a contents list that follows your scroll, and shareable links. */

const suggestions = ["ring", "microphone", "iPhone", "delete", "quiet hours"];

function terms(q: string): string[] {
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
}

const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Matches from the start of a word, so "ring" finds "ring" and "rings" but not "during". */
const wordStart = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w)}`, "iu");

function matches(s: DocSection, words: string[]): boolean {
  const text = sectionText(s);
  return words.every((w) => wordStart(w).test(text));
}

function Hl({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return <>{text}</>;
  const re = new RegExp(`((?<![\\p{L}\\p{N}])(?:${words.map(escapeRe).join("|")}))`, "giu");
  const parts = text.split(re);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="bg-haldi/70 text-ink">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function BlockView({ b, words }: { b: Block; words: string[] }) {
  switch (b.t) {
    case "p":
      return (
        <p className="max-w-[68ch]">
          <Hl text={b.text} words={words} />
        </p>
      );
    case "tip":
      return (
        <aside className="max-w-[68ch] border-l-4 border-accent bg-accent-soft px-4 py-3">
          <span className="font-medium">Tip: </span>
          <Hl text={b.text} words={words} />
        </aside>
      );
    case "steps":
      return (
        <ol className="grid max-w-[68ch] gap-3">
          {b.items.map((it, i) => (
            <li key={it} className="flex gap-3">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center border border-accent font-mono text-small text-accent-text">
                {i + 1}
              </span>
              <span className="pt-0.5">
                <Hl text={it} words={words} />
              </span>
            </li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="grid max-w-[68ch] gap-2">
          {b.items.map((it) => (
            <li key={it} className="flex gap-3">
              <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 bg-accent" />
              <span>
                <Hl text={it} words={words} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <dl className="max-w-[68ch] border border-line">
          {b.rows.map(([k, v]) => (
            <div key={k} className="grid gap-1 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6">
              <dt className="font-medium">
                <Hl text={k} words={words} />
              </dt>
              <dd className="text-fg-muted">
                <Hl text={v} words={words} />
              </dd>
            </div>
          ))}
        </dl>
      );
    case "link":
      return (
        <p>
          <a href={b.href} className="btn btn-line">
            {b.label}
            <Icon name="arrow" size={18} />
          </a>
        </p>
      );
  }
}

function CopyLink({ id, title }: { id: string; title: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className="inline-flex min-h-9 items-center gap-1.5 px-2 text-small text-fg-muted hover:text-fg"
      aria-label={`Copy link to “${title}”`}
      onClick={() => {
        const url = `${window.location.origin}/docs#${id}`;
        void navigator.clipboard.writeText(url).then(
          () => setCopied(true),
          () => setCopied(false),
        );
        history.replaceState(null, "", `#${id}`);
      }}
    >
      <Icon name={copied ? "check" : "link"} size={16} />
      <span aria-live="polite">{copied ? "Copied" : ""}</span>
    </button>
  );
}

function Contents({ active, visibleIds, onPick }: { active: string | null; visibleIds: Set<string>; onPick?: () => void }) {
  return (
    <nav aria-label="Contents" className="grid gap-5">
      {docGroups.map((g) => {
        const items = docs.filter((d) => d.group === g && visibleIds.has(d.id));
        if (items.length === 0) return null;
        return (
          <div key={g}>
            <p className="px-3 text-small font-medium text-fg">{g}</p>
            <ul className="mt-1 grid">
              {items.map((d) => (
                <li key={d.id}>
                  <a
                    href={`#${d.id}`}
                    onClick={onPick}
                    aria-current={active === d.id ? "location" : undefined}
                    className={`block border-l-2 px-3 py-1.5 text-small transition-colors ${active === d.id ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg"}`}
                  >
                    {d.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function SearchBox({ q, setQ, inputRef, id }: { q: string; setQ: (v: string) => void; inputRef?: RefObject<HTMLInputElement | null> | undefined; id: string }) {
  return (
    <div className="flex items-center border border-line-strong bg-bg focus-within:border-accent focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
      <Icon name="search" size={18} className="ml-3 text-fg-muted" />
      <label htmlFor={id} className="sr-only">
        Search help
      </label>
      <input
        ref={inputRef}
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search help"
        autoComplete="off"
        className="min-h-11 min-w-0 flex-1 bg-transparent px-2 outline-none focus-visible:outline-none"
      />
      <kbd aria-hidden="true" className="mr-2 hidden border border-line px-1.5 font-mono text-[0.6875rem] text-fg-muted lg:inline">
        /
      </kbd>
    </div>
  );
}

export function DocsPage() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const [active, setActive] = useState<string | null>(docs[0]?.id ?? null);
  const [menuOpen, setMenuOpen] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const words = useMemo(() => terms(q), [q]);
  const shown = useMemo(() => docs.filter((d) => matches(d, words)), [words]);
  const shownIds = useMemo(() => new Set(shown.map((d) => d.id)), [shown]);

  useEffect(() => {
    document.title = "Help and docs · Khaana Khaya?";
  }, []);

  // Keep the search in the address bar, so a search can be shared.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (q.trim()) url.searchParams.set("q", q.trim());
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }, [q]);

  // Open at the linked section.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  // "/" jumps to search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.key !== "/" || (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)))) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Contents follows your scroll.
  useEffect(() => {
    const els = shown.map((d) => document.getElementById(d.id)).filter((x): x is HTMLElement => x !== null);
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).toSorted((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, [shown]);

  const body: ReactNode[] = shown.map((d, i) => {
    const groupHead = i === 0 || shown[i - 1]?.group !== d.group;
    return (
      <section key={d.id} id={d.id} aria-labelledby={`${d.id}-title`} className="scroll-mt-24">
        {groupHead && <p className="mb-4 border-t border-line pt-10 text-small font-medium text-accent-text">{d.group}</p>}
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${d.id}-title`} className="text-h3 font-light leading-tight">
            <Hl text={d.title} words={words} />
          </h2>
          <CopyLink id={d.id} title={d.title} />
        </div>
        <p className="mt-1 text-fg-muted">
          <Hl text={d.summary} words={words} />
        </p>
        <div className="mt-5 grid gap-4">
          {d.blocks.map((b, i) => (
            <BlockView key={i} b={b} words={words} />
          ))}
        </div>
      </section>
    );
  });

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <a href="#docs-main" className="skip-link">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <a href="/" className="flex items-center gap-2 font-medium" aria-label="Khaana Khaya? home">
              <BrandMark size={26} />
              <span className="hidden sm:inline" aria-hidden="true">
                Khaana Khaya?
              </span>
            </a>
            <span aria-hidden="true" className="text-line-strong">
              /
            </span>
            <span>Docs</span>
          </div>
          <div className="flex items-center gap-2">
            <a href="/" className="hidden px-2 py-2 text-fg-muted hover:text-fg sm:inline">
              Try the call
            </a>
            <a href="/app" className="btn btn-primary min-h-10 px-4 text-small">
              Open the app
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
        <aside className="sticky top-[57px] hidden h-[calc(100dvh-57px)] overflow-y-auto py-8 pr-2 lg:block" aria-label="Help navigation">
          <SearchBox q={q} setQ={setQ} inputRef={search} id="docs-search" />
          <div className="mt-6">
            <Contents active={active} visibleIds={shownIds} />
          </div>
        </aside>

        <main id="docs-main" tabIndex={-1} className="min-w-0 py-8 outline-none lg:py-12">
          <h1 className="text-h2 font-light leading-tight tracking-[-0.03em]">Help and docs</h1>
          <p className="mt-2 max-w-[60ch] text-fg-muted">How Khaana Khaya works, for you and for Mummy. Plain answers, no jargon.</p>

          <div className="mt-6 grid gap-3 lg:hidden">
            <SearchBox q={q} setQ={setQ} id="docs-search-mobile" />
            <div className="border border-line">
              <button type="button" className="flex min-h-11 w-full items-center justify-between px-4" aria-expanded={menuOpen} aria-controls="docs-contents-mobile" onClick={() => setMenuOpen((x) => !x)}>
                Contents
                <Icon name={menuOpen ? "close" : "menu"} size={18} />
              </button>
              {menuOpen && (
                <div id="docs-contents-mobile" className="border-t border-line py-4">
                  <Contents active={active} visibleIds={shownIds} onPick={() => setMenuOpen(false)} />
                </div>
              )}
            </div>
          </div>

          {words.length > 0 && (
            <p className="mt-6 flex flex-wrap items-center gap-3 text-fg-muted" role="status">
              {shown.length === 0 ? "No pages match." : `${shown.length} ${shown.length === 1 ? "page matches" : "pages match"} “${q.trim()}”.`}
              <button type="button" className="underline underline-offset-4 hover:text-fg" onClick={() => setQ("")}>
                Clear search
              </button>
            </p>
          )}

          {shown.length === 0 ? (
            <div className="mt-6 border border-line p-8 text-center">
              <p className="text-lead">Nothing about “{q.trim()}” yet.</p>
              <p className="mt-1 text-fg-muted">Try one of these:</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {suggestions.map((s) => (
                  <button key={s} type="button" className="border border-line-strong px-3 py-1.5 hover:border-accent" onClick={() => setQ(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-2 grid gap-12">{body}</div>
          )}

          <footer className="mt-16 border-t border-line pt-6 text-small text-fg-muted">
            <p>
              Not okay? {teleManas.name} is free, any time:{" "}
              <a className="text-fg underline underline-offset-4" href={teleManas.telLinks[0]}>
                {teleManas.shortNumber}
              </a>
              .{" "}
              <a className="underline underline-offset-4 hover:text-fg" href="https://github.com/rajayadavikrahi/khaana-khaya" target="_blank" rel="noopener noreferrer">
                Source code
              </a>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
