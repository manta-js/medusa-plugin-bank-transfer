import { useCallback, useEffect, useRef, useState } from "react";
import { bankAdminApiPath } from "./admin-route";
import { api, type Row } from "./api";
export type OrderBankTransferResource = { detail: Row | null; loading: boolean; error: string; refresh: () => Promise<void> };
type Snapshot = { identity: string; detail: Row | null; loading: boolean; error: string };
/** One authenticated projection; a previous base can never reappear, even for one render. */
export function useOrderBankTransfer({ orderId, companyContext = false, enabled = true }: { orderId: string; companyContext?: boolean; enabled?: boolean }): OrderBankTransferResource {
  const base = `${bankAdminApiPath(companyContext)}/orders/${encodeURIComponent(orderId)}`;
  const identity = `${base}:${enabled}`;
  const [snapshot, setSnapshot] = useState<Snapshot>({ identity, detail: null, loading: false, error: "" });
  const generation = useRef(0), active = useRef(identity);
  active.current = identity;
  const refresh = useCallback(async () => {
    if (!enabled || active.current !== identity) return;
    const version = ++generation.current;
    setSnapshot(previous => ({ identity, detail: previous.identity === identity ? previous.detail : null, loading: true, error: "" }));
    try {
      const detail = await api(base);
      if (version === generation.current && active.current === identity) setSnapshot({ identity, detail, loading: false, error: "" });
    } catch (failure) {
      if (version === generation.current && active.current === identity) setSnapshot(previous => ({ identity, detail: previous.identity === identity ? previous.detail : null, loading: false, error: (failure as Error).message }));
      throw failure;
    }
  }, [base, enabled, identity]);
  useEffect(() => {
    active.current = identity;
    if (enabled && orderId) void refresh().catch(() => undefined);
    else setSnapshot({ identity, detail: null, loading: false, error: "" });
    return () => { generation.current++; if (active.current === identity) active.current = ""; };
  }, [refresh, enabled, orderId, identity]);
  const visible = snapshot.identity === identity;
  const detail = visible && snapshot.detail?.order?.id === orderId && (!snapshot.detail.bank_transfer || snapshot.detail.bank_transfer.order_id === orderId) ? snapshot.detail : null;
  return { detail, loading: visible ? snapshot.loading : enabled && Boolean(orderId), error: visible ? snapshot.error : "", refresh };
}
