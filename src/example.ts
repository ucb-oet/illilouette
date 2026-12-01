// The examples, served with the page from public/example/ and named <design>-<workload>; the landing page offers each,
// and a link opens one as file=example/<name>.waterfall.gz. Paths are relative to the page, so they resolve wherever it
// is hosted. Regenerate each from Chipyard's output when the format changes:
//
//   gzip -9 -n -c <chipyard>/sims/verilator/output/saturn/vec-strlen.waterfall > public/example/rocket-saturn-vec-strlen.waterfall.gz
//   gzip -9 -n -c <chipyard>/sims/verilator/output/npu/matmul64x32x96.waterfall > public/example/npu-model-matmul64x32x96.waterfall.gz

export interface Example {
  file: string;
  design: string;
  workload: string;
}

/** In the order the landing page offers them. */
export const EXAMPLES: readonly Example[] = [
  { file: 'example/rocket-saturn-vec-strlen.waterfall.gz', design: 'Rocket + Saturn', workload: 'vec-strlen' },
  { file: 'example/vroom-uop-gemv-16.waterfall.gz', design: 'Vroom', workload: 'gemv-16' },
  { file: 'example/npu-model-matmul64x32x96.waterfall.gz', design: 'NPU model', workload: 'matmul64x32x96' },
];

/** The example with every kind of link, which the tests check for. */
export const EXAMPLE = EXAMPLES[0].file;
