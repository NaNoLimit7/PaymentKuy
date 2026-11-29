<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $isSqlite = DB::getDriverName() === 'sqlite';

        if (! $isSqlite) {
            DB::unprepared('DROP TRIGGER IF EXISTS trg_trx_final_state');
            DB::unprepared('DROP TRIGGER IF EXISTS trg_audit_no_update');
            DB::statement('ALTER TABLE `transactions` DROP CONSTRAINT `chk_trx_state`');
        }

        Schema::table('merchants', function (Blueprint $table) {
            $table->string('merchant_code', 30)->nullable()->unique()->after('uuid');
            $table->string('business_category', 80)->nullable()->after('name');
            $table->string('email', 190)->nullable()->after('business_category');
            $table->string('sandbox_server_key', 100)->nullable()->after('api_key_hint');
            $table->string('snap_client_key', 100)->nullable()->after('sandbox_server_key');
            $table->string('bank_name', 40)->default('BCA')->after('snap_client_key');
            $table->string('bank_account_number', 40)->default('5420881920')->after('bank_name');
            $table->string('bank_account_holder', 150)->default('Kopi & Kriya Nusantara')->after('bank_account_number');
            $table->string('settlement_schedule', 100)->default('Otomatis Harian • 17:00 WIB')->after('bank_account_holder');
            $table->string('webhook_url', 255)->nullable()->after('settlement_schedule');
            $table->json('webhook_events')->nullable()->after('webhook_url');
        });

        Schema::table('products', function (Blueprint $table) {
            $table->string('category', 40)->default('kuliner')->after('merchant_id');
            $table->string('category_label', 80)->default('Kopi & Kuliner')->after('category');
            $table->string('store_label', 120)->nullable()->after('category_label');
            $table->string('image_url', 255)->nullable()->after('description');
            $table->string('icon', 50)->nullable()->after('image_url');
            $table->index(['category', 'is_active'], 'idx_products_category_active');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->string('notes', 255)->nullable()->after('currency');
            $table->boolean('is_custom_invoice')->default(false)->after('notes');
        });

        Schema::table('payment_tokens', function (Blueprint $table) {
            $table->string('token_type', 20)->change();
            $table->string('account_ref', 60)->nullable()->after('last4');
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->string('status', 20)->default('pending')->change();
            $table->string('payment_method', 30)->nullable()->after('currency');
            $table->string('payment_channel', 50)->nullable()->after('payment_method');
        });

        Schema::table('transaction_state_histories', function (Blueprint $table) {
            $table->string('from_status', 20)->nullable()->change();
            $table->string('to_status', 20)->change();
        });

        DB::table('transactions')
            ->where('status', 'proceed')
            ->update(['status' => 'settled']);

        DB::table('transaction_state_histories')
            ->where('from_status', 'proceed')
            ->update(['from_status' => 'settled']);

        DB::table('transaction_state_histories')
            ->where('to_status', 'proceed')
            ->update(['to_status' => 'settled']);

        DB::table('audit_logs')
            ->where('event_type', 'transaction.proceed')
            ->update(['event_type' => 'transaction.settled']);

        Schema::table('transactions', function (Blueprint $table) {
            $table->enum('status', ['pending', 'settled', 'expired'])->default('pending')->change();
        });

        Schema::table('transaction_state_histories', function (Blueprint $table) {
            $table->enum('from_status', ['pending', 'settled', 'expired'])->nullable()->change();
            $table->enum('to_status', ['pending', 'settled', 'expired'])->change();
        });

        Schema::table('blockchain_receipts', function (Blueprint $table) {
            $table->unsignedBigInteger('gas_used')->nullable()->after('block_number');
            $table->string('gas_fee', 40)->nullable()->after('gas_used');
        });

        Schema::create('settlements', function (Blueprint $table) {
            $table->engine = 'InnoDB';

            $table->id();
            $table->char('uuid', 36)->unique();
            $table->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $table->string('reference', 50)->unique();
            $table->decimal('amount', 18, 2);
            $table->string('bank_name', 40);
            $table->string('bank_account_number', 40);
            $table->string('bank_account_holder', 150);
            $table->string('status', 30)->default('disbursed');
            $table->timestamp('disbursed_at');
            $table->timestamps();

            $table->index(['merchant_id', 'disbursed_at'], 'idx_settlements_merchant_disbursed');
        });

        Schema::create('webhook_logs', function (Blueprint $table) {
            $table->engine = 'InnoDB';

            $table->id();
            $table->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $table->string('event_type', 60);
            $table->string('endpoint_url', 255);
            $table->json('payload');
            $table->char('signature', 64);
            $table->string('status', 40)->default('simulated_delivered');
            $table->unsignedSmallInteger('response_code')->default(200);
            $table->timestamp('delivered_at');
            $table->timestamps();

            $table->index(['merchant_id', 'created_at'], 'idx_webhook_logs_merchant_created');
        });

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->unsignedBigInteger('merchant_id')->nullable()->after('transaction_id');
            $table->unsignedBigInteger('settlement_id')->nullable()->after('merchant_id');

            $table->index('settlement_id', 'idx_audit_settlement');
            $table->foreign('merchant_id', 'fk_audit_merchant')->references('id')->on('merchants');
            $table->foreign('settlement_id', 'fk_audit_settlement')->references('id')->on('settlements');
        });

        if (! $isSqlite) {
            DB::statement(<<<'SQL'
                ALTER TABLE `transactions` ADD CONSTRAINT `chk_trx_state` CHECK (
                    (`status` = 'pending' AND `paid_at` IS NULL AND `expired_at` IS NULL) OR
                    (`status` = 'settled' AND `paid_at` IS NOT NULL AND `payment_token_id` IS NOT NULL
                        AND `expired_at` IS NULL AND `gateway_ref` IS NOT NULL AND `gateway_ref` <> '') OR
                    (`status` = 'expired' AND `paid_at` IS NULL AND `expired_at` IS NOT NULL)
                )
            SQL);

            DB::unprepared(<<<'SQL'
                CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_logs
                FOR EACH ROW
                BEGIN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
                END
            SQL);

            DB::unprepared(<<<'SQL'
                CREATE TRIGGER trg_trx_final_state BEFORE UPDATE ON transactions
                FOR EACH ROW
                BEGIN
                    IF OLD.status IN ('settled', 'expired') AND NEW.status <> OLD.status THEN
                        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'settled/expired is final';
                    END IF;
                END
            SQL);
        }
    }

    public function down(): void
    {
        $isSqlite = DB::getDriverName() === 'sqlite';

        if (! $isSqlite) {
            DB::unprepared('DROP TRIGGER IF EXISTS trg_trx_final_state');
            DB::unprepared('DROP TRIGGER IF EXISTS trg_audit_no_update');
            DB::statement('ALTER TABLE `transactions` DROP CONSTRAINT `chk_trx_state`');
        }

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->dropForeign('fk_audit_settlement');
            $table->dropForeign('fk_audit_merchant');
            $table->dropIndex('idx_audit_settlement');
            $table->dropColumn(['merchant_id', 'settlement_id']);
        });

        Schema::dropIfExists('webhook_logs');
        Schema::dropIfExists('settlements');

        Schema::table('blockchain_receipts', function (Blueprint $table) {
            $table->dropColumn(['gas_used', 'gas_fee']);
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->string('status', 20)->default('pending')->change();
            $table->dropColumn(['payment_method', 'payment_channel']);
        });

        Schema::table('transaction_state_histories', function (Blueprint $table) {
            $table->string('from_status', 20)->nullable()->change();
            $table->string('to_status', 20)->change();
        });

        DB::table('transactions')->where('status', 'settled')->update(['status' => 'proceed']);
        DB::table('transaction_state_histories')->where('from_status', 'settled')->update(['from_status' => 'proceed']);
        DB::table('transaction_state_histories')->where('to_status', 'settled')->update(['to_status' => 'proceed']);
        DB::table('audit_logs')->where('event_type', 'transaction.settled')->update(['event_type' => 'transaction.proceed']);

        Schema::table('transactions', function (Blueprint $table) {
            $table->enum('status', ['pending', 'proceed', 'expired'])->default('pending')->change();
        });

        Schema::table('transaction_state_histories', function (Blueprint $table) {
            $table->enum('from_status', ['pending', 'proceed', 'expired'])->nullable()->change();
            $table->enum('to_status', ['pending', 'proceed', 'expired'])->change();
        });

        Schema::table('payment_tokens', function (Blueprint $table) {
            $table->dropColumn('account_ref');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['notes', 'is_custom_invoice']);
        });

        Schema::table('products', function (Blueprint $table) {
            $table->dropIndex('idx_products_category_active');
            $table->dropColumn(['category', 'category_label', 'store_label', 'image_url', 'icon']);
        });

        Schema::table('merchants', function (Blueprint $table) {
            $table->dropColumn([
                'merchant_code',
                'business_category',
                'email',
                'sandbox_server_key',
                'snap_client_key',
                'bank_name',
                'bank_account_number',
                'bank_account_holder',
                'settlement_schedule',
                'webhook_url',
                'webhook_events',
            ]);
        });
    }
};
