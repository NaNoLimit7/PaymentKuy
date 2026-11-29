<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->engine = 'InnoDB';

            $table->id();
            $table->char('uuid', 36)->unique();
            $table->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $table->string('sku', 50);
            $table->string('name', 150);
            $table->text('description')->nullable();
            $table->decimal('price', 18, 2);
            $table->char('currency', 3)->default('IDR');
            $table->unsignedInteger('stock')->default(100);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['merchant_id', 'sku'], 'uq_products_merchant_sku');
            $table->index(['is_active', 'merchant_id'], 'idx_products_active_merchant');
        });

        if (DB::getDriverName() !== 'sqlite') {
            DB::statement('ALTER TABLE `products` ADD CONSTRAINT `chk_products_price` CHECK (`price` > 0)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
