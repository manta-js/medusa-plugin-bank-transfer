import { useSearchParams } from "react-router-dom";
import { CreditCard } from "@medusajs/icons";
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
  Table,
  Select,
} from "@medusajs/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, download, money, type Row } from "../../lib/api";
const BankTransfers = () => {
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
  const [reviewStatus, setReviewStatus] = useState("all");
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
        setNotice("Bank transfer tracking refreshed");
        await refreshList();
      }
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  };
  const state = detail?.bank_transfer,
    order = detail?.order;
  const totals = state?.totals || {};
  const currency = order?.currency_code || "eur";
  return (
    <div className="flex flex-col gap-6" data-bank-transfers-admin>
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Heading>Bank transfers</Heading>
            <Text>
              Review proof of transfer and record received funds separately.
            </Text>
          </div>
          <div className="w-48">
            <Select value={reviewStatus} onValueChange={(value) => { changePage(0); setReviewStatus(value); }} disabled={busy}>
              <Select.Trigger aria-label="Review status"><Select.Value /></Select.Trigger>
              <Select.Content>
                <Select.Item value="all">All reviews</Select.Item>
                <Select.Item value="pending">Pending review</Select.Item>
                <Select.Item value="approved">Approved</Select.Item>
                <Select.Item value="rejected">Rejected</Select.Item>
              </Select.Content>
            </Select>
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
        <Container className="flex min-w-0 flex-col gap-3" aria-busy={listLoading}>
          <Heading level="h2">Transfer tracking</Heading>
          {listLoading && <Text role="status">Loading bank transfers…</Text>}
          {!rows.length && !listLoading ? (
            <Text>
              No bank transfers to track. Orders placed with the bank transfer
              provider will appear here.
            </Text>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header><Table.Row>
                  <Table.HeaderCell>Order</Table.HeaderCell><Table.HeaderCell>Customer</Table.HeaderCell>
                  <Table.HeaderCell>Proof review</Table.HeaderCell><Table.HeaderCell>Funds</Table.HeaderCell>
                  <Table.HeaderCell>Expected</Table.HeaderCell><Table.HeaderCell>Received</Table.HeaderCell><Table.HeaderCell>Refunded</Table.HeaderCell><Table.HeaderCell>Remaining</Table.HeaderCell>
                </Table.Row></Table.Header>
                <Table.Body>{rows.map(row => {
                  const display = bankTransferRow(row);
                  return <Table.Row key={row.order_id} data-bank-order={row.order_id} className={selectedId === row.order_id ? "bg-ui-bg-subtle" : ""}>
                    <Table.Cell><button className="font-medium text-ui-fg-interactive hover:underline" disabled={busy || listLoading} aria-expanded={selectedId === row.order_id} onClick={() => void choose(row.order_id)}>#{row.order?.display_id || row.order_id.slice(-8)}</button>{display.orderStatus && <Badge className="ml-2" size="2xsmall" color="red">{display.orderStatus}</Badge>}</Table.Cell>
                    <Table.Cell>{display.customer}</Table.Cell>
                    <Table.Cell><Badge size="2xsmall" color={row.proof && row.status === "approved" ? "green" : row.status === "rejected" ? "red" : "grey"}>{display.proof}</Badge></Table.Cell>
                    <Table.Cell><Badge size="2xsmall" color={display.funds === "Received" ? "green" : "grey"}>{display.funds}</Badge></Table.Cell>
                    <Table.Cell>{money(row.totals?.total ?? row.order?.total, row.order?.currency_code)}</Table.Cell>
                    <Table.Cell>{money(row.totals?.captured, row.order?.currency_code)}</Table.Cell>
                    <Table.Cell>{money(row.totals?.refunded, row.order?.currency_code)}</Table.Cell>
                    <Table.Cell>{money(row.totals?.remaining, row.order?.currency_code)}</Table.Cell>
                  </Table.Row>;
                })}</Table.Body>
              </Table>
            </div>
          )}
          <Table.Pagination
            count={count}
            pageSize={pageSize}
            pageIndex={offset / pageSize}
            pageCount={Math.ceil(count / pageSize)}
            canPreviousPage={offset > 0 && !listLoading && !busy}
            canNextPage={offset + pageSize < count && !listLoading && !busy}
            previousPage={() => changePage(Math.max(0, offset - pageSize))}
            nextPage={() => changePage(offset + pageSize)}
          />
        </Container>
        {selectedId ? (
          <Container
            className="flex min-w-0 flex-col gap-6"
            data-bank-transfer-detail
          >
            {loading ? (
              <div
                className="h-24 animate-pulse rounded-lg bg-ui-bg-subtle"
                aria-label="Loading bank transfer"
              />
            ) : (
              detail && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <Heading level="h2">
                      Order {order?.display_id || selectedId.slice(-8)}
                    </Heading>
                    <Badge>{state?.message || "Awaiting transfer"}</Badge>
                  </div>
                  <Text>
                    Transfer reference:{" "}
                    {state?.reference || order?.display_id || selectedId}
                  </Text>
                  <div className="grid gap-4 md:grid-cols-4">
                    <div>
                      <Text size="small">Order total</Text>
                      <Text weight="plus">
                        {money(totals.total ?? order?.total, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">Net received</Text>
                      <Text weight="plus" data-bank-paid>
                        {money(totals.paid, currency)}
                      </Text>
                    </div>
                    <div>
                      <Text size="small">Refunded</Text>
                      <Text weight="plus">{money(totals.refunded, currency)}</Text>
                    </div>
                    <div>
                      <Text size="small">Remaining balance</Text>
                      <Text weight="plus" data-bank-remaining>
                        {money(totals.remaining, currency)}
                      </Text>
                    </div>
                  </div>
                  <section className="flex flex-col gap-4">
                    <Heading level="h3">Customer proof of transfer</Heading>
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
                          >
                            Download proof
                          </Button>
                        </div>
                      ))
                    ) : (
                      <Text>No proof submitted.</Text>
                    )}
                    <Label htmlFor="bank-review-reason">
                      Review reason
                      <Input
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
                          {label}
                        </Button>
                      ))}
                    </div>
                    <Text size="small">
                      Accepting proof does not mark any payment as received.
                    </Text>
                    {state?.review_reason && (
                      <Text>Latest reason: {state.review_reason}</Text>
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
                      <Heading level="h3">Record received funds</Heading>
                      <Text size="small">
                        This action records funds the merchant has received. It
                        does not move money in a bank account.
                      </Text>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Label htmlFor="bank-receipt-amount">
                          Amount received ({currency.toUpperCase()})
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
                        <Label htmlFor="bank-receipt-reference">
                          Transfer reference
                          <Input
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
                          {busy ? "Saving…" : "Record received funds"}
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
            <Heading level="h2">Select an order</Heading>
            <Text>
              Open an order to review its proof of transfer and remaining
              balance.
            </Text>
          </Container>
        )}
      </div>
    </div>
  );
};
export default BankTransfers;
export const config = defineRouteConfig({ label: "Bank transfers", icon: CreditCard });
