/** Who on the Cashvapas team may do what. The API checks this on every request; the admin app only uses it to hide what would be refused. */
export const STAFF_LEVELS = {
  operations: { name: "Operations", about: "Approves startups and offers, answers disputes, reviews and deals", can: ["startups", "support", "deals"] },
  admin: { name: "Admin", about: "Everything in operations, plus money, blocking people, campuses, reports and the activity list", can: ["startups", "support", "deals", "money", "people", "settings", "reports", "activity"] },
  super: { name: "Super admin", about: "Everything, and decides who is on the team", can: ["startups", "support", "deals", "money", "people", "settings", "reports", "activity", "team"] },
} as const;
export type StaffLevel = keyof typeof STAFF_LEVELS;
export type StaffCan = (typeof STAFF_LEVELS)["super"]["can"][number];
export const staffCan = (level: StaffLevel | null | undefined, what: StaffCan) => !!level && (STAFF_LEVELS[level].can as readonly string[]).includes(what);
