"use client";

import { Printer } from "lucide-react";
import { printReceipt } from "@/components/galmee/print-receipt-button";
import { Button } from "@/components/ui/button";

/** Prints only the statement sheet (A4); "Save as PDF" in the print dialog gives the owner a file. */
export function PrintStatementButton({ targetId, label }: { targetId: string; label: string }) {
  return (
    <Button type="button" size="lg" onClick={() => printReceipt(document.getElementById(targetId))}>
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}
