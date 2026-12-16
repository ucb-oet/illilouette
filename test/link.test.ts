import { describe, expect, it } from 'vitest';
import { Controller } from '../src/ui/controller';
import { MemorySource } from '../src/model/memory';
import { formatLink, parseLink, type ViewLink } from '../src/ui/link';
import { FETCH, INSTRUCTION, open, staircase } from './build';

// 300 packets and their 240 instructions, cycles 0 to 604: every fifth packet is killed before decode.
// instruction#100: decode at 202, memory at 203, writeback at 204, retire at 205.
const stairs = (width = 1200, height = 800) => open(staircase(300), width, height);
const rowOf = (c: Controller, id: number, type: number) => c.source.find(id, type) as Promise<number>;
const topRow = (c: Controller) => c.rowAtPlace(Math.round(c.y0 / c.rowH));

describe('A link', () => {
  it('reads back every part it writes', () => {
    const link: ViewLink = {
      file: 'https://example.org/traces/a b+c.waterfall.gz',
      cycles: [100, 140],
      top: { type: 'instruction', id: 41 },
      rows: 30,
      sel: { object: { type: 'instruction', id: 42 }, cycle: 102 },
      cursors: [
        { edge: 108, name: 'squash', group: 1 },
        { edge: 114, name: '', group: 0 },
        { edge: 120, name: 'a,b:c#d&e=f g%', group: 0 },
        { edge: 130, name: '', group: 2 },
      ],
      focus: 'instruction',
      hide: ['fetch'],
      links: ['blocked', 'other'],
      allLinks: true,
      hideAborted: true,
      theme: 'dark',
    };
    const hash = formatLink(link);
    expect(parseLink(hash)).toEqual({ link, problems: [] });
    expect(parseLink(`#${hash}`).link).toEqual(link);
  });

  it('keeps objects and paths readable', () => {
    const link: ViewLink = {
      file: 'example/rocket-saturn-vec-strlen.waterfall.gz',
      top: { type: 'instruction', id: 41 },
      sel: { object: { type: 'instruction', id: 42 }, cycle: 102 },
      cursors: [{ edge: 108, name: 'squash', group: 1 }, { edge: 114, name: '', group: 0 }],
    };
    expect(formatLink(link)).toBe('file=example/rocket-saturn-vec-strlen.waterfall.gz&top=instruction#41&sel=instruction#42@102&cur=108:squash:1,114');
  });

  it('reads # written as %23, an object without its type, and either half of a selection', () => {
    expect(parseLink('top=instruction%2341&sel=%2342').link).toEqual({ top: { type: 'instruction', id: 41 }, sel: { object: { id: 42 } } });
    expect(parseLink('sel=@102').link).toEqual({ sel: { cycle: 102 } });
  });

  it('tells no links from links left out, which are as the file opens', () => {
    expect(parseLink('links=').link).toEqual({ links: [] });
    expect(parseLink('cycles=1-2').link.links).toBeUndefined();
    expect(formatLink({ links: [] })).toBe('links=');
  });

  it('leaves out what it cannot read, says why, and reads the rest', () => {
    const { link, problems } = parseLink(
      'cycles=140-100&top=instruction&rows=0&sel=@x&cur=5:a:9,7&links=aborted,arrows&theme=blue&zoom=3&focus=fetch&hideAborted=yes&file=%E0',
    );
    expect(link).toEqual({ cursors: [{ edge: 7, name: '', group: 0 }], links: ['aborted'], focus: 'fetch' });
    expect(problems).toHaveLength(10);
    expect(problems[0]).toContain('cycles=140-100');
  });
});

