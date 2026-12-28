/** З830: a restore trusts only whole lists of deletions. */
import { describe, expect, it } from 'vitest';
import { parseDeletionList } from './deletion-list.ts';

const A = 'a,2026-12-01T10:00:00Z,deleted';
const B = 'b,2026-12-02T10:00:00Z,deleted';

describe('parseDeletionList', () => {
  it('reads an empty list and several lists in a row, in order', () => {
    expect(parseDeletionList('# rollisle deletions 0\n')).toEqual([]);
    expect(
      parseDeletionList(
        `# rollisle deletions 2\n${A}\n${B}\n# rollisle deletions 1\nb,2026-12-01T00:00:00Z,undone\n`,
      ),
    ).toEqual([
      { id: 'a', at: new Date('2026-12-01T10:00:00Z'), what: 'deleted' },
      { id: 'b', at: new Date('2026-12-02T10:00:00Z'), what: 'deleted' },
      { id: 'b', at: new Date('2026-12-01T00:00:00Z'), what: 'undone' },
    ]);
  });

  it.each([
    ['nothing', ''],
    ['no header', `${A}\n`],
    ['fewer players than the header says', `# rollisle deletions 2\n${A}\n`],
    ['more players than the header says', `# rollisle deletions 1\n${A}\n${B}\n`],
    ['a cut first list', `# rollisle deletions 2\n${A}\n# rollisle deletions 0\n`],
    ['a cut last line', `# rollisle deletions 1\n${A}`],
    ['no time', '# rollisle deletions 1\na,\n'],
    ['a time that does not exist', '# rollisle deletions 1\na,2026-13-01T10:00:00Z,deleted\n'],
    ['an unknown mark', '# rollisle deletions 1\na,2026-12-01T10:00:00Z,gone\n'],
    ['other text', "# rollisle deletions 1\na' or 1=1,2026-12-01T10:00:00Z,deleted\n"],
  ])('refuses %s', (_name, text) => {
    expect(() => parseDeletionList(text)).toThrow('list of deletions');
  });

  it('names no player in the error', () => {
    expect(() => parseDeletionList('# rollisle deletions 1\nsecret-id\n')).not.toThrow('secret-id');
  });
});
