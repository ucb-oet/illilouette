// A view as the page's URL hash holds it, such as #file=example/rocket-saturn-vec-strlen.waterfall.gz&cycles=100-140&top=instruction#41.
// Everything is in the trace's terms, by name and cycle, never pixels, so a link frames the same part of the trace in a
// browser window and in a small frame on a slide.
import { LINK_KINDS, type LinkKind } from '../model/source';
import type { Cursor } from './controller';

/** An object, as `type#id`; with no type, the first type that has the ID. */
export interface ObjectRef {
  type?: string;
  id: number;
}

/** A view; what a link leaves out is as the file opens. */
export interface ViewLink {
  /** The trace's URL, relative to the page or absolute; or LOCAL and a file's name, for a file opened from disk. */
  file?: string;
  /** The first and last cycles that show, at least. */
  cycles?: [number, number];
  /** The object in the top row; left out, with cycles, the row above an object alive at the first of them, else the
   *  first row. */
  top?: ObjectRef;
  /** How many rows show, at least. */
  rows?: number;
  /** The selected object and cycle, either or both. */
  sel?: { object?: ObjectRef; cycle?: number };
  cursors?: Cursor[];
  focus?: string;
  hide?: string[];
  links?: LinkKind[];
  allLinks?: boolean;
  hideAborted?: boolean;
  theme?: 'dark' | 'light';
}

/** Marks a file opened from disk, which has no URL: the link names it, and holds its view until it is opened. */
export const LOCAL = 'local:';

export const isLocal = (file: string) => file.startsWith(LOCAL);

/** Whether a link holds any of a view, beyond its file and theme. */
export function hasView(link: ViewLink): boolean {
  return Object.keys(link).some((k) => k !== 'file' && k !== 'theme');
}

