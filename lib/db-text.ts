/**
 * A substring filter that ignores case on either database (2026-12-15,
 * docs/postgres-迁移方案.md).
 *
 * SQLite's LIKE -- what Prisma's `contains` becomes -- already ignores
 * case for ASCII letters, so every search box here was written without
 * `mode: "insensitive"`. Postgres matches case-sensitively, and Prisma
 * accepts `mode` only when the client was generated for Postgres: on
 * SQLite it is both a type error and a runtime error. This returns the
 * plain filter on SQLite and adds `mode` on Postgres, so search behaves
 * the same before and after the move.
 *
 * Use it for text a person typed. Leave `contains` as it is where the
 * needle is a marker the code itself wrote (an id, a date, a channel tag):
 * those are exact on purpose.
 */
/** True when this process talks to Postgres; for the few raw SQL
 *  statements that have to be written per database. */
export const isPostgres = () => /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "");

export function textContains(needle: string): { contains: string } {
  // Postgres's ILIKE treats a backslash as its escape character, SQLite's
  // LIKE does not: double it so "C:\temp" is still found.
  return (
    isPostgres() ? { contains: needle.replace(/\\/g, "\\\\"), mode: "insensitive" } : { contains: needle }
  ) as { contains: string };
}
