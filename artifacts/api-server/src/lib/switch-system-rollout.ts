type Account = { id: string; role: string };

// Server-only release gate, independent of system grants. Missing/malformed
// values leave regular users disabled. Never send pilot IDs to the browser.
export function canUseSwitchSystem(account: Account, env: Record<string, string | undefined> = process.env) {
  if (env.LOS_SWITCH_SYSTEM_ENABLED === "true") return true;
  if (account.role === "superadmin") return true;
  const pilots = (env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean);
  return pilots.includes(account.id);
}
