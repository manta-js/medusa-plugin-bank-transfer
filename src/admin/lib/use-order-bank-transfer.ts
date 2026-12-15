import { useCallback, useEffect, useRef, useState } from "react";
import { bankAdminApiPath } from "./admin-route";
import { api, type Row } from "./api";
export type OrderBankTransferResource = { detail: Row | null; loading: boolean; error: string; refresh: () => Promise<void> };
/** Share one authenticated, generation-fenced projection between a host and panel. */
export function useOrderBankTransfer({ orderId, companyContext = false, enabled = true }: { orderId: string; companyContext?: boolean; enabled?: boolean }): OrderBankTransferResource {
  const [detail, setDetail] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const generation = useRef(0);
  const base = `${bankAdminApiPath(companyContext)}/orders/${encodeURIComponent(orderId)}`;
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const version = ++generation.current;
    setLoading(true); setError("");
    try { const result = await api(base); if (version === generation.current) setDetail(result); }
    catch (failure) { if (version === generation.current) setError((failure as Error).message); throw failure; }
    finally { if (version === generation.current) setLoading(false); }
  }, [base, enabled]);
  useEffect(() => { setDetail(null); setError(""); setLoading(false); if (enabled && orderId) void refresh().catch(() => undefined); return () => { generation.current++; }; }, [refresh, enabled, orderId]);
  return { detail, loading, error, refresh };
}
