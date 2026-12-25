import "server-only";
import { readPages } from "@/lib/read-pages";
import { sameName } from "@/lib/same-name";
import { nameKey, rowRef, type ImportRow } from "@/lib/rental-import";
import { createClient } from "@/lib/supabase/server";
import { startLease } from "./rentals";
import { getSession } from "./session";

/** `existing`: doors that already have a renter and were left as they are. */
export type ImportCounts = { doors: number; renters: number; existing: number; failed: number; /** Not moved in: their phone is written for somebody of another name. */ phones: string[] };

type Client = Awaited<ReturnType<typeof createClient>>;

async function readProperties(supabase: Client) {
  const { rows } = await readPages((a, b) => supabase.from("rn_properties").select("id, name").order("id").range(a, b), 5000);
  return new Map(rows.map((p) => [nameKey(p.name), p.id]));
}

const doorKey = (property: string, label: string) => `${property}|${nameKey(label)}`;

/**
 * Adds the properties and doors that are missing, then moves each renter in through `rn_start_lease`.
 * Row-level security keeps every write to this business; sending the same rows again adds nothing twice.
 */
export async function importRentals(rows: ImportRow[]): Promise<ImportCounts> {
  const supabase = await createClient();
  const { tenant } = await getSession();

  let properties = await readProperties(supabase);
  const newNames = new Map(rows.filter((r) => !properties.has(nameKey(r.property))).map((r) => [nameKey(r.property), r.property]));
  if (newNames.size > 0) {
    const { error } = await supabase.from("rn_properties").insert([...newNames.values()].map((name) => ({ name })));
    // A name added by someone else in the meantime is fine; the list is read again below.
    if (error && error.code !== "23505") throw new Error(error.message);
    properties = await readProperties(supabase);
  }

  const readDoors = async () => {
    const { rows: units } = await readPages((a, b) => supabase.from("rn_unit_board").select("id, property_id, label, lease_id").order("id").range(a, b), 20_000);
    return new Map(units.map((u) => [doorKey(u.property_id ?? "", u.label ?? ""), { id: u.id ?? "", taken: Boolean(u.lease_id) }]));
  };
  let doors = await readDoors();
  const missing = rows.flatMap((r) => {
    const property = properties.get(nameKey(r.property));
    return property && !doors.has(doorKey(property, r.door)) ? [{ property_id: property, label: r.door, kind: r.kind, monthly_rent: r.rent }] : [];
  });
  if (missing.length > 0) {
    const { error } = await supabase.from("rn_units").insert(missing);
    if (error) throw new Error(error.message);
    doors = await readDoors();
  }

  const counts: ImportCounts = { doors: missing.length, renters: 0, existing: 0, failed: 0, phones: [] };
  // Two names with one phone in the file itself: the first moves in, the others are named, so they never race.
  const byPhone = new Map<string, string>();
  const queue = rows.filter((r) => {
    if (!r.renter?.phone) return Boolean(r.renter);
    const first = byPhone.get(r.renter.phone);
    if (first === undefined) byPhone.set(r.renter.phone, r.renter.name);
    else if (!sameName(first, r.renter.name)) {
      const property = properties.get(nameKey(r.property));
      // A door that already has its renter is not a problem of this file.
      if (property && doors.get(doorKey(property, r.door))?.taken) return true;
      counts.phones.push(`${r.renter.name} (${r.renter.phone}: ${first})`);
      return false;
    }
    return true;
  });
  // Four at a time keeps a full file inside the time limit without crowding the database.
  const worker = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      const property = properties.get(nameKey(r.property));
      const door = property ? doors.get(doorKey(property, r.door)) : undefined;
      if (!door || !r.renter) {
        counts.failed++;
        continue;
      }
      if (door.taken) {
        counts.existing++;
        continue;
      }
      const { name, phone, start, dueDay, deposit } = r.renter;
      const result = await startLease({ unit: door.id, name, phone, start, rent: r.rent, dueDay, deposit, clientRef: await rowRef(tenant.id, door.id, name, start) });
      if (result.ok) counts.renters++;
      else if (result.error === "unit_occupied") counts.existing++;
      else if (result.error === "phone_of_other") counts.phones.push(`${name} (${phone}: ${"who" in result ? result.who : ""})`);
      else counts.failed++;
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return counts;
}
