import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261211161500BankCheckout extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists bank_transfer_checkout (id text primary key,request_key text not null,generation integer not null default 1,cart_id text not null,intent_id text null,previous jsonb null,order_id text null,status text not null default 'preparing' check(status in ('preparing','prepared','binding','completed','compensated')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),deleted_at timestamptz null);`,
    );
    this.addSql(
      `create unique index if not exists bank_transfer_checkout_key_unique on bank_transfer_checkout(request_key) where deleted_at is null;`,
    );
    this.addSql(
      `create index if not exists "IDX_bank_transfer_checkout_deleted_at" on bank_transfer_checkout(deleted_at) where deleted_at is null;`,
    );
  }
  // Checkout evidence must survive application rollback.
  override async down(): Promise<void> {}
}
