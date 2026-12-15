import { bankLabel, useBankLocale, bankPagination } from "../../i18n";
import { useSearchParams } from "react-router-dom";
import { CreditCard } from "@medusajs/icons";
import { bankReviewStatus } from "../../lib/bank-table-state";
import { TableFilterMenu } from "../../lib/table-filter-menu";
import { bankTransferRow } from "../../lib/bank-transfer-row";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Text,
  DataTable,
  useDataTable,
  createDataTableColumnHelper,
  type DataTableFilteringState,
} from "@medusajs/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, download, money, type Row } from "../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const BankTransfers = () => {
  useBankLocale();
  const [search] = useSearchParams();
  const companyContext = search.get("context") === "company";
  const [rows, setRows] = useState<Row[]>([]),
    [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<Row | null>(null),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reason, setReason] = useState("");
  const [amount, setAmount] = useState(""),
    [reference, setReference] = useState("");
  const [filtering, setFiltering] = useState<DataTableFilteringState>({});
  const reviewStatus = bankReviewStatus(filtering);
  const pageSize = 20;
  const [offset, setOffset] = useState(0),
    [count, setCount] = useState(0),
    [listLoading, setListLoading] = useState(true);
  const listGeneration = useRef(0);
  const generation = useRef(0),
    receiptKey = useRef({ signature: "", key: "" });
  useEffect(() => {
    // Never retain generic/B2C rows or details when entering Company tracking.
    generation.current++;
    listGeneration.current++;
    setRows([]);
    setCount(0);
    setOffset(0);
    setSelectedId("");
    setDetail(null);
    setLoading(false);
    setError("");
    setNotice("");
  }, [companyContext]);
  const base = (id = selectedId) =>
    `/admin/bank-transfers/orders/${encodeURIComponent(id)}`;
  const choose = async (id: string) => {
    const version = ++generation.current;
    setSelectedId(id);
    setDetail(null);
    setLoading(true);
    setError("");
    setNotice("");
    setReason("");
    setAmount("");
    setReference("");
    try {
      const result = await api(base(id));
      if (version === generation.current) {
        setDetail(result);
        const remaining = result.bank_transfer?.totals?.remaining;
        if (typeof remaining === "number") setAmount(String(remaining));
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setLoading(false);
    }
  };
  const refreshList = useCallback(async () => {
    const version = ++listGeneration.current;
    setListLoading(true);
    try {
      const data = await api(`/admin/bank-transfers?limit=${pageSize}&offset=${offset}${reviewStatus === "all" ? "" : `&status=${reviewStatus}`}${companyContext ? "&context=company" : ""}`);
      if (version !== listGeneration.current) return;
      const total = data.count ?? 0;
      setCount(total);
      // A deletion on the final page returns to the last existing page.
      if (offset > 0 && offset >= total) {
        setOffset(Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize);
        return;
      }
      setRows(data.bank_transfers || []);
    } catch (e) {
      if (version === listGeneration.current) setError((e as Error).message);
    } finally {
      if (version === listGeneration.current) setListLoading(false);
    }
  }, [offset, reviewStatus, companyContext]);
  useEffect(() => {
    void refreshList();
    return () => { listGeneration.current++; };
  }, [refreshList]);
  useEffect(() => () => { generation.current++; }, []);
  const changePage = (nextOffset: number) => {
    generation.current++;
    setSelectedId("");
    setDetail(null);
    setLoading(false);
    setError("");
    setNotice("");
    setOffset(nextOffset);
  };
  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    const version = generation.current,
      id = selectedId;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await job();
      if (version !== generation.current) return;
      const data = await api(base(id));
      if (version === generation.current) {
        setDetail(data);
        setNotice(bankLabel("Bank transfer tracking refreshed"));
        await refreshList();
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  };
  const columns = [
    helper.display({ id: "order", header: bankLabel("Order"), cell: ({ row }) => {
      const original = row.original;
      const display = bankTransferRow(original);
      return <><button className="font-medium text-ui-fg-interactive hover:underline" disabled={busy || listLoading} aria-expanded={selectedId === original.order_id} onClick={() => void choose(original.order_id)}>#{original.order?.display_id || original.order_id.slice(-8)}</button>{display.orderStatus && <Badge className="ml-2" size="2xsmall" color="red">{bankLabel(display.orderStatus)}</Badge>}</>;
    }}),
    helper.display({ id: "customer", header: bankLabel("Customer"), cell: ({ row }) => bankTransferRow(row.original).customer }),
    helper.display({ id: "proof", header: bankLabel("Proof review"), cell: ({ row }) => <Badge size="2xsmall" color={row.original.proof && row.original.status === "approved" ? "green" : row.original.status === "rejected" ? "red" : "grey"}>{bankLabel(bankTransferRow(row.original).proof)}</Badge> }),
    helper.display({ id: "funds", header: bankLabel("Funds"), cell: ({ row }) => <Badge size="2xsmall" color={bankTransferRow(row.original).funds === "Received" ? "green" : "grey"}>{bankLabel(bankTransferRow(row.original).funds)}</Badge> }),
    helper.accessor(row => row.totals?.total ?? row.order?.total, { id: "expected", header: bankLabel("Expected"), align: "right", cell: ({ row }) => money(row.original.totals?.total ?? row.original.order?.total, row.original.order?.currency_code) }),
    helper.accessor(row => row.totals?.captured, { id: "received", header: bankLabel("Received"), align: "right", cell: ({ row }) => money(row.original.totals?.captured, row.original.order?.currency_code) }),
    helper.accessor(row => row.totals?.refunded, { id: "refunded", header: bankLabel("Refunded"), align: "right", cell: ({ row }) => money(row.original.totals?.refunded, row.original.order?.currency_code) }),
    helper.accessor(row => row.totals?.remaining, { id: "remaining", header: bankLabel("Remaining"), align: "right", cell: ({ row }) => money(row.original.totals?.remaining, row.original.order?.currency_code) }),
  ];
  const table = useDataTable({
    columns, data: rows, rowCount: count, getRowId: row => row.order_id,
    isLoading: listLoading || busy, autoResetPageIndex: false,
    filters: [{ id: "status", label: bankLabel("Review status"), type: "radio", options: [
      { value: "pending", label: bankLabel("Pending review") }, { value: "approved", label: bankLabel("Approved") }, { value: "rejected", label: bankLabel("Rejected") },
    ] }],
    filtering: { state: filtering, onFilteringChange: value => {
      if (busy) return;
      changePage(0);
      setFiltering(value);
    } },
    pagination: { state: { pageIndex: offset / pageSize, pageSize }, onPaginationChange: value => {
      if (!busy && !listLoading) changePage(value.pageIndex * pageSize);
    } },
    onRowClick: (event, row) => {
      if (busy || listLoading || event.defaultPrevented || (event.target as HTMLElement).closest("a,button,input,select,textarea,[role=menuitem]")) return;
      void choose(row.order_id);
    },
  });
  const state = detail?.bank_transfer,
    order = detail?.order;
  const totals = state?.totals || {};
  const currency = order?.currency_code || "eur";
  return (
    <div className="flex flex-col gap-6" data-bank-transfers-admin>
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Heading>{bankLabel("Bank transfers")}</Heading>
            <Text>{bankLabel("Review proof of transfer and record received funds separately.")}</Text>
          </div>

        </div>
      </Container>
      {error && (
        <Container>
          <Text role="alert" className="text-ui-fg-error">
            {error}
          </Text>
        </Container>
      )}
      {notice && <Text role="status">{notice}</Text>}
      <div className="flex min-w-0 flex-col gap-6">
        <Container className="min-w-0 overflow-hidden p-0" aria-busy={listLoading}>
          <DataTable instance={table}>
            <DataTable.Toolbar className="justify-between" translations={{ clearAll: bankLabel("Clear all") }}>
              <TableFilterMenu instance={table} />
            </DataTable.Toolbar>
            <DataTable.Table emptyState={{
              empty: { heading: bankLabel("No bank transfers"), description: bankLabel("Orders placed with the bank transfer provider will appear here.") },
              filtered: { heading: bankLabel("No matching bank transfers"), description: bankLabel("Change or clear the review filter.") },
            }} />
            <DataTable.Pagination translations={bankPagination()} />
          </DataTable>
        </Container>
        {selectedId ? (
          <Container
            className="flex min-w-0 flex-col gap-6"
            data-bank-transfer-detail
          >
            {loading ? (
              <div
                className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
                aria-label={bankLabel("Loading bank transfer")}
              />
            ) : (
              detail && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <Heading level="h2">
                      {bankLabel("Order")} {order?.display_id || selectedId.slice(-8)}
                    </Heading>
                    <Badge>{bankLabel(state?.message || "Awaiting transfer")}</Badge>
                  </div>
                  <Text>
                    {bankLabel("Transfer reference:")}{" "}
                    {state?.reference || order?.display_id || selectedId}
                  </Text>
                  <div className="grid gap-4 md:grid-cols-4">
                    <div>
                      <Text size="small">{bankLabel("Order total")}</Text>
                      <Text weight="plus">
                        {money(totals.total ?? order?.total, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">{bankLabel("Net received")}</Text>
                      <Text weight="plus" data-bank-paid>
                        {money(totals.paid, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">{bankLabel("Refunded")}</Text>
                      <Text weight="plus">{money(totals.refunded, currency)}</Text>
                    </div>
                    <div>
                      <Text size="small">{bankLabel("Remaining balance")}</Text>
                      <Text weight="plus" data-bank-remaining>
                        {money(totals.remaining, currency)}
                      </Text>
                    </div>
                  </div>
                  <section className="flex flex-col gap-4">
                    <Heading level="h3">{bankLabel("Customer proof of transfer")}</Heading>
                    {(detail.proofs || []).length ? (
                      detail.proofs.map((proof: Row) => (
                        <div
                          key={proof.id}
                          className="flex min-w-0 flex-wrap items-center justify-between gap-4"
                        >
                          <Text className="min-w-0 break-words">
                            {proof.filename}
                          </Text>
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              const version = generation.current;
                              void run(() =>
                                download(
                                  `${base()}/proof/${encodeURIComponent(proof.id)}/download`,
                                  proof.filename,
                                  () => generation.current === version,
                                ),
                              );
                            }}
                          >{bankLabel("Download proof")}</Button>
                        </div>
                      ))
                    ) : (
                      <Text>{bankLabel("No proof submitted.")}</Text>
                    )}
                    <Label htmlFor="bank-review-reason">{bankLabel("Review reason")}<Input
                        id="bank-review-reason"
                        value={reason}
                        maxLength={1000}
                        disabled={busy}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </Label>
                    <div className="flex flex-wrap gap-4">
                      {(
                        [
                          ["approve", "Accept proof"],
                          ["reject", "Request new proof"],
                        ] as const
                      ).map(([action, label]) => (
                        <Button
                          key={action}
                          variant={
                            action === "approve" ? "primary" : "secondary"
                          }
                          disabled={busy || !(detail.proofs || []).length}
                          onClick={() =>
                            void run(async () => {
                              await api(`${base()}/review`, "POST", {
                                action,
                                ...(reason.trim()
                                  ? { reason: reason.trim() }
                                  : {}),
                              });
                            })
                          }
                        >
                          {bankLabel(label)}
                        </Button>
                      ))}
                    </div>
                    <Text size="small">{bankLabel("Accepting proof does not mark any payment as received.")}</Text>
                    {state?.review_reason && (
                      <Text>{bankLabel("Latest reason:")} {state.review_reason}</Text>
                    )}
                  </section>
                  {
                    <form
                      className="flex flex-col gap-4"
                      data-bank-receipt-form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const signature = `${selectedId}:${amount}:${reference.trim()}`;
                        if (signature !== receiptKey.current.signature)
                          receiptKey.current = {
                            signature,
                            key: crypto.randomUUID(),
                          };
                        void run(async () => {
                          await api(`${base()}/receipts`, "POST", {
                            amount,
                            reference: reference.trim(),
                            idempotency_key: receiptKey.current.key,
                          });
                          setReference("");
                          setAmount("");
                          receiptKey.current = { signature: "", key: "" };
                        });
                      }}
                    >
                      <Heading level="h3">{bankLabel("Record received funds")}</Heading>
                      <Text size="small">{bankLabel("This action records funds the merchant has received. It does not move money in a bank account.")}</Text>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Label htmlFor="bank-receipt-amount">
                          {bankLabel("Amount received")} ({currency.toUpperCase()})
                          <Input
                            id="bank-receipt-amount"
                            type="number"
                            min="0"
                            step="any"
                            required
                            disabled={busy || totals.remaining === 0}
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                          />
                        </Label>
                        <Label htmlFor="bank-receipt-reference">{bankLabel("Transfer reference")}<Input
                            id="bank-receipt-reference"
                            maxLength={500}
                            required
                            disabled={busy || totals.remaining === 0}
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                          />
                        </Label>
                      </div>
                      <div>
                        <Button
                          type="submit"
                          disabled={
                            busy ||
                            totals.remaining === 0 ||
                            !amount ||
                            Number(amount) <= 0 ||
                            !reference.trim()
                          }
                        >
                          {busy ? bankLabel("Saving…") : bankLabel("Record received funds")}
                        </Button>
                      </div>
                    </form>
                  }
                </>
              )
            )}
          </Container>
        ) : (
          <Container>
            <Heading level="h2">{bankLabel("Select an order")}</Heading>
            <Text>{bankLabel("Open an order to review its proof of transfer and remaining balance.")}</Text>
          </Container>
        )}
      </div>
    </div>
  );
};
export default BankTransfers;
export const config = defineRouteConfig({ label: "Bank transfers", translationNs: "manta-bank-transfer", icon: CreditCard });
