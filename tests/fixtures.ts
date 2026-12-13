export function fixture() {
  const tables: Record<string, any[]> = {
    settings: [
      {
        id: "settings",
        scope: "shop",
        settings: {
          enabled: true,
          instructions: "Account",
          proof_required: false,
        },
      },
    ],
    proofs: [],
    submissions: [],
    intents: [],
    receipts: [],
    checkouts: [],
  };
  let next = 0;
  const order: any = {
    id: "order",
    customer_id: "alice",
    status: "pending",
    is_draft_order: false,
    currency_code: "eur",
    total: 100,
    items: [{ id: "ol", quantity: 1, unit_price: 100 }],
    payment_collections: [],
  };
  const cart: any = {
    id: "cart",
    customer_id: "alice",
    currency_code: "eur",
    total: 100,
    items: [{ id: "cl", quantity: 1, unit_price: 100 }],
    payment_collection: {
      payment_sessions: [
        {
          provider_id: "pp_bank-transfer_bank",
          status: "pending",
          amount: 100,
          currency_code: "eur",
        },
      ],
    },
  };
  const service: any = {};
  for (const [name, table] of [
    ["BankTransferSettings", "settings"],
    ["BankTransferProofs", "proofs"],
    ["BankTransferSubmissions", "submissions"],
    ["BankTransferIntents", "intents"],
    ["BankTransferReceipts", "receipts"],
    ["BankTransferCheckouts", "checkouts"],
  ]) {
    service["retrieve" + name.slice(0, -1)] = async (id: string) => {
      const row = tables[table].find((value) => value.id === id);
      if (!row) throw new Error("Record not found");
      return row;
    };
    service["list" + name] = async (f: any = {}, c: any = {}) => {
      let rows = tables[table].filter((row) =>
        Object.entries(f).every(([k, v]) =>
          Array.isArray(v) ? v.includes(row[k]) : row[k] === v,
        ),
      );
      if (c.order?.created_at === "DESC") rows = rows.slice().reverse();
      return c.take ? rows.slice(0, c.take) : rows;
    };
    service["create" + name] = async (v: any) => {
      const row = { id: "r" + ++next, ...structuredClone(v) };
      tables[table].push(row);
      return row;
    };
    service["update" + name] = async (v: any) =>
      Object.assign(
        tables[table].find((r) => r.id === v.id),
        structuredClone(v),
      );
    service["delete" + name] = async (id: string) => {
      tables[table] = tables[table].filter((r) => r.id !== id);
    };
  }
  const scope: any = {
    resolve: (name: string) =>
      (
        ({
          bank_transfer: service,
          payment: {
            listPaymentProviders: async () => [
              { id: "pp_bank-transfer_bank", is_enabled: true },
            ],
          },
          locking: { execute: async (_k: string, fn: any) => fn() },
          query: {
            graph: async (q: any) => ({
              data:
                q.entity === "order"
                  ? [order]
                  : q.entity === "cart"
                    ? [cart]
                    : [],
            }),
          },
        }) as any
      )[name],
  };
  return { scope, service, tables, order, cart };
}
export const pdf = Buffer.from("%PDF-1.4\nProof only").toString("base64");
