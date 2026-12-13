import { Migration } from "@medusajs/framework/mikro-orm/migrations";
/** Existing checkout receipts keep their native-session behavior. */
export class Migration20261213033000BankSelection extends Migration {
  override async up(): Promise<void> {
    this.addSql("alter table bank_transfer_checkout add column if not exists payment_selection jsonb null;");
  }
  // Durable authorization evidence survives an application rollback.
  override async down(): Promise<void> {}
}
