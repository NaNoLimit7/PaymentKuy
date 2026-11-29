<?php

namespace Tests\Feature;

use App\Contracts\BlockchainGateway;
use App\Enums\ReceiptStatus;
use App\Gateways\MockBlockchainGateway;
use App\Models\BlockchainReceipt;
use App\Models\Customer;
use App\Models\Merchant;
use App\Models\Order;
use App\Models\PaymentToken;
use App\Models\Product;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class MerchantPortalApiTest extends TestCase
{
    use RefreshDatabase;

    private User $merchantUser;

    private Merchant $merchant;

    private string $bearerToken;

    private string $initialApiKey;

    protected function setUp(): void
    {
        parent::setUp();

        $this->app->bind(BlockchainGateway::class, MockBlockchainGateway::class);

        $this->initialApiKey = 'pk_test_'.Str::random(32);
        $this->merchantUser = User::factory()->merchant()->create();
        $this->merchant = Merchant::factory()->create([
            'user_id' => $this->merchantUser->id,
            'name' => 'Toko Alpha Portal',
            'api_key_hash' => hash('sha256', $this->initialApiKey),
            'api_key_hint' => 'pk_test_****init',
        ]);

        $this->bearerToken = $this->merchantUser->createToken('merchant-test')->plainTextToken;
    }

    public function test_merchant_can_view_profile_and_rotate_api_key(): void
    {
        $customer = Customer::factory()->create();
        $token = PaymentToken::factory()->create(['customer_id' => $customer->id]);
        $order = Order::factory()->create([
            'merchant_id' => $this->merchant->id,
            'customer_id' => $customer->id,
            'amount' => 150000,
        ]);
        $trx = Transaction::pending($order);
        $trx->settle($token);

        $this->withToken($this->bearerToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertStatus(200)
            ->assertJsonPath('merchant.name', 'Toko Alpha Portal')
            ->assertJsonPath('merchant.api_key_hint', 'pk_test_****init')
            ->assertJsonPath('stats.orders_count', 1)
            ->assertJsonPath('stats.settled_count', 1)
            ->assertJsonPath('stats.gross_volume', '150000.00')
            ->assertJsonPath('stats.receipts_pending', 1);

        // Rotate API Key
        $rotateRes = $this->withToken($this->bearerToken)
            ->postJson('/api/v1/merchant/api-key/rotate')
            ->assertStatus(200);

        $newKey = $rotateRes->json('merchant_api_key');
        $this->assertStringStartsWith('PK-SBX-SERVER-', $newKey);
        $this->assertNotSame($this->initialApiKey, $newKey);

        // Old key must fail, new key must pass
        $this->withHeader('X-Api-Key', $this->initialApiKey)
            ->getJson('/api/v1/audit/verify')
            ->assertStatus(401);

        $this->withHeader('X-Api-Key', $newKey)
            ->getJson('/api/v1/audit/verify')
            ->assertStatus(200);
    }

    public function test_merchant_can_manage_products_and_submit_own_blockchain_receipt(): void
    {
        // Create & update product
        $prodRes = $this->withToken($this->bearerToken)
            ->postJson('/api/v1/merchant/products', [
                'sku' => 'UB-JACKET-01',
                'name' => 'FILKOM Varsity Jacket',
                'price' => 225000,
                'stock' => 15,
            ])
            ->assertStatus(201)
            ->assertJsonPath('product.sku', 'UB-JACKET-01');

        $productUuid = $prodRes->json('product.uuid');

        $this->withToken($this->bearerToken)
            ->patchJson("/api/v1/merchant/products/{$productUuid}", [
                'price' => 250000,
                'stock' => 20,
            ])
            ->assertStatus(200)
            ->assertJsonPath('product.price', '250000.00')
            ->assertJsonPath('product.stock', 20);

        // Seed transaction + pending receipt and submit via merchant endpoint
        $customer = Customer::factory()->create();
        $token = PaymentToken::factory()->create(['customer_id' => $customer->id]);
        $order = Order::factory()->create([
            'merchant_id' => $this->merchant->id,
            'customer_id' => $customer->id,
        ]);
        $trx = Transaction::pending($order);
        $trx->settle($token);

        $receipt = BlockchainReceipt::where('transaction_id', $trx->id)->firstOrFail();

        $this->withToken($this->bearerToken)
            ->getJson('/api/v1/merchant/receipts?status=pending')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data');

        $this->withToken($this->bearerToken)
            ->postJson("/api/v1/merchant/receipts/{$receipt->id}/submit")
            ->assertStatus(200)
            ->assertJsonPath('submitted', true)
            ->assertJsonPath('receipt.status', ReceiptStatus::Confirmed->value);
    }

    public function test_merchant_is_isolated_from_other_merchants_data(): void
    {
        $otherMerchant = Merchant::factory()->create();
        $otherProduct = Product::factory()->create(['merchant_id' => $otherMerchant->id]);

        $otherCustomer = Customer::factory()->create();
        $otherToken = PaymentToken::factory()->create(['customer_id' => $otherCustomer->id]);
        $otherOrder = Order::factory()->create([
            'merchant_id' => $otherMerchant->id,
            'customer_id' => $otherCustomer->id,
        ]);
        $otherTrx = Transaction::pending($otherOrder);
        $otherTrx->settle($otherToken);
        $otherReceipt = BlockchainReceipt::where('transaction_id', $otherTrx->id)->firstOrFail();

        $this->withToken($this->bearerToken)
            ->getJson('/api/v1/merchant/orders')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');

        $this->withToken($this->bearerToken)
            ->getJson('/api/v1/merchant/transactions')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');

        $this->withToken($this->bearerToken)
            ->patchJson("/api/v1/merchant/products/{$otherProduct->uuid}", ['stock' => 999])
            ->assertStatus(404);

        $this->withToken($this->bearerToken)
            ->postJson("/api/v1/merchant/receipts/{$otherReceipt->id}/submit")
            ->assertStatus(404);
    }
}
