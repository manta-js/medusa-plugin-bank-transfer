import { bankLabel } from "../../../i18n";
import { BankTransfers } from "../../../components/bank-transfers";
export default function CompanyBankTransfers() { return <BankTransfers companyContext/>; }

export const handle = { breadcrumb: () => bankLabel("Bank transfers"), seo: () => ({ title: bankLabel("Bank transfers") }) };
