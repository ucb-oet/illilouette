// The page: a landing that opens a waterfall file, then the viewer with its keys. The view is kept in the URL's hash.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { EXAMPLES, type Example } from '../example';
import { readWaterfall, WaterfallError } from '../file/waterfall';
import { MemorySource } from '../model/memory';
import { fmt, objectName, segmentAt } from '../model/present';
import { Controller, useController, ZOOM_STEP } from './controller';
import { DetailPanel } from './DetailPanel';
import { Header } from './Header';
import { readKey } from './keys';
import { Help } from './Help';
import { formatLink, hasView, isLocal, LOCAL, parseLink, type ViewLink } from './link';
import { DETAIL_NAMES, detailOf } from './render';
import { loadThemeChoice, showTheme } from './theme';
import { ThemeButton } from './ThemeButton';
import { TimelineBar } from './TimelineBar';
import { Waterfall } from './Waterfall';

/** A link as read from the hash, with what of it could not be read. */
interface Parsed {
  link: ViewLink;
  problems: string[];
}

const initial = parseLink(location.hash);
// A link's theme shows without being kept, so that following one leaves the palette chosen for the next visit.
showTheme(initial.link.theme ?? loadThemeChoice());

// In a frame, as on a slide, the keys a presentation clicker sends go to the page around it, to change slides; the
// viewer has no use for them. Taken before anything else has the keys, so that they pass even while a file loads or
// the jump box has the focus.
if (window.parent !== window) {
  window.addEventListener(
    'keydown',
    (ev) => {
      if ((ev.key !== 'PageUp' && ev.key !== 'PageDown') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      ev.preventDefault();
      // Before the viewer's own listeners, which this one, added first, keeps them from: a slide's key does not count
      // as moving the view.
      ev.stopImmediatePropagation();
      if (!ev.repeat) window.parent.postMessage({ type: 'illilouette:key', key: ev.key }, '*');
    },
    { capture: true },
  );
}

/** A file as a link names it: its URL, or LOCAL and its name for one from disk. */
const fileName = (file: string) => (isLocal(file) ? file.slice(LOCAL.length) : file);

/** Reads a waterfall file, gzipped or not. */
async function read(file: File): Promise<MemorySource> {
  try {
    return new MemorySource(await readWaterfall(new Uint8Array(await file.arrayBuffer())));
  } catch (e) {
    throw new Error(e instanceof WaterfallError ? `${file.name}: ${e.message}` : `${file.name} could not be read: ${String(e)}`);
  }
}

/** The file open, and how a link names it. */
interface Opened {
  source: MemorySource;
  file: string;
}

/** A link to set on the file open; n tells one from the next, as the same link can be set again. */
export interface ToApply extends Parsed {
  n: number;
}

let applied = 0;

export function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [toApply, setToApply] = useState<ToApply | null>(null);
  // A link's view, held for the next file opened while none is open: its file is from disk, could not be fetched,
  // or is not named.
  const [held, setHeld] = useState<Parsed | null>(location.hash.length > 1 ? initial : null);
  // Read when a file has been read, which may be after the hash changed, as while the link's file downloads.
  const heldNow = useRef(held);
  heldNow.current = held;

  const open = async (file: File, origin: string) => {
    const source = await read(file);
    const held = heldNow.current;
    const wanted = held?.link.file;
    const problems = [...(held?.problems ?? [])];
    if (held && hasView(held.link) && wanted !== undefined && wanted !== origin) {
      problems.push(`The link's view was for ${fileName(wanted)}; it is set on ${file.name}.`);
    }
    setOpened({ source, file: origin });
    setToApply(held ? { ...held, problems, n: ++applied } : null);
    setHeld(null);
  };

  // A changed hash, as from the page around a frame changing its address, moves the view without a reload.
  useEffect(() => {
    const onHash = () => {
      const parsed = parseLink(location.hash);
      showTheme(parsed.link.theme ?? loadThemeChoice());
      const file = parsed.link.file;
      // Another file to fetch: the page opens it as it opens any link. The file the page is downloading, before any
      // is open, is not another.
      if (file !== undefined && !isLocal(file) && file !== (opened?.file ?? initial.link.file)) {
        location.reload();
        return;
      }
      if (!opened) {
        setHeld(parsed);
        return;
      }
      const problems = [...parsed.problems];
      if (file !== undefined && file !== opened.file) problems.push(`The link's view was for ${fileName(file)}; it is set on ${fileName(opened.file)}.`);
      setToApply({ ...parsed, problems, n: ++applied });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [opened]);

  const linked = initial.link.file;
  return opened ? (
    <Viewer
      key={opened.source.info.title + opened.source.info.rowCount}
      source={opened.source}
      file={opened.file}
      toApply={toApply}
      onOpen={(f) => open(f, LOCAL + f.name)}
    />
  ) : (
    <Landing onOpen={open} fetchFirst={linked !== undefined && !isLocal(linked) ? linked : undefined} held={held} />
  );
}

/** Fetches a trace; `arrived` gets a fraction, or null when the server does not say how large it is. */
async function fetchTrace(url: string, arrived: (fraction: number | null) => void): Promise<File> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (e) {
    // The browser gives no reason, by design; most often the server does not allow other sites to read the file.
    throw new Error(`${url} could not be fetched (${(e as Error).message}). A file on another site must allow it, by CORS.`);
  }
  if (!response.ok || !response.body) throw new Error(`${url} could not be fetched: ${response.status} ${response.statusText}.`);
  const size = Number(response.headers.get('content-length')) || 0;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    arrived(size ? Math.min(received / size, 1) : null);
  }
  return new File(chunks as BlobPart[], new URL(url, location.href).pathname.split('/').pop() || url);
}

