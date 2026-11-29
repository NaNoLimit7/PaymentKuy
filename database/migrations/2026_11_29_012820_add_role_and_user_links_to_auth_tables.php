<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role', 20)->default('customer')->after('email');
        });

        Schema::table('merchants', function (Blueprint $table) {
            $table->foreignId('user_id')->nullable()->after('id')->constrained('users')->nullOnDelete();
            $table->string('api_key_hint', 30)->nullable()->after('api_key_hash');
            $table->unique('user_id', 'uq_merchants_user');
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->foreignId('user_id')->nullable()->after('id')->constrained('users')->nullOnDelete();
            $table->unique('user_id', 'uq_customers_user');
        });
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->dropUnique('uq_customers_user');
            $table->dropConstrainedForeignId('user_id');
        });

        Schema::table('merchants', function (Blueprint $table) {
            $table->dropUnique('uq_merchants_user');
            $table->dropConstrainedForeignId('user_id');
            $table->dropColumn('api_key_hint');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('role');
        });
    }
};
