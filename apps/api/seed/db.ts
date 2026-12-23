import { createHash } from 'node:crypto';

import pg from 'pg';

type Row = Record<string, unknown> & { id: string };

/** The same fixture gets the same ID every time, so a link or a note still works after a reset. */
export function id(name: string) {
  const h = createHash('sha256').update(`nexa seed ${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function connect() {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  return db;
}

/** Collects rows, then saves them table by table in the order they first came. */
export function lister() {
  const tables = new Map<string, Map<string, Row>>();
  return {
    add(table: string, row: Row) {
      if (!tables.has(table)) tables.set(table, new Map());
      tables.get(table)!.set(row.id, row);
    },
    has: (table: string, rowId: string) => tables.get(table)?.has(rowId) ?? false,
    /** All or nothing. Columns left out keep the database's own default. */
    async save(db: pg.Client): Promise<[string, number][]> {
      const { rows: dated } = await db.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.columns
         WHERE table_schema = 'public' AND column_name = 'updated_at'`,
      );
      const hasUpdated = new Set(dated.map((d) => d.table_name));
      await db.query('BEGIN');
      for (const [table, rows] of tables) {
        // Rows with the same columns go together: a column nobody gave must not become null.
        const alike = Map.groupBy(rows.values(), (r) => Object.keys(r).join());
        for (const group of alike.values()) {
          const columns = Object.keys(group[0]!);
          const extra = hasUpdated.has(table) ? [', updated_at', ', now()'] : ['', ''];
          const names = columns.map((c) => `"${c}"`).join(', ');
          await db.query(
            `INSERT INTO "${table}" (${names}${extra[0]})
             SELECT ${names}${extra[1]} FROM jsonb_populate_recordset(NULL::"${table}", $1)`,
            [JSON.stringify(group)],
          );
        }
      }
      await db.query('COMMIT');
      return [...tables].map(([table, rows]) => [table, rows.size]);
    },
  };
}
