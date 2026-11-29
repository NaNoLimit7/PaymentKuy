<?php

namespace Tests\Feature;

use App\Contracts\BlockchainGateway;
use App\Gateways\MockBlockchainGateway;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Transaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicAuditVerifyTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        MockBlockchainGateway::reset();
        $this->app->bind(BlockchainGateway::class, MockBlockchainGateway::class);
        $this->seed();
    }

    public function test_public_verify_works_without_auth_for_both_trx_and_order_with_per_tx_genesis_chain(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();
        $tas = Product::where('sku', 'KKN-FSH-02')->firstOrFail();

        // Interleave two concurrent transactions to verify per-tx genesis chain
        $co1 = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
            'customer_name' => 'Rahasia PII Pembeli',
            'customer_email' => 'rahasia@privasi.id',
        ])->assertStatus(201);

        $co2 = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $tas->uuid, 'quantity' => 1]],
        ])->assertStatus(201);

        $trx1Ref = $co1->json('transaction.reference');
        $ord1Num = $co1->json('order.order_number');
        $trx2Ref = $co2->json('transaction.reference');

        // Settle trx2 first, then trx1
        $this->postJson("/api/v1/sandbox/transactions/{$trx2Ref}/pay", ['payment_method' => 'qris'])->assertStatus(200);
        $this->postJson("/api/v1/sandbox/transactions/{$trx1Ref}/pay", ['payment_method' => 'qris'])->assertStatus(200);

        // Public verify by TRX reference
        $verifyTrx = $this->getJson("/api/v1/verify/{$trx1Ref}");
        $verifyTrx->assertStatus(200)
            ->assertJsonPath('verdict', 'VALID')
            ->assertJsonPath('overall_valid', true)
            ->assertJsonPath('matched_by', 'transaction')
            ->assertJsonPath('connected_blocks', '2/2')
            ->assertJsonPath('audit_blocks.0.event_type', 'transaction.created')
            ->assertJsonPath('audit_blocks.0.prev_hash', str_repeat('0', 64))
            ->assertJsonPath('audit_blocks.1.event_type', 'transaction.settled')
            ->assertJsonPath('audit_blocks.1.prev_hash', $verifyTrx->json('audit_blocks.0.current_hash'))
            ->assertJsonPath('checks.order_items_valid', true)
            ->assertJsonPath('checks.order_transaction_match', true)
            ->assertJsonPath('checks.audit_chain_valid', true)
            ->assertJsonPath('checks.receipt_hash_match', true)
            ->assertJsonPath('checks.on_chain_verified', true)
            ->assertJsonPath('detail_payload.privacy_standard', 'UU_PDP_27_2022_ANONYMIZED');

        // Verify UU PDP compliance: buyer PII must NEVER leak in /verify output
        $bodyString = $verifyTrx->getContent();
        $this->assertStringNotContainsString('Rahasia PII Pembeli', $bodyString);
        $this->assertStringNotContainsString('rahasia@privasi.id', $bodyString);

        // Verify by Order Number (ORD-...) returns same settled verification + order items
        $this->getJson("/api/v1/verify?ref={$ord1Num}")
            ->assertStatus(200)
            ->assertJsonPath('verdict', 'VALID')
            ->assertJsonPath('matched_by', 'order')
            ->assertJsonPath('summary.transaction_reference', $trx1Ref)
            ->assertJsonCount(1, 'order_items');
    }

    public function test_verify_by_order_prioritizes_settled_transaction_when_order_has_retried_expired_attempts(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();

        $co = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
        ])->assertStatus(201);

        $order = Order::where('order_number', $co->json('order.order_number'))->firstOrFail();
        $firstTrx = Transaction::where('order_id', $order->id)->firstOrFail();
        $firstTrx->expire();

        $retryTrx = Transaction::pending($order);
        $this->postJson("/api/v1/sandbox/transactions/{$retryTrx->reference}/pay", [
            'payment_method' => 'qris',
        ])->assertStatus(200);

        $this->getJson("/api/v1/verify/{$order->order_number}")
            ->assertStatus(200)
            ->assertJsonPath('verdict', 'VALID')
            ->assertJsonPath('summary.transaction_reference', $retryTrx->reference);
    }

    public function test_verify_detects_tampering_in_transactions_orders_and_order_items_even_if_blockchain_receipt_untouched(): void
    {
        $kopi = Product::where('sku', 'KKN-KUL-01')->firstOrFail();

        $co1 = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
        ])->assertStatus(201);
        $co2 = $this->postJson('/api/v1/sandbox/checkout', [
            'items' => [['product_uuid' => $kopi->uuid, 'quantity' => 1]],
        ])->assertStatus(201);

        $trx1Ref = $co1->json('transaction.reference');
        $trx2Ref = $co2->json('transaction.reference');

        $this->postJson("/api/v1/sandbox/transactions/{$trx1Ref}/pay", ['payment_method' => 'qris'])->assertStatus(200);
        $this->postJson("/api/v1/sandbox/transactions/{$trx2Ref}/pay", ['payment_method' => 'qris'])->assertStatus(200);

        // Tamper Transaction 1 amount directly in DB WITHOUT touching blockchain_receipts or audit_logs
        $trx1 = Transaction::where('reference', $trx1Ref)->firstOrFail();
        Transaction::where('id', $trx1->id)->update(['amount' => 1000]);

        $tamperedRes = $this->getJson("/api/v1/verify/{$trx1Ref}");
        $tamperedRes->assertStatus(200)
            ->assertJsonPath('verdict', 'TAMPERED')
            ->assertJsonPath('overall_valid', false)
            ->assertJsonPath('checks.order_transaction_match', false)
            ->assertJsonPath('checks.receipt_hash_match', false)
            ->assertJsonPath('checks.on_chain_verified', false);

        // Per-transaction chain isolation: Transaction 2 remains 100% VALID!
        $this->getJson("/api/v1/verify/{$trx2Ref}")
            ->assertStatus(200)
            ->assertJsonPath('verdict', 'VALID')
            ->assertJsonPath('overall_valid', true);

        // Tamper OrderItem subtotal on Transaction 2
        OrderItem::where('order_id', Transaction::where('reference', $trx2Ref)->value('order_id'))
            ->update(['subtotal' => 500]);

        $this->getJson("/api/v1/verify/{$trx2Ref}")
            ->assertStatus(200)
            ->assertJsonPath('verdict', 'TAMPERED')
            ->assertJsonPath('checks.order_items_valid', false);
    }
}
