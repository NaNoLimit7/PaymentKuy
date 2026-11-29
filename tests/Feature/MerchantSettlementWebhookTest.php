<?php

namespace Tests\Feature;

use App\Contracts\BlockchainGateway;
use App\Gateways\MockBlockchainGateway;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MerchantSettlementWebhookTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        MockBlockchainGateway::reset();
        $this->app->bind(BlockchainGateway::class, MockBlockchainGateway::class);
        $this->seed();
    }

    public function test_page_6_and_6b_settlement_disbursement_and_simulated_webhook_flow(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail(); // 85.000

        $co = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 2]], // 170.000
        ])->assertStatus(201);

        $trxRef = $co->json('transaction.reference');

        $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/pay", [
            'payment_method' => 'ewallet',
            'payment_channel' => 'GoPay',
            'phone_number' => '081234567890',
        ])->assertStatus(200);

        $merchantToken = $this->postJson('/api/v1/mock-auth/switch', ['role' => 'merchant'])
            ->assertStatus(200)
            ->json('token');

        // Update webhook settings on Page 6B
        $this->withToken($merchantToken)
            ->putJson('/api/v1/merchant/webhook', [
                'webhook_url' => 'https://webhook.kopikriya.id/callback',
                'events' => ['transaction.settled', 'settlement.disbursed'],
            ])
            ->assertStatus(200)
            ->assertJsonPath('webhook.webhook_url', 'https://webhook.kopikriya.id/callback');

        // Inspect Page 6 dashboard credentials
        $dashboard = $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/dashboard')
            ->assertStatus(200);

        $this->assertStringStartsWith('PK-SBX-SERVER-', $dashboard->json('credentials.server_key'));
        $this->assertStringStartsWith('PK-SBX-CLIENT-', $dashboard->json('credentials.snap_client_key'));
        $initialAvailable = (float) $dashboard->json('stats.available_balance');
        $this->assertGreaterThanOrEqual(170000, $initialAvailable);

        // Inspect Page 6B settlement overview + simulated webhook log from the payment above
        $settlementView = $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/settlement')
            ->assertStatus(200)
            ->assertJsonPath('bank.bank_name', 'BCA')
            ->assertJsonPath('bank.bank_account_number', '5420881920');

        $this->assertNotEmpty($settlementView->json('webhook_logs'));

        // Disburse full available balance on Page 6B
        $disburse = $this->withToken($merchantToken)
            ->postJson('/api/v1/merchant/settlement/disburse')
            ->assertStatus(201)
            ->assertJsonPath('settlement.status', 'disbursed')
            ->assertJsonPath('available_balance', '0.00')
            ->assertJsonPath('webhook_dispatched', true);

        $this->assertSame((int) round($initialAvailable), $disburse->json('settlement.amount_idr'));

        // Disbursing again with 0 balance fails cleanly with 422
        $this->withToken($merchantToken)
            ->postJson('/api/v1/merchant/settlement/disburse')
            ->assertStatus(422);

        // Audit chain verification stays intact including settlement.disbursed entry
        $serverKey = $dashboard->json('credentials.server_key');
        $this->withHeader('X-Api-Key', $serverKey)
            ->getJson('/api/v1/audit/verify')
            ->assertStatus(200)
            ->assertJsonPath('valid', true);
    }
}
