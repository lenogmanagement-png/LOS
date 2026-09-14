import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Failed password sign-ins per email, for Lenog's own lockout (artifacts/api-server/src/routes/sign-in.ts).
export const signInAttempts = pgTable("sign_in_attempts", {
  email: text("email").primaryKey(),
  failures: integer("failures").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});
