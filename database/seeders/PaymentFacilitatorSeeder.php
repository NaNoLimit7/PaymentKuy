<?php

namespace Database\Seeders;

use App\Enums\ReceiptStatus;
use App\Models\BlockchainReceipt;
use App\Models\Customer;
use App\Models\Merchant;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PaymentToken;
use App\Models\Transaction;
use App\Services\AuditLogService;
use App\Services\AuthService;
use App\Services\TokenizationService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class PaymentFacilitatorSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $merchants = $this->seedMerchants();
            $customers = Customer::factory()->count(10)->create();
            $orders = $this->seedOrders($merchants, $customers);
            $tokens = $this->seedPaymentTokens($customers);
            $this->seedTransactions($orders, $tokens);
            $this->confirmReceipts();

            if (! app(AuditLogService::class)->verifyChain()) {
                throw new RuntimeException('Audit log hash chain is invalid.');
            }

            $this->command?->info(sprintf(
                'Seeded %d merchants, %d customers, %d orders, %d payment tokens, %d transactions, %d receipts.',
                Merchant::count(),
                Customer::count(),
                Order::count(),
                PaymentToken::count(),
                Transaction::count(),
                BlockchainReceipt::count(),
            ));
        });
    }

    /**
     * @return Collection<int, Merchant>
     */
    private function seedMerchants(): Collection
    {
        $alphaKey = AuthService::DEFAULT_SANDBOX_SERVER_KEY;
        $betaKey = 'PK-SBX-SERVER-'.strtoupper(bin2hex(random_bytes(8)));

        $alpha = Merchant::create([
            'uuid' => (string) Str::uuid(),
            'merchant_code' => AuthService::SANDBOX_MERCHANT_CODE,
            'name' => 'Kopi & Kriya Nusantara',
            'business_category' => 'Kopi & Kuliner',
            'email' => 'pemilik@kopikriya.id',
            'api_key_hash' => hash('sha256', $alphaKey),
            'api_key_hint' => substr($alphaKey, 0, 14).'...'.substr($alphaKey, -4),
            'sandbox_server_key' => $alphaKey,
            'snap_client_key' => AuthService::DEFAULT_SANDBOX_CLIENT_KEY,
            'bank_name' => 'BCA',
            'bank_account_number' => '5420881920',
            'bank_account_holder' => 'Kopi & Kriya Nusantara',
            'settlement_schedule' => 'Otomatis Harian • 17:00 WIB',
            'webhook_url' => 'https://api.kopikriya.id/webhooks/paymentkuy',
            'webhook_events' => ['transaction.settled', 'settlement.disbursed'],
            'status' => 'active',
        ]);

        $beta = Merchant::create([
            'uuid' => (string) Str::uuid(),
            'merchant_code' => 'MRC-BETA-0002',
            'name' => 'Toko Beta',
            'business_category' => 'Fashion & Kriya',
            'email' => 'admin@tokobeta.test',
            'api_key_hash' => hash('sha256', $betaKey),
            'api_key_hint' => substr($betaKey, 0, 14).'...'.substr($betaKey, -4),
            'sandbox_server_key' => $betaKey,
            'snap_client_key' => 'PK-SBX-CLIENT-'.strtoupper(bin2hex(random_bytes(8))),
            'bank_name' => 'Mandiri',
            'bank_account_number' => '137000991122',
            'bank_account_holder' => 'Toko Beta',
            'settlement_schedule' => 'Otomatis Harian • 17:00 WIB',
            'webhook_url' => 'https://api.tokobeta.test/webhooks/paymentkuy',
            'webhook_events' => ['transaction.settled', 'settlement.disbursed'],
            'status' => 'active',
        ]);

        return collect([$alpha, $beta]);
    }

    /**
     * @param  Collection<int, Merchant>  $merchants
     * @param  Collection<int, Customer>  $customers
     * @return Collection<int, Order>
     */
    private function seedOrders(Collection $merchants, Collection $customers): Collection
    {
        return collect(range(0, 19))->map(function (int $index) use ($merchants, $customers): Order {
            $order = Order::factory()->create([
                'merchant_id' => $merchants[$index % $merchants->count()]->getKey(),
                'customer_id' => $customers[$index % $customers->count()]->getKey(),
            ]);

            OrderItem::create([
                'order_id' => $order->id,
                'product_id' => null,
                'product_name' => 'Produk Sandbox UMKM #'.($index + 1),
                'unit_price' => $order->amount,
                'quantity' => 1,
                'subtotal' => $order->amount,
            ]);

            return $order;
        });
    }

    /**
     * @param  Collection<int, Customer>  $customers
     * @return Collection<int, PaymentToken>
     */
    private function seedPaymentTokens(Collection $customers): Collection
    {
        $mockData = [
            ['token_type' => 'card', 'brand' => 'Visa', 'number' => '4111111111111111'],
            ['token_type' => 'card', 'brand' => 'Visa', 'number' => '4000056655665556'],
            ['token_type' => 'card', 'brand' => 'Mastercard', 'number' => '5555555555554444'],
            ['token_type' => 'bank_account', 'brand' => 'BCA', 'number' => '8801081299403127'],
            ['token_type' => 'bank_account', 'brand' => 'Mandiri', 'number' => '8890808129940312'],
            ['token_type' => 'qris', 'brand' => 'QRIS', 'account_ref' => 'QRIS-88A10001'],
            ['token_type' => 'ewallet', 'brand' => 'OVO', 'number' => '0812000000001'],
            ['token_type' => 'ewallet', 'brand' => 'DANA', 'number' => '0812000000002'],
            ['token_type' => 'ewallet', 'brand' => 'GoPay', 'number' => '0812000000003'],
            ['token_type' => 'ewallet', 'brand' => 'ShopeePay', 'number' => '0812000000005'],
        ];

        $service = app(TokenizationService::class);

        return collect($mockData)->map(
            fn (array $data, int $index) => $service->tokenize(
                $customers[$index % $customers->count()],
                $data
            )
        );
    }

    /**
     * @param  Collection<int, Order>  $orders
     * @param  Collection<int, PaymentToken>  $tokens
     */
    private function seedTransactions(Collection $orders, Collection $tokens): void
    {
        $tokenIndex = 0;

        $nextToken = function () use ($tokens, &$tokenIndex): PaymentToken {
            $token = $tokens[$tokenIndex % $tokens->count()];
            $tokenIndex++;

            return $token;
        };

        foreach ($orders->slice(0, 6) as $order) {
            Transaction::pending($order);
        }

        foreach ($orders->slice(6, 6) as $order) {
            $transaction = Transaction::pending($order);
            $transaction->settle($nextToken());
        }

        foreach ($orders->slice(12, 6) as $order) {
            $this->expireTransaction(Transaction::pending($order));
        }

        $mixedOrder = $orders[18];
        $this->expireTransaction(Transaction::pending($mixedOrder));
        Transaction::pending($mixedOrder)->settle($nextToken());

        $multiStatusOrder = $orders[19];
        Transaction::pending($multiStatusOrder);
        $this->expireTransaction(Transaction::pending($multiStatusOrder));
        Transaction::pending($multiStatusOrder)->settle($nextToken());
    }

    private function expireTransaction(Transaction $transaction): void
    {
        $transaction->forceFill([
            'expires_at' => now()->subMinutes(5),
        ])->save();

        $transaction->expire();
    }

    private function confirmReceipts(): void
    {
        BlockchainReceipt::query()
            ->orderBy('id')
            ->get()
            ->each(function (BlockchainReceipt $receipt, int $index): void {
                if ($index % 2 !== 0) {
                    return;
                }

                $receipt->forceFill([
                    'status' => ReceiptStatus::Confirmed,
                    'tx_hash' => '0x'.bin2hex(random_bytes(32)),
                    'block_number' => random_int(12_000_000, 12_999_999),
                    'gas_used' => 48210,
                    'gas_fee' => '0.00115',
                    'attempts' => 1,
                    'next_attempt_at' => null,
                    'submitted_at' => now()->subMinutes(5),
                    'confirmed_at' => now()->subMinutes(4),
                ])->save();
            });
    }
}
