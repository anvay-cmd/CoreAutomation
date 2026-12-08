import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Globe, RotateCw } from "lucide-react";
import { m } from "../paraglide/messages.js";
import { Button, IconButton, Spinner } from "./ui";

export interface BrowserPageState {
  id: string;
  url?: string;
  title?: string;
  loading?: boolean;
  error?: string;
}

const post = (request: { op: string; id: string; url?: string; x?: number; y?: number; width?: number; height?: number }) =>
  window.ipc?.postMessage(`browser:${JSON.stringify(request)}`);

export const closeBrowserView = (id: string) => post({ op: "close", id });

export function browserAddress(input: string): string {
  const text = input.trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/\S*)?$/i.test(text)) return `http://${text}`;
  if (/^[^\s/]+\.[^\s/]+(\/\S*)?$/.test(text)) return `https://${text}`;
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

function covered(target: HTMLElement): boolean {
  const area = target.getBoundingClientRect();
  for (const layer of document.body.children) {
    if (!(layer instanceof HTMLElement) || layer.id === "root" || layer.contains(target)) continue;
    for (const element of [layer, ...layer.querySelectorAll<HTMLElement>("*")]) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.left < area.right && rect.right > area.left && rect.top < area.bottom && rect.bottom > area.top) return true;
    }
  }
  return false;
}

export function BrowserTab({ id, url, page, onNavigate }: {
  id: string;
  url: string;
  page: BrowserPageState | undefined;
  onNavigate: (url: string) => void;
}) {
  const native = "__ORX_BROWSER__" in window;
  const current = page?.url ?? url;
  const [draft, setDraft] = useState(current);
  const [editing, setEditing] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef(url);
  urlRef.current = url;
  const opened = url !== "";

  useEffect(() => {
    if (!editing) setDraft(current);
  }, [current, editing]);

  useEffect(() => {
    if (!opened) inputRef.current?.focus();
  }, [opened]);

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!native || !opened || !view) return;
    let frame = 0;
    const place = () => {
      const rect = view.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1 || covered(view)) {
        post({ op: "hide", id });
        return;
      }
      const zoom = Number(document.documentElement.style.getPropertyValue("--desktop-page-zoom")) || 1;
      post({ op: "show", id, url: urlRef.current, x: rect.left * zoom, y: rect.top * zoom, width: rect.width * zoom, height: rect.height * zoom });
    };
    const settle = () => {
      place();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(place); });
    };
    const resized = new ResizeObserver(place);
    resized.observe(view);
    const layers = new MutationObserver(settle);
    layers.observe(document.body, { childList: true });
    window.addEventListener("resize", place);
    window.addEventListener("orx:page-zoom", settle);
    place();
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      layers.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("orx:page-zoom", settle);
      post({ op: "hide", id });
    };
  }, [native, opened, id]);

  const go = (target: string) => {
    if (!target) return;
    setEditing(false);
    setDraft(target);
    inputRef.current?.blur();
    onNavigate(target);
    post({ op: "navigate", id, url: target });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        className="flex shrink-0 items-center gap-1 px-2 pb-2"
        onSubmit={(event) => { event.preventDefault(); go(browserAddress(draft)); }}
      >
        <IconButton type="button" aria-label={m.browser_back()} data-tip={m.browser_back()} disabled={!native || !opened} onClick={() => post({ op: "back", id })}>
          <ArrowLeft size={16} />
        </IconButton>
        <IconButton type="button" aria-label={m.browser_forward()} data-tip={m.browser_forward()} disabled={!native || !opened} onClick={() => post({ op: "forward", id })}>
          <ArrowRight size={16} />
        </IconButton>
        <IconButton type="button" aria-label={m.browser_reload()} data-tip={m.browser_reload()} disabled={!native || !opened} onClick={() => post({ op: "reload", id })}>
          {page?.loading ? <Spinner /> : <RotateCw size={15} />}
        </IconButton>
        <input
          ref={inputRef}
          className="h-8 min-w-0 flex-1 rounded-full border border-border-variant bg-surface px-3.5 text-sm text-text outline-none placeholder:text-muted focus-visible:border-border-strong"
          type="text"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={m.browser_address()}
          placeholder={m.browser_address()}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => { setEditing(true); event.target.select(); }}
          onBlur={() => setEditing(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            setDraft(current);
            event.currentTarget.blur();
          }}
        />
        <IconButton type="button" aria-label={m.browser_open_outside()} data-tip={m.browser_open_outside()} disabled={!current} onClick={() => window.open(current, "_blank", "noopener")}>
          <ExternalLink size={15} />
        </IconButton>
      </form>
      <div ref={viewRef} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 border-t border-t-border-variant p-6 text-center text-sm text-subtext">
        {page?.error ? (
          <p role="alert" className="m-0 max-w-sm text-text">{page.error}</p>
        ) : !opened ? (
          <>
            <Globe size={28} aria-hidden="true" className="text-muted" />
            <p className="m-0 max-w-sm">{m.browser_empty()}</p>
          </>
        ) : !native ? (
          <>
            <p className="m-0 max-w-sm">{m.browser_desktop_only()}</p>
            <Button onClick={() => window.open(current, "_blank", "noopener")}>{m.browser_open_outside()}</Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
