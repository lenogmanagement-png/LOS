import { drizzle } from "drizzle-orm/node-postgres";

type Row = Record<string, unknown>;

// Executes only the SQL shapes exercised by the real Portal release tests.
// Unknown statements throw. This client has no socket, connection string, or
// persistent storage; Drizzle still builds SQL and maps the production schema.
export function oidcMemoryDatabase(records: Record<string, Row[]>) {
  const statements: string[] = [];
  const client = {
    async query(config: string | { text: string; rowMode?: string }, params: unknown[] = []) {
      const text = typeof config === "string" ? config : config.text;
      statements.push(text);
      const rows = (table: string) => records[table] ??= [];
      const project = (selection: string, context: Record<string, Row>, table: string) => selection.split(", ").map(column => {
        const match = /^(?:"(\w+)"\.)?"(\w+)"$/.exec(column.trim());
        if (!match) throw new Error("Unsupported fixture select column");
        return context[match[1] || table]?.[match[2]] ?? null;
      });
      const matches = (context: Record<string, Row>) =>
        [...text.matchAll(/"(\w+)"\."(\w+)" is null/g)].every(([, table, field]) => context[table]?.[field] == null) &&
        [...text.matchAll(/"(\w+)"\."(\w+)" (=|<) \$(\d+)/g)].every(([, table, field, op, position]) => {
        const a = context[table]?.[field], b = params[Number(position) - 1];
        return op === "=" ? a === b : new Date(String(a)).getTime() < new Date(String(b)).getTime();
      });
      if (/^(begin|commit|rollback)/i.test(text) || text.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
      const select = /^select (.+) from "(\w+)"/.exec(text);
      if (select) {
        const [, selection, table] = select;
        let contexts = rows(table).map(row => ({ [table]: row }));
        if (text.includes('inner join "system_access"')) {
          contexts = contexts.flatMap(context => rows("system_access")
            .filter(grant => table === "accounts" ? grant.account_id === context[table].id : grant.system_id === context[table].id)
            .map(grant => ({ ...context, system_access: grant })));
        }
        contexts = contexts.filter(matches);
        if (text.includes('order by "systems"."name"')) contexts.sort((a, b) => String(a.systems.name).localeCompare(String(b.systems.name)));
        if (text.includes("limit $")) contexts = contexts.slice(0, Number(params.at(-1)));
        const result = contexts.map(context => project(selection, context, table));
        return { rows: result, rowCount: result.length };
      }
      const removal = /^delete from "(\w+)"/.exec(text);
      if (removal) {
        const table = removal[1];
        const removed = rows(table).filter(row => matches({ [table]: row }));
        records[table] = rows(table).filter(row => !removed.includes(row));
        const returning = / returning (.+)$/.exec(text);
        const result = returning ? removed.map(row => project(returning[1], { [table]: row }, table)) : [];
        return { rows: result, rowCount: removed.length };
      }
      const insertion = /^insert into "(\w+)" \((.+?)\) values \((.+?)\)/.exec(text);
      if (insertion) {
        const [, table, columns, values] = insertion;
        const fields = [...columns.matchAll(/"(\w+)"/g)].map(match => match[1]);
        const atoms = values.split(", ");
        const record = Object.fromEntries(fields.map((field, index) => {
          const position = /^\$(\d+)$/.exec(atoms[index]);
          return [field, position ? params[Number(position[1]) - 1] : field.endsWith("_at") ? new Date().toISOString() : null];
        }));
        if (table === "presence") records[table] = rows(table).filter(row => row.account_id !== record.account_id);
        rows(table).push(record);
        return { rows: [], rowCount: 1 };
      }
      throw new Error("Unsupported fixture SQL statement");
    },
  };
  return { db: drizzle({ client: client as never }), statements };
}
