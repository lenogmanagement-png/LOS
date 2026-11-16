// Systems whose home-page card opens the system straight away instead of expanding its details.
// Matched by exact registry name so development and published LOS (which have different system IDs)
// behave the same without a migration. Every other system keeps the expand-then-Open-System card.
// This only changes the portal's navigation: /oidc/authorize still checks the grant itself.
const DIRECT_LAUNCH_SYSTEM_NAMES: ReadonlySet<string> = new Set(["SOP Creation & Development", "LENOG CRM"]);

export const isDirectLaunchSystem = (name: string) => DIRECT_LAUNCH_SYSTEM_NAMES.has(name.trim());
