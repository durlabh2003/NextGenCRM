import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { db } from "@/lib/db";
import { INDIAN_STATES } from "@/lib/constants";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionForm, CheckField } from "@/components/ui/action-form";
import { saveCenterAction } from "../actions";

export const metadata = { title: "Centers" };

type CenterRow = { id: string; code: string; name: string; city: string | null; state: string | null; address: string | null; phone: string | null; email: string | null; isActive: boolean };

function CenterFields({ c }: { c?: CenterRow }) {
  return (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="label">Code *</span>
          <input name="code" required defaultValue={c?.code} placeholder="DEL" className="field uppercase" maxLength={10} />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Name *</span>
          <input name="name" required defaultValue={c?.name} placeholder="Delhi – Laxmi Nagar" className="field" />
        </label>
        <label className="block">
          <span className="label">City</span>
          <input name="city" defaultValue={c?.city ?? ""} className="field" />
        </label>
        <label className="block">
          <span className="label">State</span>
          <select name="state" defaultValue={c?.state ?? ""} className="field">
            <option value="">—</option>
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Phone</span>
          <input name="phone" defaultValue={c?.phone ?? ""} className="field" />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Address</span>
          <input name="address" defaultValue={c?.address ?? ""} className="field" />
        </label>
        <label className="block">
          <span className="label">Email</span>
          <input type="email" name="email" defaultValue={c?.email ?? ""} className="field" />
        </label>
      </div>
      <CheckField name="isActive" label="Active (users of an inactive center cannot sign in)" defaultChecked={c ? c.isActive : true} />
    </>
  );
}

export default async function CentersPage() {
  const user = await requireUser();
  if (!can(user, "admin.access")) notFound();
  const centers = await db.center.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { users: true, leads: { where: { deletedAt: null } } } } },
  });

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader title="Centers" subtitle={`${centers.length} center${centers.length === 1 ? "" : "s"}`} />
        <ul className="divide-y divide-slate-100">
          {centers.map((c) => (
            <li key={c.id} className="px-4 py-3">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="rounded bg-slate-100 px-1.5 font-mono text-xs text-slate-700">{c.code}</span>
                  <span className="font-medium text-slate-900">{c.name}</span>
                  {!c.isActive && <Badge className="bg-slate-100 text-slate-500 ring-slate-200">Inactive</Badge>}
                  <span className="text-xs text-slate-500">{[c.city, c.state].filter(Boolean).join(", ")}</span>
                  <span className="ml-auto text-xs text-slate-500">
                    {c._count.users} users · {c._count.leads} leads · <span className="text-brand-700">Edit</span>
                  </span>
                </summary>
                <div className="mt-3 rounded-lg bg-slate-50 p-3">
                  <ActionForm action={saveCenterAction}>
                    <CenterFields c={c} />
                  </ActionForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Add center" />
        <div className="p-4">
          <ActionForm action={saveCenterAction} submitLabel="Create center" resetOnSuccess>
            <CenterFields />
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
