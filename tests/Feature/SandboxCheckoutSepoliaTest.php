<?php

namespace Tests\Feature;

use App\Contracts\BlockchainGateway;
use App\DTOs\ReceiptResult;
use App\Enums\ReceiptStatus;
use App\Enums\TransactionStatus;
use App\Exceptions\BlockchainGatewayException;
use App\Gateways\MockBlockchainGateway;
use App\Models\BlockchainReceipt;
use App\Models\Product;
use App\Models\Transaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use Mockery;
use Tests\TestCase;

class SandboxCheckoutSepoliaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        MockBlockchainGateway::reset();
        $this->app->bind(BlockchainGateway::class, MockBlockchainGateway::class);
        $this->seed();
    }

    public function test_page_2_catalog_multi_product_guest_checkout_and_page_3_card_payment_anchor(): void
    {
        // Catalog returns seeded 12 UMKM items across 3 categories
        $this->getJson('/api/v1/products')
            ->assertStatus(200)
            ->assertJsonCount(12, 'products');

        $this->getJson('/api/v1/products?category=fashion')
            ->assertStatus(200)
            ->assertJsonCount(4, 'products')
            ->assertJsonPath('products.0.name', 'Kemeja Tenun Etnik');

        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();     // 85.000
        $batik = Product::where('sku', 'KKN-FSH-03')->firstOrFail();    // 135.000

        // Multi-product checkout without login -> 1 Order ID, 2 order items
        $coRes = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [
                ['product_uuid' => $kopi->uuid, 'quantity' => 2],
                ['product_uuid' => $batik->uuid, 'quantity' => 1],
            ],
        ]);

        // 2*85000 + 135000 = 305000
        $coRes->assertStatus(201)
            ->assertJsonPath('order.amount', '305000.00')
            ->assertJsonCount(2, 'order.items')
            ->assertJsonPath('transaction.status', 'pending')
            ->assertJsonPath('transaction.expiry_minutes', 60);

        $trxRef = $coRes->json('transaction.reference');

        // Pay via Card with MM/YY expiry and CVV (CVV stripped, never stored, synced to blockchain)
        $payRes = $this->withHeader('Idempotency-Key', (string) Str::uuid())
            ->postJson("/api/v1/sandbox/transactions/{$trxRef}/pay", [
                'payment_method' => 'card',
                'payment_channel' => 'Visa',
                'customer_name' => 'Budi Santoso',
                'customer_email' => 'budi.santoso@email.com',
                'card_number' => '4111111111114242',
                'card_expiry' => '12/28',
                'cvv' => '123',
            ]);

        $payRes->assertStatus(200)
            ->assertJsonPath('status', 'settled')
            ->assertJsonPath('amount', '305000.00')
            ->assertJsonPath('customer_name', 'Budi Santoso')
            ->assertJsonPath('payment_token.last4', '4242')
            ->assertJsonPath('blockchain.anchored', true)
            ->assertJsonPath('blockchain.status', ReceiptStatus::Confirmed->value)
            ->assertJsonPath('blockchain.gas_used', 48210)
            ->assertJsonPath('blockchain.gas_fee', '0.00115');

        $trx = Transaction::where('reference', $trxRef)->firstOrFail();
        $encrypted = $trx->paymentToken->encrypted_payload;
        $decryptedJson = Crypt::decryptString($encrypted);
        $this->assertStringNotContainsString('123', $decryptedJson);
        $this->assertStringNotContainsString('cvv', $decryptedJson);
    }

    public function test_page_2d_custom_invoice_enforces_unique_reference_and_supports_qris_and_va_dummy(): void
    {
        // Page 2D custom invoice checkout
        $coRes = $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => [
                'amount' => 150000,
                'notes' => 'Pembayaran Pesanan Kustom — Kopi & Kriya Nusantara',
                'invoice_number' => 'INV-UMKM-20261128',
            ],
        ]);

        $coRes->assertStatus(201)
            ->assertJsonPath('order.order_number', 'INV-UMKM-20261128')
            ->assertJsonPath('order.amount', '150000.00')
            ->assertJsonPath('order.is_custom_invoice', true);

        // Duplicate invoice number rejected with 422
        $this->postJson('/api/v1/sandbox/checkout', [
            'custom_invoice' => [
                'amount' => 100000,
                'invoice_number' => 'INV-UMKM-20261128',
            ],
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['custom_invoice.invoice_number']);

        $trxRef = $coRes->json('transaction.reference');

        // Prepare QRIS & VA previews before clicking Pay
        $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/prepare", [
            'payment_method' => 'qris',
        ])->assertStatus(200)
            ->assertJsonPath('payment_method', 'qris');

        $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/prepare", [
            'payment_method' => 'va',
            'payment_channel' => 'BCA',
        ])->assertStatus(200)
            ->assertJsonPath('preview.bank', 'BCA');

        // Page 3B QRIS Pay without customer_name/email uses dummy fallback and anchors immediately
        $payRes = $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/pay", [
            'payment_method' => 'qris',
        ]);

        $payRes->assertStatus(200)
            ->assertJsonPath('status', 'settled')
            ->assertJsonPath('customer_name', 'Guest Customer')
            ->assertJsonPath('payment_token.token_type', 'qris')
            ->assertJsonPath('blockchain.anchored', true);

        $this->assertStringStartsWith('tok_qris_', $payRes->json('payment_token.token'));
    }

    public function test_page_3c_va_and_gateway_timeout_keeps_settled_off_chain_and_allows_retry_anchor(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();

        $coRes = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
        ])->assertStatus(201);

        $trxRef = $coRes->json('transaction.reference');

        $failingGateway = Mockery::mock(BlockchainGateway::class);
        $failingGateway->shouldReceive('hasReceipt')->andReturn(false);
        $failingGateway->shouldReceive('recordReceipt')->once()->andThrow(
            new BlockchainGatewayException('Sepolia RPC timeout', 'CONFIRMATION_TIMEOUT', null, 504)
        );
        $this->app->instance(BlockchainGateway::class, $failingGateway);

        $payRes = $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/pay", [
            'payment_method' => 'va',
            'payment_channel' => 'BCA',
        ]);

        // Payment still settles off-chain safely if Sepolia RPC times out
        $payRes->assertStatus(200)
            ->assertJsonPath('status', 'settled')
            ->assertJsonPath('blockchain.anchored', false)
            ->assertJsonPath('blockchain.status', ReceiptStatus::Pending->value);

        // Retry anchor succeeds
        $retryGateway = Mockery::mock(BlockchainGateway::class);
        $retryGateway->shouldReceive('hasReceipt')->andReturn(false);
        $retryGateway->shouldReceive('recordReceipt')->once()->andReturn(
            new ReceiptResult('0x1234567890abcdef', 12095555, 'confirmed', 48210, '0.00115')
        );
        $this->app->instance(BlockchainGateway::class, $retryGateway);

        $this->postJson("/api/v1/sandbox/transactions/{$trxRef}/anchor")
            ->assertStatus(200)
            ->assertJsonPath('blockchain.anchored', true)
            ->assertJsonPath('blockchain.block_number', 12095555);
    }

    public function test_expired_sandbox_transaction_cannot_be_paid(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();

        $coRes = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
        ])->assertStatus(201);

        $trx = Transaction::where('reference', $coRes->json('transaction.reference'))->firstOrFail();
        $trx->forceFill(['expires_at' => now()->subMinute()])->save();

        $this->postJson("/api/v1/sandbox/transactions/{$trx->reference}/pay", [
            'payment_method' => 'ewallet',
            'payment_channel' => 'GoPay',
            'phone_number' => '081234567890',
        ])->assertStatus(422)
            ->assertJson(['message' => 'transaction_expired']);

        $this->assertSame(TransactionStatus::Expired, $trx->fresh()->status);
        $this->assertSame(0, BlockchainReceipt::where('transaction_id', $trx->id)->count());
    }
}
