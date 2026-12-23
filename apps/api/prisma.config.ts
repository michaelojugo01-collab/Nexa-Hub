import { defineConfig } from 'prisma/config';

// Only `db push` and migrations use the address; generating the client doesn't need a database.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
