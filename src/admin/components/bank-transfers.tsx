import { bankAdminApiPath } from "../lib/admin-route";
import { bankLabel, useBankLocale, bankPagination, bankLocale } from "../i18n";
import { bankReviewStatus } from "../lib/bank-table-state";
import { TableFilterMenu } from "../lib/table-filter-menu";
import { bankTransferRow } from "../lib/bank-transfer-row";
import { Badge, StatusBadge, Button, Container, Drawer, Heading, Text, DataTable, useDataTable, createDataTableColumnHelper, type DataTableFilteringState, type DataTableSortingState } from "@medusajs/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, money, type Row } from "../lib/api";
import { useOrderBankTransfer } from "../lib/use-order-bank-transfer";
import { BankTransferDetails } from "./bank-transfer-details";
const helper = createDataTableColumnHelper<Row>();
export type BankTransfersProps = { companyContext?: boolean };
export const BankTransfers = ({ companyContext = false }: BankTransfersProps = {}) => {
  useBankLocale();
  const apiPath = bankAdminApiPath(companyContext);
  const [rows, setRows] = useState<Row[]>([]), [selectedId, setSelectedId] = useState("");
  const [customerNames, setCustomerNames] = useState<Record<string, { name: string; email: string }>>({});
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [sorting, setSorting] = useState<DataTableSortingState>({ id: "created_at", desc: true });
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const reviewStatus = bankReviewStatus(filtering), pageSize = 20;
  const order = `${sorting?.desc ? "-" : ""}${sorting?.id || "created_at"}`;
  const [offset, setOffset] = useState(0), [count, setCount] = useState(0), [listLoading, setListLoading] = useState(true);
  const generation = useRef(0);
  const detail = useOrderBankTransfer({ orderId: selectedId, companyContext, enabled: Boolean(selectedId) });
  const choose = (id: string) => setSelectedId(id);
  useEffect(() => { generation.current++; setRows([]); setCount(0); setOffset(0); setSelectedId(""); setBusy(false); setError(""); }, [companyContext]);
  const refreshList = useCallback(async () => {
    const version = ++generation.current; setListLoading(true); setError("");
    try { const data = await api(`${apiPath}?${new URLSearchParams({ limit: String(pageSize), offset: String(offset), order, ...(reviewStatus === "all" ? {} : { status: reviewStatus }), ...(search.trim() ? { q: search.trim() } : {}) })}`);
      if (version !== generation.current) return;
      setCount(data.count ?? 0);
      if (offset > 0 && offset >= (data.count ?? 0)) { setOffset(Math.max(0, Math.ceil(data.count / pageSize) - 1) * pageSize); return; }
      setRows(data.bank_transfers || []);
    } catch (problem) { if (version === generation.current) setError((problem as Error).message); }
    finally { if (version === generation.current) setListLoading(false); }
  }, [apiPath, offset, reviewStatus, search, order]);
  useEffect(() => { void refreshList(); return () => { generation.current++; }; }, [refreshList]);
  useEffect(() => {
    let live = true;
    setCustomerNames({});
    const ids = [...new Set(rows.map(row => row.order?.customer_id).filter((id): id is string => typeof id === "string" && Boolean(id)))];
    void Promise.all(ids.map(async id => {
      try {
        const response = await api(`/admin/customers/${encodeURIComponent(id)}?fields=id,first_name,last_name,email`);
        const customer = response.customer;
        if (!customer || customer.id !== id) return null;
        return [id, { name: [customer.first_name, customer.last_name].filter(Boolean).join(" "), email: customer.email || "" }] as const;
      } catch { return null; }
    })).then(entries => { if (live) setCustomerNames(Object.fromEntries(entries.filter(entry => entry !== null))); });
    return () => { live = false; };
  }, [rows]);
  const changePage = (next: number) => { setSelectedId(""); setOffset(next); };
  const columns = [
    helper.display({ id: "order", header: bankLabel("Order"), cell: ({ row }) => {
      const original = row.original;
      const display = bankTransferRow(original);
      return <><button className="font-medium text-ui-fg-base hover:underline" disabled={listLoading} aria-expanded={selectedId === original.order_id} onClick={() => void choose(original.order_id)}>#{original.order?.display_id || original.order_id.slice(-8)}</button>{display.orderStatus && <Badge className="ml-2" size="2xsmall" color="red">{bankLabel(display.orderStatus)}</Badge>}</>;
    }}),
    ...(companyContext ? [helper.display({ id: "company", header: bankLabel("Company"), cell: ({ row }) => <Text size="small" title={bankLabel("Billing company")}>{row.original.order?.billing_address?.company || row.original.order?.shipping_address?.company || bankLabel("Company unavailable")}</Text> })] : []),
    helper.display({ id: "customer", header: bankLabel(companyContext ? "Buyer" : "Customer"), cell: ({ row }) => {
      const customer = customerNames[row.original.order?.customer_id];
      const email = customer?.email || row.original.order?.email;
      return <div><Text size="small" weight="plus">{customer?.name || bankLabel("Name unavailable")}</Text>{email && <Text size="xsmall" className="text-ui-fg-subtle">{email}</Text>}</div>;
    } }),
    helper.accessor(row => row.status, { id: "status", enableSorting: true, header: bankLabel("Proof review"), cell: ({ row }) => <StatusBadge color={bankTransferRow(row.original).proof === "Approved" ? "green" : bankTransferRow(row.original).proof === "Rejected" ? "red" : bankTransferRow(row.original).proof === "Pending review" ? "orange" : "grey"}>{bankLabel(bankTransferRow(row.original).proof)}</StatusBadge> }),
    helper.display({ id: "funds", header: bankLabel("Funds"), cell: ({ row }) => <StatusBadge color={bankTransferRow(row.original).funds === "Received" ? "green" : ["Partially received", "Awaiting funds"].includes(bankTransferRow(row.original).funds) ? "orange" : ["Refunded", "Partially refunded"].includes(bankTransferRow(row.original).funds) ? "purple" : "grey"}>{bankLabel(bankTransferRow(row.original).funds)}</StatusBadge> }),
    helper.accessor(row => row.totals?.total ?? row.order?.total, { id: "expected", header: bankLabel("Expected"), align: "right", cell: ({ row }) => money(row.original.totals?.total ?? row.original.order?.total, row.original.order?.currency_code) }),
    helper.accessor(row => row.bank_totals?.captured ?? row.totals?.captured, { id: "received", header: bankLabel("Received"), align: "right", cell: ({ row }) => money(row.original.bank_totals?.captured ?? row.original.totals?.captured, row.original.order?.currency_code) }),
    helper.accessor(row => row.bank_totals?.refunded ?? row.totals?.refunded, { id: "refunded", header: bankLabel("Refunded"), align: "right", cell: ({ row }) => money(row.original.bank_totals?.refunded ?? row.original.totals?.refunded, row.original.order?.currency_code) }),
    helper.accessor(row => row.totals?.remaining, { id: "remaining", header: bankLabel("Remaining"), align: "right", cell: ({ row }) => money(row.original.totals?.remaining, row.original.order?.currency_code) }),
    helper.accessor("created_at", { header: bankLabel("Created"), enableSorting: true, cell: ({ getValue }) => getValue() ? new Date(getValue()).toLocaleDateString(bankLocale()) : "—" }),
  ];
  const table = useDataTable({
    columns, data: rows, rowCount: count, getRowId: row => row.order_id,
    isLoading: listLoading, autoResetPageIndex: false,
    search: { state: search, onSearchChange: value => { setSelectedId(""); setOffset(0); setSearch(value); }, debounce: 300 },
    sorting: { state: sorting, onSortingChange: value => { setSelectedId(""); setOffset(0); setSorting(value); } },
    filters: [{ id: "status", label: bankLabel("Review status"), type: "radio", options: [
      { value: "pending", label: bankLabel("Pending review") }, { value: "approved", label: bankLabel("Approved") }, { value: "rejected", label: bankLabel("Rejected") },
    ] }],
    filtering: { state: filtering, onFilteringChange: value => {
      if (listLoading) return;
      changePage(0);
      setFiltering(value);
    } },
    pagination: { state: { pageIndex: offset / pageSize, pageSize }, onPaginationChange: value => {
      if (!listLoading) changePage(value.pageIndex * pageSize);
    } },
    onRowClick: (event, row) => {
      if (listLoading || event.defaultPrevented || (event.target as HTMLElement).closest("a,button,input,select,textarea,[role=menuitem]")) return;
      const orderId = row.original?.order_id ?? row.order_id;
      if (typeof orderId === "string" && orderId) void choose(orderId);
    },
  });

  return <div data-bank-transfers-admin>
    <Container className="min-w-0 overflow-hidden p-0" aria-busy={listLoading}>
      <div className="px-6 py-4"><Heading>{bankLabel("Bank transfers")}</Heading><Text size="small" className="text-ui-fg-subtle">{bankLabel("Review proof of transfer and record received funds separately.")}</Text></div>
      {error && <div className="px-6 pb-4"><Text role="alert" className="text-ui-fg-error">{error}</Text></div>}<DataTable instance={table}><DataTable.Toolbar className="flex items-center justify-between px-6 py-3" translations={{ clearAll: bankLabel("Clear all") }}><TableFilterMenu instance={table}/><div className="flex items-center gap-x-2"><DataTable.Search placeholder={bankLabel("Search order number")} /><DataTable.SortingMenu /></div></DataTable.Toolbar><DataTable.Table emptyState={{ empty: { heading: bankLabel("No bank transfers"), description: bankLabel("Orders placed with the bank transfer provider will appear here.") }, filtered: { heading: bankLabel("No matching bank transfers"), description: bankLabel("Change or clear the review filter.") } }}/><DataTable.Pagination translations={bankPagination()}/></DataTable></Container>
    <Drawer open={Boolean(selectedId)} onOpenChange={open => { if (!open && !busy) setSelectedId(""); }}><Drawer.Content className="overflow-hidden"><Drawer.Header className="shrink-0"><Drawer.Title>{bankLabel("Bank transfer")}</Drawer.Title><Drawer.Description>{bankLabel("Review proof of transfer and record received funds separately.")}</Drawer.Description></Drawer.Header><Drawer.Body className="min-h-0 flex-1 space-y-5 overflow-y-auto">{selectedId && <BankTransferDetails key={`${companyContext}:${selectedId}`} orderId={selectedId} companyContext={companyContext} resource={detail} onChanged={refreshList} onBusyChange={setBusy}/>}</Drawer.Body><Drawer.Footer className="shrink-0"><Button variant="secondary" disabled={busy} onClick={() => setSelectedId("")}>{bankLabel("Close")}</Button></Drawer.Footer></Drawer.Content></Drawer>
  </div>;
};
export default BankTransfers;
