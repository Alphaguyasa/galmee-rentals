"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ExportCsvButton } from "@/components/galmee/export-csv-button";
import { ReportScreen } from "@/components/galmee/report-screen";
import { createReportFetcher, ROW_CAP } from "@/lib/galmee/report";
import { billRow, owedRow, paymentRow, RENTAL_REPORTS, runnerClient, SOURCES, type LeaseInfo, type SourceRunner } from "@/lib/reports";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/client";

type CancelRow = { id: string; lease_id: string; created_at: string; amount: number | string; method: string; reason: string };
const fail = (message: string) => ({ data: null, error: { message } });

/** Turns a read that throws into the kit's data-or-error answer. */
async function answer<R>(read: () => Promise<R[]>) {
  try {
    return { data: await read(), error: null };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "report_failed");
  }
}

/**
 * Rent collected, bills due and who owes now over the Galmee period picker. Rows come straight from Supabase with the
 * user's session (RLS keeps them to this business); offline, the last loaded copy shows with a "saved copy" badge.
 */
export function RentalsReportsView({ lang, today, hasCancellations }: { lang: string; today: string; /** Whether this database can cancel a payment. */ hasCancellations: boolean }) {
  const tFix = useTranslations("corrections");
  const tm = useTranslations("methods");
  const fetcher = useMemo(() => {
    const supabase = createClient();
    const leaseInfo = async (ids: string[]) => {
      const rows = await readByIds(ids, (some, a, b) =>
        supabase.from("rn_lease_board").select("id, tenant_name, tenant_phone, property_name, unit_label").in("id", some).order("id").range(a, b),
      );
      return new Map<string, LeaseInfo>(
        rows.flatMap((l) => (l.id ? [[l.id, { renter: l.tenant_name ?? "", phone: l.tenant_phone, property: l.property_name ?? "", unit: l.unit_label ?? "" }]] : [])),
      );
    };
    const runners: Record<string, SourceRunner> = {
      [SOURCES.payments]: async (range, limit) => {
        if (!range) return fail("range_required");
        return answer(async () => {
          const { rows } = await readPages(
            (a, b) =>
              supabase
                .from("rn_payments")
                .select("id, created_at, amount, method, reference, lease_id")
                .gte("created_at", range.from).lt("created_at", range.to)
                .order("created_at").order("id").range(a, b),
            limit,
          );
          // A cancelled payment is taken out again on the day it was cancelled, on a line of its own.
          const { rows: cancelled } = hasCancellations
            ? await readPages<CancelRow>(async (a, b) => {
                const { data, error } = await (supabase as unknown as SupabaseClient)
                  .from("rn_payment_cancellations")
                  .select("id, lease_id, created_at, amount, method, reason")
                  .gte("created_at", range.from).lt("created_at", range.to)
                  .order("created_at").order("id").range(a, b);
                return { data: data as CancelRow[] | null, error };
              }, limit)
            : { rows: [] };
          const all = [...rows, ...cancelled.map((c) => ({ ...c, amount: -Number(c.amount), reference: `${tFix("cancelled")}: ${c.reason}` }))].sort((a, b) => a.created_at.localeCompare(b.created_at));
          const leases = await leaseInfo([...new Set(all.map((p) => p.lease_id))]);
          return all.map((p) => paymentRow(p, leases, (m) => (tm.has(m) ? tm(m) : m)));
        });
      },
      // Bills by due day: the period's dates are compared with `due_on` (a date, Addis Ababa).
      [SOURCES.bills]: async (range, limit) => {
        if (!range) return fail("range_required");
        const day = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
        return answer(async () => {
          const { rows } = await readPages(
            (a, b) =>
              supabase
                .from("rn_invoice_board")
                .select("id, due_on, tenant_name, property_name, unit_label, amount, paid, balance")
                .gte("due_on", day(range.from)).lt("due_on", day(range.to))
                .order("due_on").order("id").range(a, b),
            limit,
          );
          return rows.map(billRow);
        });
      },
      // "Who owes now" ignores the period.
      [SOURCES.owed]: (_range, limit) =>
        answer(async () => {
          const { rows } = await readPages(
            (a, b) =>
              supabase
                .from("rn_lease_board")
                .select("id, tenant_name, tenant_phone, property_name, unit_label, open_balance, overdue, oldest_overdue_on")
                .gt("open_balance", 0)
                .order("open_balance", { ascending: false }).order("id").range(a, b),
            Math.min(limit, ROW_CAP + 1),
          );
          return rows.map(owedRow);
        }),
    };
    return createReportFetcher(runnerClient(runners));
  }, [tm, tFix, hasCancellations]);

  return (
    <ReportScreen
      defs={RENTAL_REPORTS}
      lang={lang}
      today={today}
      fetcher={fetcher}
      actions={({ def, period, rows }) => <ExportCsvButton def={def} period={period} rows={rows} lang={lang} filenameBase="galmee-rentals" />}
    />
  );
}
