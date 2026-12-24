import { BookOpen, Megaphone, ScrollText, type LucideIcon } from "lucide-react";
import type { HrSection } from "@workspace/api-client-react";

/** The three HR sections, in the order people see them on the home page and the HR page. */
export const hrSections: { id: HrSection; name: string; description: string; icon: LucideIcon }[] = [
  { id: "handbook", name: "Employee Handbook", description: "Working at Lenog: your benefits, leave and conduct.", icon: BookOpen },
  { id: "memos", name: "All Memos", description: "Memos to all employees, newest first.", icon: Megaphone },
  { id: "policies", name: "Policies", description: "Company policies in force.", icon: ScrollText },
];

export const hrSectionName = (id: string) => hrSections.find(section => section.id === id)?.name ?? "HR";
