export declare const FLAKY_RUNS: number;
export declare const SLOW_SHARD_MIN: number;
export declare function flakyTests(
  annotations: readonly { title?: string | null; message?: string | null }[],
): string[];
export declare function median(values: readonly number[]): number;
export declare function judge(
  jobs: readonly { run: number; minutes: number; flaky: readonly string[] }[],
): { findings: string[]; runs: number; medianMin: number; slowestMin: number };
