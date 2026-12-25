"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, Download, FileUp } from "lucide-react";
import { importRentalsAction, type ImportResult } from "@/actions/import";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { formatEthiopianDate } from "@/lib/ethiopian-date";
import { formatBirr } from "@/lib/money";
import { checkRows, IMPORT_MAX_ROWS, mapColumns, missingColumns, parseCsv, templateCsv, type CheckedRow, type MissingColumn } from "@/lib/rental-import";
import { steadily } from "@/lib/galmee/steady";

type Loaded =
  | { kind: "none" | "unreadable" | "empty" }
  | { kind: "tooMany"; count: number }
  | { kind: "missing"; columns: MissingColumn[] }
  | { kind: "checked"; fileName: string; rows: CheckedRow[] };

const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Pick a CSV, see every row checked, then add the good rows. */
export function RentalImport({ today }: { today: string }) {
  const t = useTranslations("rentalImport");
  const locale = useLocale() as Locale;
  const [loaded, setLoaded] = useState<Loaded>({ kind: "none" });
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();
  const templateHref = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(templateCsv())}`, []);

  async function onFile(file: File | undefined) {
    setResult(null);
    if (!file) return setLoaded({ kind: "none" });
    if (file.size > MAX_FILE_BYTES) return setLoaded({ kind: "unreadable" });
    let text: string;
    try {
      text = await file.text();
    } catch {
      return setLoaded({ kind: "unreadable" });
    }
    // An .xlsx file is a zip archive ("PK"): ask for CSV instead of showing garbage rows.
    if (text.startsWith("PK")) return setLoaded({ kind: "unreadable" });
    const [header, ...data] = parseCsv(text);
    if (!header || data.length === 0) return setLoaded({ kind: "empty" });
    if (data.length > IMPORT_MAX_ROWS) return setLoaded({ kind: "tooMany", count: data.length });
    const map = mapColumns(header);
    const missing = missingColumns(map);
    if (missing.length > 0) return setLoaded({ kind: "missing", columns: missing });
    setLoaded({ kind: "checked", fileName: file.name, rows: checkRows(data, map, today) });
  }

  const good = loaded.kind === "checked" ? loaded.rows.flatMap((r) => (r.row ? [{ ...r, row: r.row }] : [])) : [];
  const bad = loaded.kind === "checked" ? loaded.rows.filter((r) => !r.row) : [];

  function onImport() {
    startTransition(steadily(async () => {
      const res = await importRentalsAction(good.map((r) => r.row));
      setResult(res);
      if (res.ok && res.failed === 0 && res.phones.length === 0) setLoaded({ kind: "none" });
    }));
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <ol className="grid list-decimal gap-1 pl-5 text-sm text-muted-foreground">
        <li>{t("step1")}</li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>
      <p className="text-sm">{t("paidHint")}</p>
      <a href={templateHref} download="rent-book.csv" className="flex min-h-12 items-center gap-2 justify-self-start text-sm font-semibold text-primary underline underline-offset-4">
        <Download className="size-4" aria-hidden />
        {t("template")}
      </a>
      <label className="grid gap-2">
        <span className="text-sm font-semibold">{t("chooseFile")}</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void onFile(e.currentTarget.files?.[0])}
          className="block w-full rounded-md border bg-card p-3 text-sm file:mr-3 file:rounded-sm file:border-0 file:bg-primary file:px-3 file:py-2 file:font-semibold file:text-primary-foreground"
        />
      </label>

      {loaded.kind === "unreadable" ? <Alert>{t("errorUnreadable")}</Alert> : null}
      {loaded.kind === "empty" ? <Alert>{t("errorEmpty")}</Alert> : null}
      {loaded.kind === "tooMany" ? <Alert>{t("errorTooMany", { count: loaded.count, max: IMPORT_MAX_ROWS })}</Alert> : null}
      {loaded.kind === "missing" ? <Alert>{t("errorColumns", { columns: loaded.columns.map((c) => t(`column.${c}`)).join(", ") })}</Alert> : null}

      {loaded.kind === "checked" ? (
        <section aria-labelledby="import-preview" className="grid gap-3">
          <h2 id="import-preview" className="text-lg font-semibold break-words">{t("previewTitle", { file: loaded.fileName })}</h2>
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone="ok" icon={CircleCheck}>{t("readyCount", { count: good.length })}</StatusBadge>
            {bad.length > 0 ? <StatusBadge tone="urgent" icon={CircleAlert}>{t("problemCount", { count: bad.length })}</StatusBadge> : null}
          </div>
          {bad.length > 0 ? (
            <div className="grid gap-2">
              <p className="text-sm">{t("problemHint")}</p>
              <ul className="grid divide-y rounded-md border bg-card text-sm">
                {bad.map((r) => (
                  <li key={r.line} className="grid gap-0.5 p-3">
                    <span className="font-semibold break-words">{[t("line", { line: r.line }), r.property, r.door, r.renter].filter(Boolean).join(" · ")}</span>
                    <span className="text-urgent">{r.problems.map((p) => t(`problem.${p}`)).join(" ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {good.length > 0 ? (
            <ul className="grid divide-y rounded-md border bg-card text-sm">
              {good.map(({ line, row }) => (
                <li key={line} className="grid gap-0.5 p-3">
                  <span className="flex justify-between gap-3">
                    <span className="min-w-0 font-semibold break-words">{row.property} · {row.door}</span>
                    <span className="num shrink-0">{formatBirr(row.rent, locale)}</span>
                  </span>
                  <span className="num text-muted-foreground">
                    {row.renter
                      ? t(row.renter.start > today ? "upToDate" : "billedFrom", { name: row.renter.name, date: formatEthiopianDate(row.renter.start, locale), day: row.renter.dueDay })
                      : t("emptyDoor")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <Button type="button" size="lg" onClick={onImport} disabled={pending || good.length === 0} aria-busy={pending}>
            <FileUp aria-hidden />
            {pending ? t("importing") : t("importButton", { count: good.length })}
          </Button>
        </section>
      ) : null}

      {result ? (
        result.ok ? (
          <p role="status" className="grid gap-1 rounded-md bg-accent p-3 text-sm">
            <span className="font-semibold">{t("done", { doors: result.doors, renters: result.renters })}</span>
            {result.existing > 0 ? <span>{t("doneExisting", { count: result.existing })}</span> : null}
            {result.failed > 0 ? <span className="font-semibold text-urgent">{t("doneFailed", { count: result.failed })}</span> : null}
            {result.phones.length > 0 ? (
              <span className="grid gap-1 text-urgent">
                {t("donePhones")}
                {result.phones.map((p) => (
                  <span key={p} className="font-semibold break-words">{p}</span>
                ))}
              </span>
            ) : null}
          </p>
        ) : (
          <Alert>{t(result.error)}</Alert>
        )
      ) : null}
    </div>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-md bg-urgent/10 p-3 text-sm text-urgent">{children}</p>;
}
