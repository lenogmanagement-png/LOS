import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import { db, accounts, departments } from "@workspace/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  CreateDepartmentBody,
  UpdateDepartmentBody,
  SetUserDepartmentBody,
} from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { accountProfile } from "../lib/account-profile";
import { audit } from "../lib/audit";

const router = Router();
class DepartmentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
// Serialize assignment/list changes with account deletion and role changes.
const adminWrite =
  (
    change: (req: Request, res: Response, tx: Transaction) => Promise<unknown>,
  ): RequestHandler =>
  async (req, res) => {
    try {
      const result = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('lenog:roles'))`,
        );
        const [actor] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, res.locals.account.id));
        if (
          !actor ||
          actor.deletedAt ||
          actor.passwordResetRequired ||
          actor.role !== "superadmin" ||
          actor.authVersion !== res.locals.account.authVersion
        )
          throw new DepartmentError(403, "Superadmin access required.");
        return change(req, res, tx);
      });
      res.set("Cache-Control", "no-store").json(result);
    } catch (error: any) {
      if (error instanceof DepartmentError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      const code = error?.cause?.code ?? error?.code;
      if (code === "23505") {
        res
          .status(409)
          .json({ error: "A department with this name already exists." });
        return;
      }
      if (code === "23503") {
        res
          .status(409)
          .json({
            error:
              "This department is in use or has changed. Refresh the list and try again.",
          });
        return;
      }
      throw error;
    }
  };
function departmentId(value: unknown) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new DepartmentError(400, "Choose a valid department.");
  return id;
}
const normalizedName = (value: string) => value.trim().replace(/\s+/g, " ");

router.get(
  "/admin/departments",
  requireAccount,
  requireAdmin,
  async (_req, res) => {
    res.set("Cache-Control", "no-store").json(
      await db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .orderBy(sql`lower(${departments.name})`, departments.id),
    );
  },
);
router.post(
  "/admin/departments",
  writeGuard,
  requireAccount,
  requireAdmin,
  adminWrite(async (req, res, tx) => {
    const parsed = CreateDepartmentBody.safeParse(req.body);
    if (!parsed.success || !normalizedName(parsed.data.name))
      throw new DepartmentError(
        400,
        "Enter a department name of 1 to 100 characters.",
      );
    const [department] = await tx
      .insert(departments)
      .values({ name: normalizedName(parsed.data.name) })
      .returning();
    await audit(
      res,
      "department.created",
      { type: "department", id: department.id, label: department.name },
      {},
      tx,
    );
    return { id: department.id, name: department.name };
  }),
);
router.put(
  "/admin/departments/:id",
  writeGuard,
  requireAccount,
  requireAdmin,
  adminWrite(async (req, res, tx) => {
    const id = departmentId(req.params.id);
    const parsed = UpdateDepartmentBody.safeParse(req.body);
    if (!parsed.success || !normalizedName(parsed.data.name))
      throw new DepartmentError(
        400,
        "Enter a department name of 1 to 100 characters.",
      );
    const [previous] = await tx
      .select()
      .from(departments)
      .where(eq(departments.id, id));
    if (!previous) throw new DepartmentError(404, "Department not found.");
    const name = normalizedName(parsed.data.name);
    const [department] = await tx
      .update(departments)
      .set({ name })
      .where(eq(departments.id, id))
      .returning();
    if (previous.name !== name)
      await audit(
        res,
        "department.updated",
        { type: "department", id, label: name },
        { previousName: previous.name },
        tx,
      );
    return { id: department.id, name: department.name };
  }),
);
router.delete(
  "/admin/departments/:id",
  writeGuard,
  requireAccount,
  requireAdmin,
  adminWrite(async (req, res, tx) => {
    const id = departmentId(req.params.id);
    const [department] = await tx
      .select()
      .from(departments)
      .where(eq(departments.id, id));
    if (!department) throw new DepartmentError(404, "Department not found.");
    const [assigned] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.departmentId, id))
      .limit(1);
    if (assigned)
      throw new DepartmentError(
        409,
        "This department is assigned to users. Reassign them before removing it. Deleted accounts retain their department.",
      );
    await tx.delete(departments).where(eq(departments.id, id));
    await audit(
      res,
      "department.deleted",
      { type: "department", id, label: department.name },
      {},
      tx,
    );
    return { message: "Department removed." };
  }),
);
router.put(
  "/users/:id/department",
  writeGuard,
  requireAccount,
  requireAdmin,
  adminWrite(async (req, res, tx) => {
    const parsed = SetUserDepartmentBody.safeParse(req.body);
    if (!parsed.success)
      throw new DepartmentError(
        400,
        "Choose a department from the list or Not assigned.",
      );
    const { departmentId: selectedId } = parsed.data;
    const [target] = await tx
      .select()
      .from(accounts)
      .where(
        and(eq(accounts.id, String(req.params.id)), isNull(accounts.deletedAt)),
      );
    if (!target) throw new DepartmentError(404, "Active user not found.");
    const [department] =
      selectedId === null
        ? []
        : await tx
            .select()
            .from(departments)
            .where(eq(departments.id, selectedId));
    if (selectedId !== null && !department)
      throw new DepartmentError(
        400,
        "Choose a department from the current list.",
      );
    const [updated] = await tx
      .update(accounts)
      .set({ departmentId: selectedId })
      .where(eq(accounts.id, target.id))
      .returning();
    if (target.departmentId !== selectedId)
      await audit(
        res,
        "user.department_changed",
        { type: "user", id: target.id, label: target.fullName },
        {
          from: target.departmentId,
          to: selectedId,
          departmentName: department?.name ?? null,
        },
        tx,
      );
    return accountProfile(updated);
  }),
);
export default router;