const REF = /^(?:(.*)#)?(\d+)$/;
const NUMBER = /^\d+$/;

/** Reads a hash, with or without its #. A part it cannot read is left out, and a problem says why. */
export function parseLink(hash: string): { link: ViewLink; problems: string[] } {
  const link: ViewLink = {};
  const problems: string[] = [];
  const decode = decodeURIComponent;
  const ref = (text: string): ObjectRef | null => {
    const m = text.match(REF);
    return m ? { ...(m[1] ? { type: m[1] } : {}), id: Number(m[2]) } : null;
  };
  for (const part of hash.replace(/^#/, '').split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = eq < 0 ? part : part.slice(0, eq);
    const raw = eq < 0 ? '' : part.slice(eq + 1);
    const bad = (example: string) => problems.push(`The link's ${key}=${raw} is not read: write it as ${example}.`);
    try {
      switch (key) {
        case 'file':
          if (raw) link.file = decode(raw);
          break;
        case 'cycles': {
          const m = raw.match(/^(\d+)-(\d+)$/);
          if (m && Number(m[2]) >= Number(m[1])) link.cycles = [Number(m[1]), Number(m[2])];
          else bad('first-last, such as 100-140');
          break;
        }
        case 'top': {
          const r = ref(decode(raw));
          if (r) link.top = r;
          else bad('type#id, such as instruction#41');
          break;
        }
        case 'rows':
          if (NUMBER.test(raw) && Number(raw) > 0) link.rows = Number(raw);
          else bad('a count of rows, such as 30');
          break;
        case 'sel': {
          // Split on the cycle's @ before decoding, so that a type's name cannot move it.
          const at = raw.lastIndexOf('@');
          const objectText = decode(at < 0 ? raw : raw.slice(0, at));
          const cycleText = at < 0 ? '' : raw.slice(at + 1);
          const object = objectText ? ref(objectText) : undefined;
          if (object === null || (at >= 0 && !NUMBER.test(cycleText)) || (!objectText && at < 0)) {
            bad('type#id@cycle, such as instruction#42@102, or either half');
            break;
          }
          link.sel = { ...(object ? { object } : {}), ...(at >= 0 ? { cycle: Number(cycleText) } : {}) };
          break;
        }
        case 'cur': {
          const cursors: Cursor[] = [];
          for (const c of raw.split(',')) {
            // Split before decoding, as a name's own commas and colons are encoded.
            const [edge, name = '', group = '0'] = c.split(':');
            if (!NUMBER.test(edge) || !/^[0-5]$/.test(group || '0')) {
              problems.push(`The link's cursor ${c} is not read: write it as edge[:name[:group]], such as 108:squash:1, with a group from 0 to 5.`);
              continue;
            }
            cursors.push({ edge: Number(edge), name: decode(name), group: Number(group || '0') });
          }
          if (cursors.length) link.cursors = cursors;
          break;
        }
        case 'focus':
          if (raw) link.focus = decode(raw);
          break;
        case 'hide':
          link.hide = raw ? raw.split(',').map(decode) : [];
          break;
        case 'links': {
          // Empty is none, as against left out, which is as the file opens.
          const kinds = raw ? raw.split(',') : [];
          const unknown = kinds.filter((k) => !(LINK_KINDS as readonly string[]).includes(k));
          if (unknown.length) problems.push(`The link's links= has ${unknown.join(', ')}; the kinds are ${LINK_KINDS.join(', ')}.`);
          link.links = LINK_KINDS.filter((k) => kinds.includes(k));
          break;
        }
        case 'allLinks':
        case 'hideAborted':
          if (raw === '1' || raw === '0') link[key] = raw === '1';
          else bad(`${key}=1 or ${key}=0`);
          break;
        case 'theme':
          if (raw === 'dark' || raw === 'light') link.theme = raw;
          else bad('theme=dark or theme=light');
          break;
        default:
          problems.push(`The link's ${key} is not a part a link has.`);
      }
    } catch {
      // decodeURIComponent, on a stray %.
      problems.push(`The link's ${part} is not read: it has a % that starts no character.`);
    }
  }
  return { link, problems };
}

/** Encodes a name; a file's URL keeps its slashes and colons, so the link stays readable. */
const name = (s: string) => encodeURIComponent(s);
const url = (s: string) => encodeURIComponent(s).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%40/g, '@');
const formatRef = (r: ObjectRef) => `${r.type === undefined ? '' : name(r.type)}#${r.id}`;

/** Writes a link as a hash, without its #. The #s of objects stay as they are, rather than %23, to keep it readable. */
export function formatLink(link: ViewLink): string {
  const parts: string[] = [];
  if (link.file !== undefined) parts.push(`file=${url(link.file)}`);
  if (link.cycles) parts.push(`cycles=${link.cycles[0]}-${link.cycles[1]}`);
  if (link.top) parts.push(`top=${formatRef(link.top)}`);
  if (link.rows !== undefined) parts.push(`rows=${link.rows}`);
  if (link.sel) parts.push(`sel=${link.sel.object ? formatRef(link.sel.object) : ''}${link.sel.cycle === undefined ? '' : `@${link.sel.cycle}`}`);
  if (link.cursors?.length) {
    const cursor = (c: Cursor) => `${c.edge}${c.name || c.group ? `:${name(c.name)}` : ''}${c.group ? `:${c.group}` : ''}`;
    parts.push(`cur=${link.cursors.map(cursor).join(',')}`);
  }
  if (link.focus !== undefined) parts.push(`focus=${name(link.focus)}`);
  if (link.hide?.length) parts.push(`hide=${link.hide.map(name).join(',')}`);
  if (link.links) parts.push(`links=${link.links.join(',')}`);
  if (link.allLinks !== undefined) parts.push(`allLinks=${link.allLinks ? 1 : 0}`);
  if (link.hideAborted !== undefined) parts.push(`hideAborted=${link.hideAborted ? 1 : 0}`);
  if (link.theme) parts.push(`theme=${link.theme}`);
  return parts.join('&');
}
