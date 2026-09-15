// Up to two capital letters from a name, e.g. "Task Management System" → "TM".
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
