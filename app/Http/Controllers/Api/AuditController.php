<?php

namespace App\Http\Controllers\Api;

use App\Contracts\BlockchainGateway;
use App\Enums\TransactionStatus;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Transaction;
use App\Services\AuditLogService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuditController extends Controller
{
    public function __construct(
        private readonly AuditLogService $auditService,
        private readonly BlockchainGateway $blockchainGateway,
    ) {}

    /**
     * GET /api/v1/audit/verify
     * Verify off-chain hash chain integrity across all audit logs (M2M X-Api-Key).
     */
    public function verify(): JsonResponse
    {
        $isValid = $this->auditService->verifyChain();
        $totalLogs = AuditLog::count();

        return response()->json([
            'valid' => $isValid,
            'total_logs' => $totalLogs,
            'checked_at' => now()->toIso8601String(),
        ]);
    }

    /**
     * GET /api/v1/audit/transactions/{uuid}
     * Verify a specific transaction's audit logs and on-chain receipt (M2M X-Api-Key).
     */
    public function transaction(string $uuid): JsonResponse
    {
        $transaction = Transaction::where('uuid', $uuid)
            ->with(['order.orderItems', 'paymentToken', 'auditLogs' => fn ($q) => $q->orderBy('id'), 'blockchainReceipt'])
            ->firstOrFail();

        $audit = $this->auditService->verifyTransactionAudit($transaction, $this->blockchainGateway);

        return response()->json([
            'transaction_uuid' => $transaction->uuid,
            'reference' => $transaction->reference,
            'order_number' => $transaction->order->order_number,
            'status' => $transaction->status->value,
            'verdict' => $audit['verdict'],
            'audit_chain_valid' => $audit['checks']['audit_chain_valid'] && $audit['overall_valid'],
            'checks' => $audit['checks'],
            'tamper_reasons' => $audit['tamper_reasons'],
            'audit_logs' => $transaction->auditLogs->map(fn (AuditLog $log) => [
                'event_type' => $log->event_type,
                'payload' => $log->payload,
                'prev_hash' => $log->prev_hash,
                'record_hash' => $log->record_hash,
                'payload_hash' => $log->payload_hash,
                'created_at' => $log->created_at->toIso8601String(),
            ]),
            'blockchain' => $transaction->blockchainReceipt ? [
                'contract_order_id' => $transaction->blockchainReceipt->contract_order_id,
                'receipt_hash' => $transaction->blockchainReceipt->receipt_hash,
                'status' => $transaction->blockchainReceipt->status->value,
                'tx_hash' => $transaction->blockchainReceipt->tx_hash,
                'block_number' => $transaction->blockchainReceipt->block_number,
                'gas_used' => $transaction->blockchainReceipt->gas_used,
                'gas_fee' => $transaction->blockchainReceipt->gas_fee,
                'network' => $transaction->blockchainReceipt->network,
                'on_chain_verified' => $audit['checks']['on_chain_verified'],
                'etherscan_url' => $transaction->blockchainReceipt->tx_hash
                    ? "https://sepolia.etherscan.io/tx/{$transaction->blockchainReceipt->tx_hash}"
                    : null,
            ] : null,
        ]);
    }

    /**
     * GET /api/v1/verify and GET /api/v1/verify/{query}
     * Public audit portal endpoint (Page 5 & Page 5B) verifying by Transaction Reference (TRX-...) or Order Number (ORD-...).
     */
    public function publicVerify(Request $request, ?string $query = null): JsonResponse
    {
        $lookup = trim((string) ($query ?? $request->query('ref') ?? $request->query('query') ?? ''));

        if ($lookup === '') {
            return response()->json([
                'message' => 'Masukkan Nomor Transaksi (TRX-...) atau Order ID (ORD-...) untuk verifikasi.',
            ], 422);
        }

        $resolved = $this->resolveTransactionByLookup($lookup);

        if (! $resolved) {
            return response()->json([
                'found' => false,
                'query' => $lookup,
                'message' => "Transaksi atau Order '{$lookup}' tidak ditemukan.",
            ], 404);
        }

        /** @var Transaction $transaction */
        $transaction = $resolved['transaction'];
        $matchedBy = $resolved['matched_by'];

        $audit = $this->auditService->verifyTransactionAudit($transaction, $this->blockchainGateway);
        $receipt = $transaction->blockchainReceipt;
        $order = $transaction->order;

        $lastBlock = $audit['audit_blocks'] !== []
            ? $audit['audit_blocks'][count($audit['audit_blocks']) - 1]
            : null;

        $methodLabel = match ($transaction->payment_method) {
            'qris' => 'QRIS Instan',
            'va' => 'Virtual Account '.($transaction->payment_channel ?? 'BCA'),
            'ewallet' => 'E-Wallet '.($transaction->payment_channel ?? 'GoPay'),
            default => $transaction->payment_method ? 'Kartu Kredit/Debit' : 'Sandbox Payment',
        };

        $bannerMessage = match ($audit['verdict']) {
            'VALID' => 'Integritas Audit Trail: 100% Valid & Anti-Manipulasi',
            'TAMPERED' => 'Peringatan: Terdeteksi Ketidaksesuaian Data / Manipulasi Audit!',
            'PENDING_ANCHOR' => 'Transaksi Settled Off-Chain, Menunggu Pencatatan On-Chain Sepolia',
            'EXPIRED' => 'Transaksi Kedaluwarsa (Expired) — Rantai Audit Utuh Tanpa Settlement',
            default => 'Transaksi Masih Menunggu Pembayaran (Pending)',
        };

        return response()->json([
            'found' => true,
            'query' => $lookup,
            'matched_by' => $matchedBy,
            'verdict' => $audit['verdict'],
            'overall_valid' => $audit['overall_valid'],
            'banner_title' => $bannerMessage,
            'connected_blocks' => $audit['connected_blocks'],
            'valid_blocks_count' => $audit['valid_blocks_count'],
            'total_blocks_count' => $audit['total_blocks_count'],
            'checks' => $audit['checks'],
            'tamper_reasons' => $audit['tamper_reasons'],
            'summary' => [
                'transaction_reference' => $transaction->reference,
                'transaction_uuid' => $transaction->uuid,
                'order_number' => $order->order_number,
                'order_uuid' => $order->uuid,
                'merchant_name' => $order->merchant?->name,
                'merchant_code' => $order->merchant?->merchant_code,
                'amount' => (string) $transaction->amount,
                'amount_idr' => (int) round((float) $transaction->amount),
                'currency' => $transaction->currency,
                'status' => $transaction->status->value,
                'status_label' => strtoupper($transaction->status->value),
                'payment_method_label' => $methodLabel,
                'payment_token' => $transaction->paymentToken?->token,
                'privacy_standard' => 'UU_PDP_27_2022_ANONYMIZED',
                'paid_at' => $transaction->paid_at?->toIso8601String(),
                'created_at' => $transaction->created_at?->toIso8601String(),
            ],
            // Strictly non-PII product/order items for audit consistency check
            'order_items' => $order->orderItems->map(fn (OrderItem $item) => [
                'product_name' => $item->product_name,
                'unit_price' => (string) $item->unit_price,
                'quantity' => $item->quantity,
                'subtotal' => (string) $item->subtotal,
            ]),
            'audit_blocks' => $audit['audit_blocks'],
            'blockchain' => $receipt ? [
                'status' => $receipt->status->value,
                'contract_address' => $receipt->contract_address ?? config('payment.receipt.contract_address'),
                'contract_order_id' => $receipt->contract_order_id,
                'receipt_hash' => $receipt->receipt_hash,
                'live_recomputed_hash' => $audit['live_receipt_hash'],
                'tx_hash' => $receipt->tx_hash,
                'block_number' => $receipt->block_number,
                'gas_used' => $receipt->gas_used,
                'gas_fee' => $receipt->gas_fee,
                'network' => $receipt->network === 'sepolia' ? 'Ethereum Sepolia Testnet' : $receipt->network,
                'anchored_at' => $receipt->confirmed_at?->toIso8601String(),
                'on_chain_verified' => $audit['checks']['on_chain_verified'],
                'etherscan_url' => $receipt->tx_hash
                    ? "https://sepolia.etherscan.io/tx/{$receipt->tx_hash}"
                    : null,
            ] : null,
            // Exact Page 5B cryptographic payload viewer schema
            'detail_payload' => [
                'transaction_id' => $transaction->reference,
                'order_number' => $order->order_number,
                'event' => $lastBlock['event_type'] ?? 'transaction.created',
                'amount_idr' => (int) round((float) $transaction->amount),
                'payment_token' => $transaction->paymentToken?->token,
                'privacy_standard' => 'UU_PDP_27_2022_ANONYMIZED',
                'sha256_prev_hash' => $lastBlock['prev_hash'] ?? str_repeat('0', 64),
                'sha256_curr_hash' => $lastBlock['current_hash'] ?? null,
                'keccak256_receipt' => $audit['live_receipt_hash'] ?? $receipt?->receipt_hash,
                'sepolia_block' => $receipt?->block_number,
                'anchored_at' => $receipt?->confirmed_at?->toIso8601String(),
            ],
            'compliance' => [
                'uu_pdp' => 'Data pribadi pembeli seperti nama, email, dan nomor kartu tidak pernah dipublikasikan ke blockchain. Hanya sidik jari hash kriptografi ter-anonymize yang dicatat.',
                'uu_p2sk' => 'Menjamin pencatatan jejak audit transaksi Payment Facilitator yang transparan, dapat ditelusuri, dan tahan terhadap manipulasi laporan keuangan.',
            ],
        ]);
    }

    /**
     * @return array{matched_by: string, transaction: Transaction}|null
     */
    private function resolveTransactionByLookup(string $lookup): ?array
    {
        $transaction = Transaction::query()
            ->where(fn ($q) => $q->where('reference', $lookup)->orWhere('uuid', $lookup))
            ->with([
                'order.orderItems',
                'order.merchant',
                'paymentToken',
                'auditLogs' => fn ($q) => $q->orderBy('id'),
                'blockchainReceipt',
            ])
            ->first();

        if ($transaction) {
            return ['matched_by' => 'transaction', 'transaction' => $transaction];
        }

        $order = Order::query()
            ->where(fn ($q) => $q->where('order_number', $lookup)->orWhere('uuid', $lookup))
            ->with([
                'transactions' => fn ($q) => $q->orderByDesc('id')->with([
                    'order.orderItems',
                    'order.merchant',
                    'paymentToken',
                    'auditLogs' => fn ($auditQuery) => $auditQuery->orderBy('id'),
                    'blockchainReceipt',
                ]),
            ])
            ->first();

        if (! $order || $order->transactions->isEmpty()) {
            return null;
        }

        // Prioritize the settled transaction on this order per user specification (Q4.2)
        $selectedTransaction = $order->transactions->firstWhere('status', TransactionStatus::Settled)
            ?? $order->transactions->first();

        return $selectedTransaction
            ? ['matched_by' => 'order', 'transaction' => $selectedTransaction]
            : null;
    }
}
