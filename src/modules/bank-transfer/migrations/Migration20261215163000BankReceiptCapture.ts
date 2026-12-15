import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261215163000BankReceiptCapture extends Migration {
  override async up(): Promise<void> {
    this.addSql("alter table bank_transfer_receipt add column if not exists capture_id text null;");
    this.addSql("alter table bank_transfer_receipt add column if not exists capture_baseline jsonb null;");
    this.addSql("create unique index if not exists \"IDX_bank_transfer_receipt_capture_id_unique\" on \"bank_transfer_receipt\" (\"capture_id\") where deleted_at is null;");
  }
  // Financial correlation survives application rollback.
  override async down(): Promise<void> {}
}
