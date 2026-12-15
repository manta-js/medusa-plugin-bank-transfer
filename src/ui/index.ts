/** Generic native Admin UI; the consuming application chooses its route and scope. */
export { BankTransfers } from "../admin/components/bank-transfers";
export type { BankTransfersProps } from "../admin/components/bank-transfers";
export { OrderBankTransfer } from "../admin/widgets/order-bank-transfer";
export type { OrderBankTransferProps } from "../admin/widgets/order-bank-transfer";
export { useOrderBankTransfer } from "../admin/lib/use-order-bank-transfer";
export type { OrderBankTransferResource } from "../admin/lib/use-order-bank-transfer";
export { bankLabel } from "../admin/i18n";
