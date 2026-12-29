export type Role = "super_admin" | "hr" | "manager";
export type Staff = { user_id: string; full_name: string; role: Role; must_change_password: boolean };

export const ROLE_NAME: Record<Role, string> = { super_admin: "Super Admin", hr: "HR", manager: "Manager" };

/** The database enforces these rules too; this only decides what to show. */
export const canCreate = (role: Role): Role[] =>
  role === "super_admin" ? ["manager", "hr", "super_admin"] : role === "hr" ? ["manager"] : [];
export const isHr = (role: Role) => role !== "manager";
