/**
 * Sound licences (#91 decision 4): every sound file of a pack version has a row in that version's `LICENSES.md`
 * (file, source, licence), so a pack never ships a sound of unknown origin. The test in licenses.test.ts runs this over
 * `packs/` in CI.
 */
export const SOUND_EXTENSIONS = ['.ogg', '.opus', '.webm', '.m4a', '.aac', '.mp3', '.wav', '.flac'];

export function isSound(path: string): boolean {
  const lower = path.toLowerCase();
  return SOUND_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Sound files (paths relative to the pack version) with no table row in `licenses` (the LICENSES.md text, or null when
 * the file is missing). A row is a Markdown table line naming the path in its first cell, plus a source and a licence.
 */
export function unlicensedSounds(files: readonly string[], licenses: string | null): string[] {
  const rows = new Set<string>();
  for (const line of (licenses ?? '').split('\n')) {
    const cells = line
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    const [file, source, licence] = cells;
    if (file !== undefined && source !== undefined && licence !== undefined) {
      rows.add(file.replace(/^`|`$/g, ''));
    }
  }
  return files.filter((f) => isSound(f) && !rows.has(f));
}
