// The shipped examples must open with this format; the landing page's must carry blocking sites, every link kind, and
// its focus type.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { EXAMPLE, EXAMPLES } from '../src/example';
import { readWaterfall } from '../src/file/waterfall';
import { MemorySource } from '../src/model/memory';

it('opens on instructions, with blocking events and links of every kind', async () => {
  const path = fileURLToPath(new URL(`../public/${EXAMPLE}`, import.meta.url));
  const w = await readWaterfall(new Uint8Array(readFileSync(path)));
  const { info } = new MemorySource(w);
  expect(info.types[info.focus].name).toBe('instruction');
  expect(w.sites.some((s) => s.blocks)).toBe(true);
  for (const kind of ['aborted', 'blocked', 'other'] as const) expect(info.links[kind], kind).toBeGreaterThan(0);
});

it('opens every example', async () => {
  const dir = fileURLToPath(new URL('../public/example/', import.meta.url));
  const files = readdirSync(dir);
  // The landing page offers each file there, and nothing else.
  expect(EXAMPLES.map((x) => x.file.replace('example/', '')).sort()).toEqual([...files].sort());
  for (const f of files) {
    expect(f, 'examples are gzipped waterfall files').toMatch(/\.waterfall\.gz$/);
    const { info } = new MemorySource(await readWaterfall(new Uint8Array(readFileSync(dir + f))));
    expect(info.rowCount, f).toBeGreaterThan(0);
  }
});
