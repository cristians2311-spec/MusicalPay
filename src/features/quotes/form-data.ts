import "server-only";
import { createClient } from "@/lib/supabase/server";
import { quoteBudgetSchema } from "./budget";

export async function getQuoteFormData(bandId: number) {
  const supabase = await createClient();
  const results = await Promise.all([
    supabase.from("clients").select("id,name,phone").eq("band_id", bandId).is("archived_at", null).order("name"),
    supabase.from("roles").select("id,name").eq("band_id", bandId).eq("is_active", true).order("sort_order"),
    supabase.from("members").select("id,name").eq("band_id", bandId).eq("is_active", true).is("archived_at", null).order("name"),
    supabase.from("member_roles").select("member_id,role_id").eq("band_id", bandId),
    supabase.from("expense_categories").select("id,name").eq("band_id", bandId).eq("is_active", true).order("sort_order"),
    supabase.from("formations").select("id,name,budget,is_default").eq("band_id", bandId).eq("is_active", true).order("name"),
  ]);
  if (results.some((result) => result.error)) throw new Error("No se pudieron cargar los clientes, roles y formatos. Inténtalo nuevamente.");
  const clients = results[0].data ?? [];
  const roles = results[1].data ?? [];
  const members = results[2].data ?? [];
  const memberRoles = results[3].data ?? [];
  const categories = results[4].data ?? [];
  const formations = results[5].data ?? [];
  const memberOptions = members.map((member) => ({ id: Number(member.id), name: String(member.name), roleIds: memberRoles.filter((role) => role.member_id === member.id).map((role) => Number(role.role_id)) }));
  return {
    clients: clients.map((client) => ({ id: Number(client.id), name: String(client.name), phone: client.phone as string | null })),
    roles: roles.map((role) => ({ id: Number(role.id), name: String(role.name) })),
    members: memberOptions,
    categories: categories.map((category) => ({ id: Number(category.id), name: String(category.name) })),
    formats: formations.flatMap((formation) => {
      const parsed = quoteBudgetSchema.safeParse(formation.budget);
      if (!parsed.success) return [];
      const people: typeof parsed.data.people = parsed.data.people.map((person) => ({
        ...person,
        memberId: memberOptions.some((member) => member.id === person.memberId && person.roleIds.every((role) => member.roleIds.includes(role)))
          ? person.memberId : undefined,
      }));
      return [{ id: Number(formation.id), name: String(formation.name), isDefault: formation.is_default === true, budget: { ...parsed.data, people } }];
    }),
  };
}
export type QuoteFormData = Awaited<ReturnType<typeof getQuoteFormData>>;
