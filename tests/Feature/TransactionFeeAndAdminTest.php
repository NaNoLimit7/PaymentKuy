<?php

namespace Tests\Feature;

use App\Contracts\BlockchainGateway;
use App\Gateways\MockBlockchainGateway;
use App\Models\Customer;
use App\Models\Merchant;
use App\Models\Order;
use App\Models\PaymentToken;
use App\Models\Transaction;
use App\Models\TransactionFeeBreakdown;
use App\Models\WebhookLog;
use Database\Seeders\PortalDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class TransactionFeeAndAdminTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        MockBlockchainGateway::reset();
        $this->app->bind(BlockchainGateway::class, MockBlockchainGateway::class);
        $this->seed(PortalDemoSeeder::class);
    }

    public function test_checkout_enforces_minimum_ten_thousand_idr(): void
    {
        $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => [
                'amount' => 9999,
                'notes' => 'Tagihan terlalu kecil',
            ],
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['custom_invoice.amount']);

        $this->assertSame(0, Order::count());

        $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => [
                'amount' => 10000,
                'notes' => 'Tagihan minimum pas',
            ],
        ])
            ->assertCreated()
            ->assertJsonPath('transaction.amount', '10000.00');
    }

    public function test_sandbox_payment_deducts_fees_for_net_settlement_and_enriches_webhook(): void
    {
        $checkout = $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => [
                'amount' => 100000,
                'notes' => 'Order Kopi Unit Economics',
            ],
        ])->assertCreated();

        $trxRef = $checkout->json('transaction.reference');

        $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/pay", [
            'payment_method' => 'qris',
            'payment_channel' => 'QRIS',
        ])->assertOk();

        $transaction = Transaction::where('reference', $trxRef)->firstOrFail();

        $this->assertDatabaseHas(TransactionFeeBreakdown::class, [
            'transaction_id' => $transaction->id,
            'payment_method' => 'qris',
            'gross_amount' => '100000.00',
            'mdr_amount' => '700.00',
            'mdr_ppn_amount' => '77.00',
            'platform_gross_fee' => '800.00',
            'platform_ppn_amount' => '88.00',
            'total_fee_amount' => '1665.00',
            'net_merchant_amount' => '98335.00',
            'estimated_gas_fee' => '75.00',
            'platform_net_margin' => '725.00',
        ]);

        $webhook = WebhookLog::latest('id')->firstOrFail();
        $this->assertSame('100000.00', $webhook->payload['data']['gross_amount']);
        $this->assertSame('1665.00', $webhook->payload['data']['total_fee']);
        $this->assertSame('98335.00', $webhook->payload['data']['net_merchant_amount']);

        $merchantToken = $this->postJson('/api/v1/mock-auth/merchant/login')
            ->assertOk()
            ->json('token');

        $profile = $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertOk()
            ->assertJsonPath('stats.gross_volume', '100000.00')
            ->assertJsonPath('stats.total_fees', '1665.00')
            ->assertJsonPath('stats.net_volume', '98335.00')
            ->assertJsonPath('stats.available_balance', '98335.00');

        $this->assertStringNotContainsString('platform_net_margin', $profile->getContent());

        $this->withToken($merchantToken)
            ->postJson('/api/v1/merchant/settlement/disburse')
            ->assertCreated()
            ->assertJsonPath('settlement.amount', '98335.00')
            ->assertJsonPath('available_balance', '0.00');
    }

    public function test_legacy_transaction_without_fee_breakdown_keeps_full_gross_balance(): void
    {
        $merchant = Merchant::firstOrFail();
        $customer = Customer::factory()->create();
        $token = PaymentToken::factory()->create(['customer_id' => $customer->id]);

        $legacyOrder = Order::factory()->create([
            'merchant_id' => $merchant->id,
            'customer_id' => $customer->id,
            'amount' => 85000,
        ]);
        $legacyTrx = Transaction::pending($legacyOrder);
        $legacyTrx->settle($token);

        TransactionFeeBreakdown::where('transaction_id', $legacyTrx->id)->delete();

        $checkout = $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => ['amount' => 100000],
        ])->assertCreated();

        $this->postJson("/api/v1/sandbox/transactions/{$checkout->json('transaction.reference')}/pay", [
            'payment_method' => 'qris',
        ])->assertOk();

        $merchantToken = $this->postJson('/api/v1/mock-auth/merchant/login')
            ->assertOk()
            ->json('token');

        $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertOk()
            ->assertJsonPath('stats.gross_volume', '185000.00')
            ->assertJsonPath('stats.total_fees', '1665.00')
            ->assertJsonPath('stats.net_volume', '183335.00')
            ->assertJsonPath('stats.available_balance', '183335.00');
    }

    public function test_m2m_api_payment_records_fee_breakdown(): void
    {
        $apiKey = 'pk_test_'.Str::random(24);
        $merchant = Merchant::create([
            'uuid' => (string) Str::uuid(),
            'merchant_code' => 'MRC-M2M-FEE',
            'name' => 'Toko API Eksternal',
            'api_key_hash' => hash('sha256', $apiKey),
            'status' => 'active',
        ]);

        $customer = Customer::factory()->create();
        $token = PaymentToken::factory()->create([
            'customer_id' => $customer->id,
            'token_type' => 'ewallet',
            'brand' => 'GoPay',
        ]);
        $order = Order::factory()->create([
            'merchant_id' => $merchant->id,
            'customer_id' => $customer->id,
            'amount' => 100000,
        ]);
        $trx = Transaction::pending($order);

        $this->withHeaders([
            'X-Api-Key' => $apiKey,
            'Idempotency-Key' => (string) Str::uuid(),
        ])->postJson("/api/v1/transactions/{$trx->uuid}/pay", [
            'payment_token' => $token->token,
        ])
            ->assertOk()
            ->assertJsonPath('gross_amount', '100000.00')
            ->assertJsonPath('total_fee', '3108.00')
            ->assertJsonPath('net_merchant_amount', '96892.00');
    }

    public function test_admin_dashboard_enforces_role_guard_and_aggregates_per_merchant_profit(): void
    {
        $this->getJson('/api/v1/admin/dashboard')->assertUnauthorized();

        $customerToken = $this->postJson('/api/v1/mock-auth/switch', ['role' => 'customer'])
            ->assertOk()
            ->json('token');

        $this->withToken($customerToken)
            ->getJson('/api/v1/admin/dashboard')
            ->assertForbidden();

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        $merchantToken = $this->postJson('/api/v1/mock-auth/merchant/login')
            ->assertOk()
            ->json('token');

        $this->withToken($merchantToken)
            ->getJson('/api/v1/admin/dashboard')
            ->assertForbidden();

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        $this->postJson('/api/v1/mock-auth/switch', ['role' => 'admin'])
            ->assertUnprocessable();

        $checkout = $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => ['amount' => 100000],
        ])->assertCreated();

        $this->postJson("/api/v1/sandbox/transactions/{$checkout->json('transaction.reference')}/pay", [
            'payment_method' => 'qris',
        ])->assertOk();

        $adminToken = $this->postJson('/api/v1/mock-auth/admin/login')
            ->assertOk()
            ->assertJsonPath('role', 'admin')
            ->assertJsonPath('is_mock', true)
            ->json('token');

        $this->withToken($adminToken)
            ->getJson('/api/v1/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('totals.fee_transactions_count', 1)
            ->assertJsonPath('totals.gross_volume', '100000.00')
            ->assertJsonPath('totals.mdr_pass_through', '700.00')
            ->assertJsonPath('totals.ppn_collected', '165.00')
            ->assertJsonPath('totals.platform_gross_fee', '800.00')
            ->assertJsonPath('totals.estimated_gas_fee', '75.00')
            ->assertJsonPath('totals.platform_net_margin', '725.00')
            ->assertJsonPath('totals.merchant_net_settlement', '98335.00')
            ->assertJsonPath('merchants.0.platform_net_margin_idr', 725)
            ->assertJsonPath('merchants.0.net_merchant_idr', 98335);
    }
}