describe('Setting a view from a link', () => {
  it('shows at least the cycles asked for, centered, at any size', async () => {
    for (const width of [1200, 900, 640, 420]) {
      for (const [first, last] of [[100, 140], [200, 203], [50, 550]]) {
        const c = await stairs(width, 500);
        await c.applyView({ cycles: [first, last] });
        const n = last + 1 - first;
        expect(c.x0).toBeLessThanOrEqual(first + 1e-9);
        expect(c.x0 + c.visibleCycles).toBeGreaterThanOrEqual(last + 1 - 1e-9);
        expect(c.x0 + c.visibleCycles / 2).toBeCloseTo((first + last + 1) / 2, 9);
        // No more than a pixel a cycle to spare, unless cells are as wide as they go.
        if (c.cellW < 64) expect(n * (c.cellW + 1)).toBeGreaterThan(c.plotW);
      }
    }
  });

  it('shows at least the rows asked for, at any height', async () => {
    for (const height of [800, 500, 300]) {
      const c = await stairs(1200, height);
      await c.applyView({ rows: 30 });
      expect(Math.floor(c.plotH / c.rowH)).toBeGreaterThanOrEqual(30);
    }
  });

  it('puts the object named at the top, selects the one named, and its cycle', async () => {
    const c = await stairs();
    const row = await rowOf(c, 100, INSTRUCTION);
    expect(await c.applyView({ top: { type: 'instruction', id: 100 }, sel: { object: { type: 'instruction', id: 100 }, cycle: 203 } })).toEqual([]);
    expect(topRow(c)).toBe(row);
    expect([c.selected, c.column]).toEqual([row, 203]);
  });

  it('puts the next row shown at the top when the one named is hidden', async () => {
    const c = await stairs();
    await c.applyView({ hide: ['fetch'], top: { type: 'fetch', id: 100 } });
    expect(c.hiddenTypes).toEqual(new Set([FETCH]));
    expect(topRow(c)).toBe(await rowOf(c, 100, INSTRUCTION));
  });

  it('puts an object alive at the first of its cycles just under the top when it names none, and reads back so', async () => {
    const c = await stairs();
    await c.applyView({ cycles: [200, 210] });
    const r = await c.rowAsync(c.rowAtPlace(Math.round(c.y0 / c.rowH) + 1));
    expect(r.start <= 200 && (r.end === null || r.end > 200)).toBe(true);
    // Written back, the view reads back the same; scrolled up to the first row, the link names it.
    for (const scroll of [0, -c.y0]) {
      c.scrollRows(scroll);
      const d = await stairs();
      await d.applyView(await c.viewOf());
      expect(topRow(d)).toBe(topRow(c));
    }
  });

  it('brings a selection alone into view as f does', async () => {
    const c = await stairs();
    await c.applyView({ sel: { object: { type: 'instruction', id: 200 } } });
    const f = await stairs();
    f.select(await rowOf(f, 200, INSTRUCTION));
    await f.focusSelected();
    expect([c.x0, c.y0]).toEqual([f.x0, f.y0]);
  });

  it('sets what it can of a link with types and objects the file does not have, and says what it could not', async () => {
    const c = await stairs();
    const problems = await c.applyView({ focus: 'vector', hide: ['fetch', 'vector'], top: { type: 'instruction', id: 99999 } });
    expect(problems).toEqual([
      'No object type is named vector; the types are fetch, instruction.',
      'No instruction#99999 is in this file.',
    ]);
    expect(c.hiddenTypes).toEqual(new Set([FETCH]));
    expect(c.focusType).toBe(INSTRUCTION);
  });

  it('leaves what a link leaves out as the file opens, so a later link resets it', async () => {
    const c = await stairs();
    await c.applyView({ hide: ['fetch'], allLinks: true, links: [], cursors: [{ edge: 10, name: '', group: 0 }], sel: { cycle: 12 } });
    await c.applyView({});
    expect(await c.viewOf()).toEqual({});
    expect([c.hiddenTypes.size, c.allLinks, c.linkKinds.size, c.cursors.length, c.column]).toEqual([0, false, 2, 0, null]);
  });

  it('holds its cycles and rows through a change in size, as when the detail panel opens, until let go', async () => {
    const c = await stairs();
    await c.applyView({ cycles: [100, 140], rows: 30, top: { type: 'instruction', id: 60 } });
    const top = topRow(c);
    c.setSize(800, 500);
    c.resized();
    expect(c.x0).toBeLessThanOrEqual(100);
    expect(c.x0 + c.visibleCycles).toBeGreaterThanOrEqual(141);
    expect(Math.floor(c.plotH / c.rowH)).toBeGreaterThanOrEqual(30);
    expect(topRow(c)).toBe(top);
    c.releaseFrame();
    const [x0, cellW, rowH] = [c.x0, c.cellW, c.rowH];
    c.setSize(1200, 800);
    c.resized();
    expect([c.x0, c.cellW, c.rowH]).toEqual([x0, cellW, rowH]);
  });

  it('waits to be given a size, as in a hidden frame, and is then the same as one that had it from the start', async () => {
    const link: ViewLink = { cycles: [100, 140], rows: 30, top: { type: 'instruction', id: 60 } };
    const shown = await stairs(1600, 800);
    await shown.applyView(link);
    const hidden = new Controller(new MemorySource(staircase(300)));
    expect(hidden.setSize(0, 0)).toBe(false);
    let done = false;
    const applied = hidden.applyView(link).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(done).toBe(false);
    expect(hidden.setSize(1600, 800)).toBe(true);
    hidden.resized();
    await applied;
    const view = (c: Controller) => [c.gutterW, c.cellW, c.rowH, c.x0, c.y0];
    expect(view(hidden)).toEqual(view(shown));
  });

  it('stays as it is while hidden, and when shown again', async () => {
    const c = await stairs(1600, 800);
    await c.applyView({ cycles: [100, 140], rows: 30 });
    const view = [c.gutterW, c.cellW, c.rowH, c.x0, c.y0];
    expect(c.setSize(0, 0)).toBe(false);
    expect(c.setSize(1600, 800)).toBe(true);
    c.resized();
    expect([c.gutterW, c.cellW, c.rowH, c.x0, c.y0]).toEqual(view);
  });

  it('drops a view set while a later one was being set', async () => {
    const c = await stairs();
    const earlier = c.applyView({ cycles: [100, 140] });
    const later = c.applyView({ cycles: [300, 310] });
    expect(await earlier).toBeNull();
    expect(await later).toEqual([]);
    expect(c.x0 + c.visibleCycles / 2).toBeCloseTo(305.5, 9);
  });
});

