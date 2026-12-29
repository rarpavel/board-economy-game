# New game copy

New player-facing texts (UK + EN) go here, one file per feature or change, not appended to `../texts-v1.md`:
parallel PRs that appended to one file conflicted.

- Name: `<number>-<slug>.md`, the number from the change it belongs to (for example `z840-age-fix.md`).
- The file starts with a `## ` section heading; its rows use the same tables as texts-v1.md
  (`| \`key\` | UK | EN |`, toasts `| \`key\` | when | UK | EN | others UK | others EN |`).
- A key lives in one place only. To change a text already in texts-v1.md, change it there.
- The checks read texts-v1.md and then these files in name order (`scripts/texts-doc.mjs`), with the same strictness.
