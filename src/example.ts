// The examples, served with the page from public/example/ and named <design>-<workload>. The landing page opens
// EXAMPLE; the others open by link, as file=example/<name>.waterfall.gz. Paths are relative to the page, so they
// resolve wherever it is hosted. Regenerate each from Chipyard's output when the format changes:
//
//   gzip -9 -n -c <chipyard>/sims/verilator/output/saturn/vec-strlen.waterfall > public/example/rocket-saturn-vec-strlen.waterfall.gz
export const EXAMPLE = 'example/rocket-saturn-vec-strlen.waterfall.gz';
