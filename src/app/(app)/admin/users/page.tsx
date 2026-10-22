import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma, Role } from "@prisma/client";
import { requireUser, type SessionUser } from "@/lib/auth";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { manageableUsers } from "@/server/admin";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionForm, CheckField } from "@/components/ui/action-form";
import { saveUserAction } from "../actions";

export const metadata = { title: "Users" };

const ROLES = Object.keys(ROLE_LABEL) as Role[];
type Center = { id: string; name: string };
type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  centerId: string | null;
  organizationName: string | null;
  isActive: boolean;
  canCreateLeads: boolean;
  canUploadDocuments: boolean;
};

function UserFields({ me, centers, u }: { me: SessionUser; centers: Center[]; u?: UserRow }) {
  const isSuper = me.role === "SUPER_ADMIN";
  return (
    <>
      {u && <input type="hidden" name="id" value={u.id} />}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="label">Full name *</span>
          <input name="name" required defaultValue={u?.name} className="field" />
        </label>
        <label className="block">
          <span className="label">Email (login) *</span>
          <input type="email" name="email" required defaultValue={u?.email} className="field" />
        </label>
        <label className="block">
          <span className="label">Phone</span>
          <input name="phone" defaultValue={u?.phone ?? ""} className="field" />
        </label>
        {isSuper ? (
          <label className="block">
            <span className="label">Role *</span>
            <select name="role" required defaultValue={u?.role ?? "COUNSELOR"} className="field">
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="role" value="COUNSELOR" />
        )}
        {isSuper && (
          <label className="block">
            <span className="label">Center</span>
            <select name="centerId" defaultValue={u?.centerId ?? ""} className="field">
              <option value="">— none —</option>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isSuper && (
          <label className="block">
            <span className="label">Organisation (partners)</span>
            <input name="organizationName" defaultValue={u?.organizationName ?? ""} className="field" />
          </label>
        )}
        <label className="block">
          <span className="label">{u ? "New password (optional)" : "Initial password *"}</span>
          <input type="password" name="password" required={!u} autoComplete="new-password" minLength={8} placeholder="8+ chars, letters and numbers" className="field" />
        </label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <CheckField name="isActive" label="Active" defaultChecked={u ? u.isActive : true} />
        <CheckField name="canCreateLeads" label="Can create leads" defaultChecked={u ? u.canCreateLeads : true} />
        <CheckField name="canUploadDocuments" label="Can upload documents" defaultChecked={u?.canUploadDocuments ?? false} />
      </div>
    </>
  );
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireUser();
  if (!can(me, "users.manage")) notFound();
  const sp = await searchParams;
  const isSuper = me.role === "SUPER_ADMIN";

  const and: Prisma.UserWhereInput[] = [manageableUsers(me)];
  const q = sp.q?.trim().slice(0, 100);
  if (q) and.push({ OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] });
  if (isSuper && sp.role && (ROLES as string[]).includes(sp.role)) and.push({ role: sp.role as Role });
  if (isSuper && sp.center) and.push({ centerId: sp.center });
  if (sp.status === "inactive") and.push({ isActive: false });
  if (sp.status === "active") and.push({ isActive: true });

  const [users, centers] = await Promise.all([
    db.user.findMany({
      where: { AND: and },
      select: {
        id: true, name: true, email: true, phone: true, role: true, centerId: true, organizationName: true,
        isActive: true, canCreateLeads: true, canUploadDocuments: true, lastLoginAt: true,
        center: { select: { code: true } },
        _count: { select: { assignedLeads: { where: { deletedAt: null } }, referredLeads: { where: { deletedAt: null } } } },
      },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    }),
    db.center.findMany({ where: isSuper ? {} : { id: me.centerId ?? "__none__" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <Card className="p-4">
          <form action="/admin/users" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label className="col-span-2 block">
              <span className="label">Search</span>
              <input name="q" defaultValue={q} placeholder="Name or email" className="field" />
            </label>
            {isSuper && (
              <label className="block">
                <span className="label">Role</span>
                <select name="role" defaultValue={sp.role ?? ""} className="field">
                  <option value="">All</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block">
              <span className="label">Status</span>
              <select name="status" defaultValue={sp.status ?? ""} className="field">
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <div className="flex items-end gap-2">
              <Button type="submit" size="sm">
                Apply
              </Button>
              <Link href="/admin/users" className="text-xs text-slate-500 hover:text-slate-900">
                Reset
              </Link>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title={isSuper ? "Users" : `Counselors · ${me.centerName}`} subtitle={`${users.length} shown`} action={<a href="#add-user" className="text-xs font-medium text-brand-700 hover:underline xl:hidden">+ {isSuper ? "Add user" : "Add counselor"}</a>} />
          {users.length === 0 && <EmptyState title="No users match" />}
          <ul className="divide-y divide-slate-100">
            {users.map((u) => (
              <li key={u.id} className="px-4 py-3">
                <details>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium text-slate-900">{u.name}</span>
                    <Badge className="bg-slate-50 text-slate-700 ring-slate-200">{ROLE_LABEL[u.role]}</Badge>
                    {u.center && <span className="font-mono text-xs text-slate-500">{u.center.code}</span>}
                    {!u.isActive && <Badge className="bg-red-50 text-red-700 ring-red-200">Inactive</Badge>}
                    {u.id === me.id && <Badge className="bg-brand-50 text-brand-700 ring-brand-200">You</Badge>}
                    <span className="w-full text-xs text-slate-500 sm:w-auto">{u.email}</span>
                    <span className="ml-auto text-xs text-slate-500">
                      {u.role === "COUNSELOR" && `${u._count.assignedLeads} leads · `}
                      {u.role === "PARTNER" && `${u._count.referredLeads} referrals · `}
                      Last login {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "never"} · <span className="text-brand-700">Edit</span>
                    </span>
                  </summary>
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    <ActionForm action={saveUserAction}>
                      <UserFields me={me} centers={centers} u={u} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card id="add-user" className="h-fit scroll-mt-20">
        <CardHeader title={isSuper ? "Add user" : "Add counselor"} subtitle={isSuper ? undefined : `Added to ${me.centerName}`} />
        <div className="p-4">
          <ActionForm action={saveUserAction} submitLabel="Create user" resetOnSuccess>
            <UserFields me={me} centers={centers} />
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
