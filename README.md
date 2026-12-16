# illilouette

A pipeline waterfall viewer for [EventTrace](https://github.com/ucb-bar/chipyard) traces, served as a web page: one row per object, such as an instruction, and one column per cycle.

The viewer draws a **waterfall file**, `proto/waterfall.proto`, which a post-processor writes from a trace, its manifest, and the design's view configuration. Everything the viewer draws is already derived in that file: stages, held cycles, how each object ended, the objects its events name, and labels such as disassembly. The viewer applies none of the trace's rules.

It is hosted at https://ucb-oet.github.io/illilouette/, built from `main` on every push. A file you open there is read in your browser and never leaves it: the page has no server and sends nothing. Without a trace at hand, open one of the examples: `vec-strlen` on Rocket with Saturn's vector unit, `gemv-16` on Vroom, or `matmul64x32x96` on the NPU model.

## Making a waterfall file

Chipyard's EventTrace reader writes the file with `eventtrace waterfall`. It keeps a copy of this repo's schema, which this repo owns:

```sh
cd chipyard/tools/eventtrace/reader
cargo build --release
target/release/eventtrace waterfall sodor/view.json \
  ../../../sims/verilator/generated-src/<long name>/<long name>.eventtrace.json \
  ../../../sims/verilator/output/<long name>/<test>.trace \
  <test>.waterfall
```

## Running

Node 24 or later:

```sh
npm install
npm run dev        # serves the page with live reload
npm test           # runs the tests, and the smoke tests over Chipyard's waterfall files
npm run build      # type-checks, then writes the static page to dist/
```

Open the page and drop a waterfall file on it, or choose one. A gzipped file, such as `rocket-saturn-vec-strlen.waterfall.gz`, opens as it is, at about a quarter of the size. Drop or open another at any time to replace it; one that cannot be read leaves the current file open, and the status bar says why.

## Using it

| Input | Does |
|---|---|
| Scroll / two-finger swipe | Move through rows; sideways or with Shift, pan time |
| Drag | Move |
| Pinch, Ctrl or Cmd+scroll | Zoom time; with Shift held, zoom rows |
| Click or drag the timeline bar | Move there; rows follow to the first object in the new range |
| Hover a label | The object, its whole label, and how it ended |
| Click | Select an object and the cycle; its links and details appear |
| Double-click a label | Bring that object's events into view; the rows stay where they are |

Everything else has a key, read as vim reads them: counts such as `20j`, `gg` and `G`, `H` `M` `L`, `zz` `zt` `zb`, `{` and `}`, `0` and `$`, and `i` `I` `A` `x` for cursors. Press `?` in the viewer for the list; `o` opens the view panel and `c` the cursor panel.

Rows come in the file's order. An object with a parent sits under it, such as a Rocket instruction under the fetch packet it decoded from, its type name indented; hiding the parent's type takes the indent away.

How much a row shows follows the zoom: lettered cells up close, one run per stage in the middle, solid rows far out. One object type is in focus and drawn in full, at first the one the design's view names, such as instruction; every other type keeps only the bar along the bottom of its cells, so that packets and instructions, say, tell apart. Hatched cycles, or a dashed bar in a type not in focus, are cycles in which an object was held in its stage. An amber dot marks an event that finds its object blocked, such as a stall; a smaller gray dot marks any other event that describes an object without moving or ending it. A red cap marks an aborted object, one that ended other than by its type's normal end, such as a squashed instruction. Links join an object to each object its events name, colored by what that object is to it: red for what aborted it, amber for what blocks it, and gray for anything else, such as its parent. A link has no arrowhead: it runs into the mark it explains, the amber dot or the red cap. The view panel picks which kinds show; parents start hidden, since the rows' order and indent already show them. Cursors are lines in their group's color. While there are any, a strip along the bottom of the waterfall has a lane per group, holding its cursors' names and cycles and the distances between neighbors, so that the ruler is left to time.

## Searching

Type a search in the jump box. It takes one term, with no patterns to learn:

| Search | Finds | Lands on |
|---|---|---|
| `csrr`, `sw gp`, `0x80000050` | Objects whose label contains the text, ignoring case; a `0x` number matches the label's numbers by value | The object's first event |
| `instruction.pc=0x80000050` | Objects whose own field has the value | The object's first event |
| `instruction.mark_replay.cause=cache_nack` | Objects with that event, its field having the value | That event |
| `instruction.flush` | Objects with that event, which covers how objects ended | That event |
| `*.pc=…`, `instruction.*.cause=…` | `*` stands for any one type or event | |

Values match whole: numbers by value, so `0x80000050` matches `0x0080000050`; causes and other fixed choices by name; objects as `type#id`. Tab completes the file's own types, fields, events, and the values a field takes when they are few. A name the file does not have gets a message listing the ones it does.

The box counts the matches as you type. Enter goes to the first match after the selection, selecting the object and the cycle, and hands the keys back; `n` and `N` then go on through the matches, down and up the rows, as vim's `n` goes through a buffer. Matching rows are marked at the left of the label column and on the timeline bar. Hidden objects are left out, and the count says how many. Emptying the box ends the search.

## Links

The address keeps the view as you go: the file, the cycles and rows in view, the selection, cursors, and the view panel's settings. To share a view, or to prepare one for a talk, frame it and copy the address. Opening the address, or changing its hash, sets that view without a reload. The view is in the hash, after the `#`, so it never reaches a server.

```
https://ucb-oet.github.io/illilouette/#file=example/rocket-saturn-vec-strlen.waterfall.gz&cycles=600-640&top=instruction#41&sel=instruction#42@629
```

| Part | Example | Sets |
|---|---|---|
| `file` | `example/rocket-saturn-vec-strlen.waterfall.gz` | The file's URL, relative to the page or absolute. A file on another site must allow it, by CORS, as GitHub Pages does |
| `cycles` | `600-640` | The cycles in view, at least |
| `top` | `instruction#41` | The object in the top row; left out, with `cycles`, the row above an object alive at the first of them, as the timeline bar moves rows |
| `rows` | `30` | How many rows are in view, at least |
| `sel` | `instruction#42@629`, `@629` | The selected object and cycle, or either |
| `cur` | `608:squash:1,614` | Cursors, each `edge[:name[:group]]`, a group from 0 to 5 |
| `focus` | `instruction` | The type in focus |
| `hide` | `fetch,vuop` | The types hidden |
| `links` | `aborted,blocked` | The kinds of link shown; empty for none |
| `allLinks`, `hideAborted` | `1` | Links for everything on screen; aborted objects hidden |
| `theme` | `dark`, `light` | The palette, for that page only: the one chosen with the button stays for the next visit. The address never writes it |

A part left out is as the file opens, so the address holds only what differs. Objects are named as the jump box takes them, by type and ID. A link promises to match only the file it was made from: a regenerated trace may number its objects differently. A part the file does not have, such as an object or a type, is left out, and the status bar says so.

A link frames a part of the trace, not a picture of it, so it opens on the same cycles and rows at any size of window; but a cycle is a cell of whole pixels from 8 pixels wide up, so a little more may show. How the trace is drawn, lettered cells or one run per stage, follows the size of the cells, so a smaller window can draw the same cycles with less detail. For a view to look on a slide as it did when you framed it, frame it in a window the size of the slide's frame. Its cycles and rows hold as the size changes, as when the detail panel opens on its selection, until the first key, click, or wheel.

A file opened from your computer has no URL, so the address names it as `file=local:<name>`. Opening such a link asks for the file and sets the view on it once opened; replace `local:<name>` with the file's URL to make the link open it by itself.

### On a slide

The page can be framed, as in an `<iframe>` on a slide, and driven by changing the frame's address per step. Changing it with `iframe.contentWindow.location.replace(url)` rather than `src` keeps the steps out of the browser's history.

In a frame, PageUp and PageDown, the keys a presentation clicker sends, go to the page around it rather than to the viewer, even while the frame has the keys, as the message `{ type: 'illilouette:key', key: 'PageDown' }`. The page around it can advance its slides on it, after checking that `event.source` is the frame's window, since any page can frame the viewer. Arrow keys keep their meaning in the viewer. Outside a frame, nothing changes.

## Layout

- `proto/waterfall.proto`: the file format.
- `.github/workflows/pages.yml`: on every push to `main`, runs the tests other than the smoke tests, which need Chipyard's files, builds the page, and publishes it to GitHub Pages.
- `public/example/`: the examples, gzipped and served with the page: `rocket-saturn-vec-strlen`, `vroom-uop-gemv-16`, and `npu-model-matmul64x32x96`. The landing page offers each, as `src/example.ts` lists them, and a link opens one, as `#file=example/vroom-uop-gemv-16.waterfall.gz`. Regenerate them from Chipyard's output when the format changes, as `src/example.ts` shows; `test/example.test.ts` checks that each opens and is listed, and that the first carries the link roles.
- `src/file/`: protobuf decoding of the file.
- `src/model/`: the source interface the drawing code reads rows through, the in-memory source, and text derived for display.
- `src/ui/`: the page and its controller; `link.ts` reads and writes the view in the address.
- `test/`: tests on small waterfall files built in code (`test/build.ts`), which pin exact values, and smoke tests (`test/files.test.ts`) over every waterfall file under `test/fixtures`, a link to a Chipyard checkout's output that is not kept in the repo:

  ```sh
  ln -s <chipyard>/sims/verilator/output test/fixtures
  ```

  Each file there must decode, hold together as the viewer reads it, and run every feature, drawing included, without breaking. Without the link, one test fails and says how to make it.

## Not yet

- A local server, and a chunked file layout, for files too large to load in the browser.
- Jump queries in the trigger syntax of `+eventtrace_start`, such as `event:instruction.decode,pc=0x80000148`.
- `[` / `]` to the previous or next event of a kind; history of past selections.
- Collapsing rows under their parent.
- Comparing two traces.