describe('Writing a view as a link', () => {
  it('leaves out what the file opens with', async () => {
    expect(await (await stairs()).viewOf()).toEqual({});
  });

  it("names only the trace's own cycles, though the view reaches past its ends", async () => {
    const c = await stairs();
    c.zoomTime(600, 1.25, true);
    c.panTime(-1000);
    const { link, problems } = parseLink(formatLink(await c.viewOf()));
    expect(problems).toEqual([]);
    expect(link.cycles![0]).toBe(0);
    for (let k = 0; k < 30; k++) c.zoomTime(600, 1 / 1.25);
    expect((await c.viewOf()).cycles).toEqual([0, 604]);
  });

  it('reads back to the same view, in a window of the same size', async () => {
    const c = await stairs();
    await c.toggleType(FETCH);
    c.zoomTime(600, 1 / 1.25, true);
    c.zoomRows(1.25, null, true);
    c.panTime(137.4);
    c.scrollRows(40 * c.rowH);
    c.select(await rowOf(c, 120, INSTRUCTION));
    c.selectColumn(244);
    c.insertCursor();
    c.nameCursor(244, 'here, now');
    c.toggleLinkKind('other');
    c.toggleLinks();
    const link = await c.viewOf();
    // The file opens focused on fetch, so hiding it moves the focus.
    expect(Object.keys(link)).toEqual(['cycles', 'top', 'rows', 'sel', 'cursors', 'focus', 'hide', 'links', 'allLinks']);

    const d = await stairs();
    expect(await d.applyView(parseLink(formatLink(link)).link)).toEqual([]);
    // The top row lines up with the top, where c had scrolled part of it away.
    expect([d.cellW, d.rowH, topRow(d), d.selected, d.column]).toEqual([c.cellW, c.rowH, topRow(c), c.selected, c.column]);
    expect(Math.abs(d.x0 - c.x0)).toBeLessThan(1);
    // And again from there, without creeping.
    const e = await stairs();
    await e.applyView(await d.viewOf());
    expect(await e.viewOf()).toEqual(await d.viewOf());
    expect(d.cursors).toEqual(c.cursors);
    expect([d.focusType, d.hiddenTypes, d.linkKinds, d.allLinks]).toEqual([c.focusType, c.hiddenTypes, c.linkKinds, c.allLinks]);
  });
});
