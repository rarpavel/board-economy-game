export interface PullFile {
  readonly filename: string;
  readonly status: string;
  readonly previous_filename?: string;
}
export declare function protectedChanges(files: readonly PullFile[]): string[];
