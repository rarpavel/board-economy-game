/** drizzle-kit: `pnpm --filter @rollisle/server db:generate` writes SQL migrations from src/db/schema.ts (#62). */
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './migrations',
});
