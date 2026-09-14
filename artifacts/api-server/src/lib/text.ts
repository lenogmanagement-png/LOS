export const titleCase = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, char => char.toUpperCase());