/** Opening the first file, or the example, or the file a link names. Errors show here; the viewer's show in its
 *  status bar. */
function Landing({
  onOpen,
  fetchFirst,
  held,
}: {
  onOpen: (f: File, origin: string) => Promise<void>;
  fetchFirst?: string;
  held: Parsed | null;
}) {
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'file' | 'example' | 'link' | null>(null);
  /** Whether the list of examples is open, under its button. */
  const [menu, setMenu] = useState(false);
  const menuAnchor = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [arrived, setArrived] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const open = async (file: File | string, kind: 'file' | 'example' | 'link') => {
    setBusy(kind);
    setArrived(null);
    setError('');
    try {
      if (file instanceof File) await onOpen(file, LOCAL + file.name);
      else await onOpen(await fetchTrace(file, setArrived), file);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  useEffect(() => {
    if (fetchFirst) void open(fetchFirst, 'link');
  }, []);
  // The list takes the focus as it opens, so the arrow keys go through it; a click outside closes it. Before the next
  // paint, rather than after, so that a key or click straight after opening finds it ready.
  useLayoutEffect(() => {
    if (!menu) return;
    menuAnchor.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onDown = (ev: PointerEvent) => {
      if (!menuAnchor.current?.contains(ev.target as Node)) setMenu(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [menu]);
  const pick = (x: Example) => {
    setMenu(false);
    void open(x.file, 'example');
  };
  const onMenuKey = (ev: KeyboardEvent, x: Example) => {
    const items = [...(menuAnchor.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(ev.currentTarget as HTMLElement);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      items[(at + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      pick(x);
    } else if (ev.key === 'Escape' || ev.key === 'Tab') {
      setMenu(false);
      menuButton.current?.focus();
    }
  };
  const progress = arrived === null ? 'Downloading…' : arrived < 1 ? `Downloading… ${Math.floor(arrived * 100)}%` : 'Opening…';
  const exampleLabel = busy === 'example' ? progress : 'Open an example';
  const file = held?.link.file;
  const note =
    busy === 'link'
      ? `${fileName(fetchFirst!)}: ${progress}`
      : !held || !hasView(held.link)
        ? ''
        : file !== undefined && isLocal(file)
          ? `This link's view is for ${fileName(file)}, a local file: open it to apply the view.`
          : file === undefined
            ? "This link has a view but names no file: open one to apply the view."
            : error
              ? 'The view applies to the next file opened.'
              : '';
  return (
    <main class="landing">
      <ThemeButton />
      <div
        class={over ? 'drop over' : 'drop'}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer?.files[0];
          if (f) void open(f, 'file');
        }}
      >
        <h1>
          <strong>illilouette</strong>: an online event trace viewer
        </h1>
        <div class="choices">
          {/* A button that opens a hidden input, rather than a label over a transparent one: Safari draws a file
              input's own button past its box, where it took clicks meant for the example's. */}
          <button type="button" class="plain" onClick={() => picker.current?.click()}>
            {busy === 'file' ? 'Opening…' : 'Choose a file'}
          </button>
          <div class="view-anchor" ref={menuAnchor}>
            <button
              type="button"
              class="plain"
              ref={menuButton}
              disabled={busy !== null}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {exampleLabel}
            </button>
            {menu && (
              <ul class="suggestions" role="menu" aria-label="Examples">
                {EXAMPLES.map((x) => (
                  <li key={x.file} role="menuitem" tabIndex={-1} onClick={() => pick(x)} onKeyDown={(ev) => onMenuKey(ev, x)}>
                    <span>{x.design}</span>
                    <small>{x.workload}</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <input
            ref={picker}
            type="file"
            accept=".pb,.waterfall,.gz"
            hidden
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              const f = input.files?.[0];
              // Cleared, so that choosing the same file again, after fixing it, opens it again.
              input.value = '';
              if (f) void open(f, 'file');
            }}
          />
        </div>
        {error && <p class="error">{error}</p>}
        {note && <p>{note}</p>}
      </div>
    </main>
  );
}

function Viewer({
  source,
  file,
  toApply,
  onOpen,
}: {
  source: MemorySource;
  file: string;
  toApply: ToApply | null;
  onOpen: (f: File) => Promise<void>;
}) {
  const c = useMemo(() => new Controller(source), [source]);
  const [dropping, setDropping] = useState(false);
  /** Views being set, during which the hash is left alone. */
  const applying = useRef(0);
  /** The hash the view was last written as, or read from; the hash is written only when the view moves from it. */
  const written = useRef<string | null>(null);

  // Sets a link's view, or the view the file opens with. Once set from a link to this file, the link stays in the
  // address as it was written, until the view moves.
  useEffect(() => {
    applying.current++;
    void (async () => {
      try {
        const problems = await c.applyView(toApply?.link ?? {});
        if (problems === null) return;
        written.current = toApply?.link.file === file ? formatLink({ file, ...(await c.viewOf()) }) : null;
        const all = [...(toApply?.problems ?? []), ...problems];
        if (all.length) c.say(all.join(' '));
      } finally {
        applying.current--;
      }
    })();
  }, [c, toApply]);

  // Writes the view to the hash as it moves, at most four times a second: Safari refuses more than 100 writes in 10 s.
  // replaceState, so that the history holds no step per pan, and no hashchange comes back.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const write = async () => {
      timer = undefined;
      // While a link's frame holds, the address stays the link it was set from.
      if (applying.current || (c.framed && written.current !== null)) return;
      const hash = formatLink({ file, ...(await c.viewOf()) });
      if (applying.current || hash === written.current) return;
      written.current = hash;
      history.replaceState(history.state, '', `${location.pathname}${location.search}#${hash}`);
    };
    const stop = c.subscribe(() => {
      timer ??= setTimeout(() => void write(), 250);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [c, file]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      // Keys go to boxes text is typed in; a checkbox in the view panel lets them through.
      if (target?.closest('input[type="text"], input:not([type]), textarea')) {
        if (ev.key === 'Escape') target.blur();
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const k = ev.key;
      if (c.helpOpen) {
        if (k === '?' || k === 'Escape') {
          c.toggleHelp();
          ev.preventDefault();
        }
        return;
      }
      const { pending, command } = readKey(c.keysPending, k);
      if (pending !== c.keysPending) {
        c.keysPending = pending;
        c.changed();
      }
      if (!command) {
        if (pending || k === 'Escape') ev.preventDefault();
        return;
      }
      const n = command.count;
      const x = c.hover ? c.hover.x : c.gutterW + c.plotW / 2;
      const rows = Math.max(1, Math.floor(c.plotH / c.rowH));
      const times = (act: () => void) => {
        for (let j = 0; j < n; j++) act();
      };
      switch (command.key) {
        case 'q':
        case 'e':
          times(() => c.zoomTime(x, command.key === 'e' ? ZOOM_STEP : 1 / ZOOM_STEP, true));
          break;
        case 'Q':
        case 'E':
          times(() => c.zoomRows(command.key === 'E' ? ZOOM_STEP : 1 / ZOOM_STEP, c.hover ? c.hover.y : null, true));
          break;
        case 'w':
        case 's':
          c.scrollRows((command.key === 's' ? n : -n) * Math.max(c.rowH, (rows * c.rowH) / 8));
          break;
        case 'a':
        case 'd':
          c.panTime(((command.key === 'd' ? n : -n) * c.visibleCycles) / 8);
          break;
        case 'ArrowDown':
        case 'j':
          c.moveSelection(n);
          break;
        case 'ArrowUp':
        case 'k':
          c.moveSelection(-n);
          break;
        case 'ArrowRight':
        case 'l':
          void c.moveColumn(n);
          break;
        case 'ArrowLeft':
        case 'h':
          void c.moveColumn(-n);
          break;
        case ']':
        case '[':
          void c.moveEvent(command.key === ']' ? 1 : -1, n);
          break;
        case '}':
        case '{':
          void c.moveParagraph(command.key === '}' ? 1 : -1, n);
          break;
        case 'J':
        case 'K':
          void c.moveInColumn(command.key === 'J' ? 1 : -1, n);
          break;
        case 'gg':
        case 'G':
          void c.selectEdgeRow(command.key === 'gg' ? 'first' : 'last');
          break;
        case 'H':
          c.selectScreenRow('top');
          break;
        case 'M':
          c.selectScreenRow('middle');
          break;
        case 'L':
          c.selectScreenRow('bottom');
          break;
        case 'zz':
          c.scrollSelectedTo('middle');
          break;
        case 'zt':
          c.scrollSelectedTo('top');
          break;
        case 'zb':
          c.scrollSelectedTo('bottom');
          break;
        case 'n':
        case 'N':
          void (async () => {
            for (let j = 0; j < n; j++) if (!(await c.nextMatch(command.key === 'n' ? 1 : -1))) break;
          })();
          break;
        case 'f':
          void c.focusSelected();
          break;
        case 'r':
          c.toggleLinks();
          break;
        case 't':
        case 'T':
          c.cycleFocus(command.key === 't' ? 1 : -1);
          break;
        case 'i':
          c.insertCursor();
          break;
        case 'I':
        case 'A':
          void c.insertAtSelectedEdge(command.key === 'I' ? 'start' : 'end');
          break;
        case 'x':
          c.deleteCursor();
          break;
        case '0':
        case '$':
          void c.toSelectedEdge(command.key === '0' ? 'start' : 'end');
          break;
        case 'Escape':
          if (c.panel) c.togglePanel(c.panel);
          else {
            c.select(null);
            c.selectColumn(null);
          }
          break;
        case 'o':
          c.togglePanel('view');
          break;
        case 'c':
          c.togglePanel('cursors');
          break;
        case '/':
          document.getElementById('jump')?.focus();
          break;
        case '?':
          c.toggleHelp();
          break;
        default:
          // Other keys are the browser's.
          if (/^z[1-9]$/.test(command.key)) void c.toggleType(Number(command.key[1]) - 1);
          else return;
      }
      ev.preventDefault();
    };
    // A notice stays until the next key, click, or wheel, which clears it before acting, and lets go of a link's frame.
    const clearNotice = () => {
      c.releaseFrame();
      if (c.notice) c.say('');
    };
    const listening = new AbortController();
    const signal = listening.signal;
    window.addEventListener('keydown', clearNotice, { capture: true, signal });
    window.addEventListener('pointerdown', clearNotice, { capture: true, signal });
    window.addEventListener('wheel', clearNotice, { capture: true, passive: true, signal });
    window.addEventListener('keydown', onKey, { signal });

    // dragenter and dragleave fire per element crossed; counting keeps the outline while over the page.
    const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types ?? []).includes('Files');
    let over = 0;
    const onDragEnter = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      over++;
      setDropping(true);
    };
    const onDragOver = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      ev.dataTransfer!.dropEffect = 'copy';
    };
    const onDragLeave = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      over = Math.max(0, over - 1);
      if (!over) setDropping(false);
    };
    const onDrop = (ev: DragEvent) => {
      if (!hasFiles(ev)) return;
      ev.preventDefault();
      over = 0;
      setDropping(false);
      const f = ev.dataTransfer?.files[0];
      if (f) onOpen(f).catch((err: Error) => c.say(err.message));
    };
    window.addEventListener('dragenter', onDragEnter, { signal });
    window.addEventListener('dragover', onDragOver, { signal });
    window.addEventListener('dragleave', onDragLeave, { signal });
    window.addEventListener('drop', onDrop, { signal });
    return () => listening.abort();
  }, [c]);

  return (
    <div class="app">
      <Header c={c} onOpen={onOpen} />
      <TimelineBar c={c} />
      <div class="workspace">
        <Waterfall c={c} />
        <DetailPanel c={c} />
      </div>
      <Status c={c} />
      <Help c={c} />
      <div class="dropping" hidden={!dropping}>
        <p>Drop to open in place of {source.info.title}</p>
      </div>
    </div>
  );
}

function Status({ c }: { c: Controller }) {
  useController(c);
  const h = c.hover;
  const r = h?.row == null ? undefined : c.row(h.row);
  const t = r && c.source.info.types[r.type];
  let readout = '';
  if (h?.cycle != null) {
    readout = `cycle ${fmt(h.cycle)}`;
    if (r && t) {
      const s = segmentAt(r, h.cycle);
      readout += ` · ${objectName(t.name, r.id)}${s ? ` · ${t.stages[s.stage]}${h.cycle < s.from + s.held ? ' · held' : ''}` : ''}`;
    }
  } else if (r && t) {
    // Over the label column.
    readout = objectName(t.name, r.id);
  }
  const note = c.keysPending ? `${c.keysPending}…` : c.notice;
  const zoom = `${Number.isInteger(c.cellW) ? c.cellW : c.cellW.toFixed(2)} px/cycle · ${c.rowH} px rows · ${DETAIL_NAMES[detailOf(c)]}`;
  return (
    <footer class="status">
      <span class="readout">
        {note ? <span class="notice">{note}</span> : readout}
      </span>
      <span>
        {zoom} · <kbd>?</kbd> keys
      </span>
    </footer>
  );
}
