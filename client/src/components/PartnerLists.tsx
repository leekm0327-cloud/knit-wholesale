import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import type { ReorderNotice } from "@/lib/reorder";

type Lists = {
  catalog?: {
    search: string;
    category: string;
    mode: "all" | "selected" | "frequent" | null;
    quantities: Record<number, number>;
    notice: ReorderNotice | null;
    product: number;
  };
  orders?: {
    query: string;
    withTracking: boolean;
    statusFilter: string;
    dateRange: string;
    fromDate: string;
    toDate: string;
    order: number;
    invoice: boolean;
  };
};

const ListsContext = createContext<Lists | null>(null);

// Keep input only for a list/detail round trip in this tab. Discard it when
// leaving the workflow or changing account, including when using browser Back.
export function PartnerLists({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const { user } = useAuth();
  const section = path === "/catalog" || path.startsWith("/products/") ? "catalog"
    : /^\/(orders|invoice)(\/|$)/.test(path) ? "orders" : "";
  const lists = useMemo<Lists>(() => ({}), [user?.id, section]);
  return <ListsContext.Provider value={lists}>{children}</ListsContext.Provider>;
}

export function usePartnerLists() {
  const local = useRef<Lists>({});
  return useContext(ListsContext) ?? local.current;
}

export function useReturnFocus(id: string | undefined, ready: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (!id || !ready || done.current) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (!target) return;
      done.current = true;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, ready]);
}
