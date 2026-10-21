import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { adminTabs } from "./tabs";

export default async function AdminIndex() {
  const first = adminTabs(await requireUser())[0];
  if (!first) notFound();
  redirect(first.href);
}
