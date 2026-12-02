<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('transaction_fee_breakdowns', function (Blueprint $table) {
            $table->engine = 'InnoDB';

            $table->id();
            $table->foreignId('transaction_id')->unique()->constrained('transactions')->cascadeOnDelete();
            $table->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $table->string('payment_method', 30);
            $table->string('payment_channel', 50)->nullable();
            $table->decimal('gross_amount', 18, 2);
            $table->decimal('mdr_amount', 18, 2);
            $table->decimal('mdr_ppn_amount', 18, 2);
            $table->decimal('platform_margin_amount', 18, 2);
            $table->decimal('platform_admin_amount', 18, 2);
            $table->decimal('platform_gross_fee', 18, 2);
            $table->decimal('platform_ppn_amount', 18, 2);
            $table->decimal('total_fee_amount', 18, 2);
            $table->decimal('net_merchant_amount', 18, 2);
            $table->decimal('estimated_gas_fee', 18, 2)->default('75.00');
            $table->decimal('platform_net_margin', 18, 2);
            $table->timestamps();

            $table->index(['merchant_id', 'created_at'], 'idx_fee_merchant_created');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('transaction_fee_breakdowns');
    }
};
