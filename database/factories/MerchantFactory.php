<?php

namespace Database\Factories;

use App\Models\Merchant;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Merchant>
 */
class MerchantFactory extends Factory
{
    public function definition(): array
    {
        $serverKey = 'PK-SBX-SERVER-'.strtoupper(bin2hex(random_bytes(8)));

        return [
            'uuid' => (string) Str::uuid(),
            'merchant_code' => 'MRC-'.strtoupper(Str::random(6)),
            'name' => fake()->company(),
            'business_category' => 'Kopi & Kuliner',
            'email' => fake()->unique()->safeEmail(),
            'api_key_hash' => hash('sha256', $serverKey),
            'api_key_hint' => substr($serverKey, 0, 14).'...'.substr($serverKey, -4),
            'sandbox_server_key' => $serverKey,
            'snap_client_key' => 'PK-SBX-CLIENT-'.strtoupper(bin2hex(random_bytes(8))),
            'bank_name' => 'BCA',
            'bank_account_number' => '5420881920',
            'bank_account_holder' => 'Sandbox UMKM',
            'settlement_schedule' => 'Otomatis Harian • 17:00 WIB',
            'webhook_url' => 'https://api.kopikriya.id/webhooks/paymentkuy',
            'webhook_events' => ['transaction.settled', 'settlement.disbursed'],
            'status' => 'active',
        ];
    }

    public function inactive(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => 'inactive',
        ]);
    }
}
