"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ExportCsvButton } from "@/components/galmee/export-csv-button";
import { ReportScreen } from "@/components/galmee/report-screen";
import { createReportFetcher, ROW_CAP } from "@/lib/galmee/report";
import { billRow, owedRow, paymentRow, RENTAL_REPORTS, runnerClient, SOURCES, type LeaseInfo, type SourceRunner } from "@/lib/reports";
import { createClient } from "@/lib/supabase/client";

const fail = (message: string) => ({ data: null, error: { message } });

/**
 * Rent collected, bills due and who owes now over the Galmee period picker. Rows come straight from Supabase with the
 * user's session (RLS keeps them to this business); offline, the last loaded copy shows with a "saved copy" badge.
 */
export function RentalsReportsView({ lang, today }: { lang: string; today: string }) {
  const tm = useTranslations("methods");
  const fetcher = useMemo(() => {
    const supabase = createClient();
    const leaseInfo = async (ids: string[]) => {
      const map = new Map<string, LeaseInfo>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase
          .from("rn_lease_board")
          .select("id, tenant_name, tenant_phone, property_name, unit_label")
          .in("id", ids.slice(i, i + 200));
        if (error) throw new Error(error.message);
        for (const l of data) if (l.id) map.set(l.id, { renter: l.tenant_name ?? "", phone: l.tenant_phone, property: l.property_name ?? "", unit: l.unit_label ?? "" });
      }
      return map;
    };
    const runners: Record<string, SourceRunner> = {
      [SOURCES.payments]: async (range, limit) => {
        if (!range) return fail("range_required");
        const { data, error } = await supabase
          .from("rn_payments")
          .select("id, created_at, amount, method, reference, lease_id")
          .gte("created_at", range.from)
          .lt("created_at", range.to)
          .order("created_at")
          .limit(limit);
        if (error) return fail(error.message);
        try {
          const leases = await leaseInfo([...new Set(data.map((p) => p.lease_id))]);
          return { data: data.map((p) => paymentRow(p, leases, (m) => (tm.has(m) ? tm(m) : m))), error: null };
        } catch (e) {
          return fail(e instanceof Error ? e.message : "lease_lookup_failed");
        }
      },
      // Bills by due day: the period's dates are compared with `due_on` (a date, Addis Ababa).
      [SOURCES.bills]: async (range, limit) => {
        if (!range) return fail("range_required");
        const day = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
        const { data, error } = await supabase
          .from("rn_invoice_board")
          .select("id, due_on, tenant_name, property_name, unit_label, amount, paid, balance")
          .gte("due_on", day(range.from))
          .lt("due_on", day(range.to))
          .order("due_on")
          .limit(limit);
        return error ? fail(error.message) : { data: data.map(billRow), error: null };
      },
      // "Who owes now" ignores the period.
      [SOURCES.owed]: async (_range, limit) => {
        const { data, error } = await supabase
          .from("rn_lease_board")
          .select("id, tenant_name, tenant_phone, property_name, unit_label, open_balance, overdue, oldest_overdue_on")
          .gt("open_balance", 0)
          .order("open_balance", { ascending: false })
          .limit(Math.min(limit, ROW_CAP + 1));
        return error ? fail(error.message) : { data: data.map(owedRow), error: null };
      },
    };
    return createReportFetcher(runnerClient(runners));
  }, [tm]);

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
