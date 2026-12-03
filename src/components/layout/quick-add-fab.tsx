"use client";

import Link from "next/link";
import { Plus } from "lucide-react";

/**
 * Mobile-only Floating Action Button (FAB) for instant 1-tap expense logging
 * from authenticated Dashboard, Transactions, and Budgets screens.
 */
export function QuickAddFab() {
  return (
    <Link
      href="/transactions/new"
      aria-label="Record new transaction"
      title="Record new transaction"
      className="md:hidden fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 h-12 px-4 rounded-full bg-primary text-white font-bold text-sm shadow-lg hover:bg-primary-hover active:scale-95 transition-all border border-white/15"
    >
      <Plus className="w-5 h-5" />
      <span>Add</span>
    </Link>
  );
}
