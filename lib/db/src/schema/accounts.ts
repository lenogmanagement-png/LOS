import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { departments } from "./departments";

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  fullName: text("full_name").notNull(),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "restrict" }),
  // sysadmin ("System Admin") manages home page announcements; superadmin manages everything.
  role: text("role", { enum: ["user", "sysadmin", "superadmin"] }).notNull().default("user"),
  // Explicit multi-role selections; null preserves legacy role/Announcer assignments.
  roles: text("roles", { enum: ["user", "sysadmin", "superadmin", "announcer", "general_info_admin", "hr_admin"] }).array(),
  // Additive privilege: never replaces primary role or connected-system grants.
  announcer: boolean("announcer").notNull().default(false),
  historicalLastLoginAt: timestamp("historical_last_login_at", { withTimezone: true }),
  loginHistoryCheckedAt: timestamp("login_history_checked_at", { withTimezone: true }),
  // Tombstones preserve identity, grants and history; deleted accounts cannot authenticate.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: text("deleted_by"),
  // Recovery credentials are hashes only and must never be returned by profile/list APIs.
  passwordResetRequired: boolean("password_reset_required").notNull().default(false),
  temporaryPasswordHash: text("temporary_password_hash"),
  temporaryPasswordExpiresAt: timestamp("temporary_password_expires_at", { withTimezone: true }),
  resetChallengeHash: text("reset_challenge_hash"),
  resetChallengeExpiresAt: timestamp("reset_challenge_expires_at", { withTimezone: true }),
  passwordResetBy: text("password_reset_by"),
  sessionsInvalidBefore: timestamp("sessions_invalid_before", { withTimezone: true }),
  authVersion: integer("auth_version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("accounts_department_idx").on(table.departmentId),
  check("accounts_roles_valid", sql`${table.roles} IS NULL OR (
    cardinality(${table.roles}) BETWEEN 1 AND 6
    AND ${table.roles} <@ ARRAY['user','sysadmin','superadmin','announcer','general_info_admin','hr_admin']::text[]
    AND array_position(${table.roles}, NULL) IS NULL
    AND ${table.role} = CASE WHEN 'superadmin' = ANY(${table.roles}) THEN 'superadmin' WHEN 'sysadmin' = ANY(${table.roles}) THEN 'sysadmin' ELSE 'user' END
    AND ${table.announcer} = ('announcer' = ANY(${table.roles}))
  )`),
]);
