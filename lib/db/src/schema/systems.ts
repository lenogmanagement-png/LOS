import { boolean, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { bytea } from "./columns";

// External systems (OpenID Connect clients) users can open from Lenog with single sign-on.
export const systems = pgTable("systems", {
  id: serial("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  // SHA-256 of the client secret. The secret itself is shown to the superadmin once and never stored.
  clientSecretHash: text("client_secret_hash").notNull(),
  name: text("name").notNull(),
  simpleViewName: text("simple_view_name").notNull().default(""),
  description: text("description").notNull().default(""),
  // Shown when a user expands the system on their home page. Entered by the superadmin.
  details: text("details").notNull().default(""),
  modules: jsonb("modules").$type<{ name: string; description: string }[]>().notNull().default([]),
  // Screenshot on the system's card, uploaded by a superadmin and served by GET /api/systems/:id/preview.
  previewImage: bytea("preview_image"),
  previewType: text("preview_type"),
  previewUpdatedAt: timestamp("preview_updated_at", { withTimezone: true }),
  iconImage: bytea("icon_image"),
  iconType: text("icon_type"),
  iconUpdatedAt: timestamp("icon_updated_at", { withTimezone: true }),
  // The system's login-start page. The home page tile opens it, and it redirects back to Lenog's authorize endpoint.
  launchUrl: text("launch_url").notNull(),
  // Exact-match allowlist for redirect_uri.
  redirectUris: text("redirect_uris").array().notNull().default([]),
  // Server-to-server data connection, off until a superadmin turns it on. When on, the system can get
  // client_credentials tokens for /api/integration/v1, and Lenog can call the system's API at integrationUrl.
  integrationEnabled: boolean("integration_enabled").notNull().default(false),
  integrationUrl: text("integration_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const systemAccess = pgTable("system_access", {
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  systemId: integer("system_id").notNull().references(() => systems.id, { onDelete: "cascade" }),
  grantedBy: text("granted_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.accountId, table.systemId] })]);

// One-time authorization codes. Only a hash is stored; rows are deleted when redeemed.
export const oidcCodes = pgTable("oidc_codes", {
  codeHash: text("code_hash").primaryKey(),
  authVersion: integer("auth_version").notNull().default(0),
  systemId: integer("system_id").notNull().references(() => systems.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  scope: text("scope").notNull(),
  nonce: text("nonce"),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Signing keys for ID and access tokens. Generated on first use, so each environment's database has its own.
export const ssoKeys = pgTable("sso_keys", {
  kid: text("kid").primaryKey(),
  privateJwk: jsonb("private_jwk").$type<object>().notNull(),
  publicJwk: jsonb("public_jwk").$type<object>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
