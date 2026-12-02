<?php

namespace App\Http\Controllers\Api\Merchant;

use App\Contracts\BlockchainGateway;
use App\Enums\ReceiptStatus;
use App\Enums\TransactionStatus;
use App\Http\Controllers\Controller;
use App\Models\BlockchainReceipt;
use App\Models\Merchant;
use App\Models\Settlement;
use App\Models\Transaction;
use App\Services\AuditLogService;
use App\Services\AuthService;
use App\Services\BlockchainReceiptService;
use App\Services\FeeCalculatorService;
use App\Services\WebhookSimulationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DashboardController extends Controller
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly BlockchainReceiptService $receiptService,
        private readonly BlockchainGateway $blockchainGateway,
        private readonly AuditLogService $auditService,
        private readonly WebhookSimulationService $webhookService,
        private readonly FeeCalculatorService $feeCalculator,
    ) {}

    /**
     * GET /api/v1/merchant/profile and GET /api/v1/merchant/dashboard
     * Show merchant portal summary, sandbox API credentials, and recent transactions for Page 6.
     */
    public function profile(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $receiptBase = BlockchainReceipt::whereHas(
            'transaction',
            fn ($query) => $query->where('merchant_id', $merchant->id)
        );

        $ordersCount = $merchant->orders()->count();
        $totalTransactionsCount = $merchant->transactions()->count();
        $settledCount = $merchant->transactions()->where('status', TransactionStatus::Settled)->count();
        $ledger = $this->feeCalculator->summarizeMerchantLedger($merchant);

        $confirmedReceipts = (clone $receiptBase)->where('status', ReceiptStatus::Confirmed)->count();
        $pendingReceipts = (clone $receiptBase)
            ->whereIn('status', [ReceiptStatus::Pending, ReceiptStatus::Submitted])
            ->count();

        $settlementRate = $totalTransactionsCount > 0
            ? round(($settledCount / $totalTransactionsCount) * 100, 1)
            : 0.0;
        $onChainCoverage = $settledCount > 0
            ? round(($confirmedReceipts / $settledCount) * 100, 1)
            : 0.0;

        $recentTransactions = $merchant->transactions()
            ->with([
                'order.customer:id,name',
                'order.orderItems',
                'paymentToken:id,token,token_type,brand,last4',
                'blockchainReceipt',
                'feeBreakdown',
            ])
            ->latest('id')
            ->limit((int) $request->query('limit', 10))
            ->get()
            ->map(fn (Transaction $trx) => $this->formatMerchantTransaction($trx));

        return response()->json([
            'merchant' => [
                'uuid' => $merchant->uuid,
                'merchant_code' => $merchant->merchant_code ?? AuthService::SANDBOX_MERCHANT_CODE,
                'name' => $merchant->name,
                'business_category' => $merchant->business_category ?? 'Kopi & Kuliner',
                'email' => $merchant->email ?? 'pemilik@kopikriya.id',
                'status' => $merchant->status,
                'mode' => 'sandbox',
                'api_key_hint' => $merchant->api_key_hint,
            ],
            'credentials' => [
                'merchant_id' => $merchant->merchant_code ?? AuthService::SANDBOX_MERCHANT_CODE,
                'server_key' => $merchant->sandbox_server_key ?? AuthService::DEFAULT_SANDBOX_SERVER_KEY,
                'snap_client_key' => $merchant->snap_client_key ?? AuthService::DEFAULT_SANDBOX_CLIENT_KEY,
                'webhook_url' => $merchant->webhook_url ?? 'https://api.kopikriya.id/webhooks/paymentkuy',
            ],
            'stats' => [
                'orders_count' => $ordersCount,
                'transactions_count' => $totalTransactionsCount,
                'settled_count' => $settledCount,
                'gross_volume' => $ledger['gross_volume'],
                'gross_volume_idr' => (int) round((float) $ledger['gross_volume']),
                'total_fees' => $ledger['total_fees'],
                'total_fees_idr' => (int) round((float) $ledger['total_fees']),
                'mdr_and_ppn_idr' => (int) round((float) $ledger['mdr_and_ppn_total']),
                'platform_fee_and_ppn_idr' => (int) round((float) $ledger['platform_fee_and_ppn_total']),
                'net_volume' => $ledger['net_volume'],
                'net_volume_idr' => (int) round((float) $ledger['net_volume']),
                'disbursed_volume' => $ledger['disbursed_volume'],
                'available_balance' => $ledger['available_balance'],
                'available_balance_idr' => (int) round((float) $ledger['available_balance']),
                'settlement_success_rate' => $settlementRate,
                'receipts_pending' => $pendingReceipts,
                'receipts_confirmed' => $confirmedReceipts,
                'on_chain_coverage_percent' => $onChainCoverage,
            ],
            'recent_transactions' => $recentTransactions,
        ]);
    }

    /**
     * POST /api/v1/merchant/api-key/rotate
     * Rotate the merchant's X-Api-Key / Sandbox Server Key.
     */
    public function rotateApiKey(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $plainKey = $this->authService->rotateMerchantApiKey($merchant);
        $merchant->refresh();

        return response()->json([
            'merchant_api_key' => $plainKey,
            'server_key' => $plainKey,
            'api_key_hint' => $merchant->api_key_hint,
            'notice' => 'Previous Server Key has been revoked.',
        ]);
    }

    /**
     * GET /api/v1/merchant/orders
     */
    public function orders(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $orders = $merchant->orders()
            ->with([
                'customer:id,uuid,name,email',
                'orderItems',
                'transactions:id,order_id,uuid,reference,status,payment_method,payment_channel,amount,currency,paid_at,expires_at',
            ])
            ->latest('id')
            ->paginate(15);

        return response()->json($orders);
    }

    /**
     * GET /api/v1/merchant/transactions
     */
    public function transactions(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');
        $status = $request->query('status');

        $paginator = $merchant->transactions()
            ->when(
                $status && TransactionStatus::tryFrom($status),
                fn ($query) => $query->where('status', TransactionStatus::from($status))
            )
            ->with([
                'order.customer:id,name',
                'order.orderItems',
                'paymentToken:id,token,token_type,brand,last4',
                'blockchainReceipt',
                'feeBreakdown',
            ])
            ->latest('id')
            ->paginate(15);

        $paginator->through(fn (Transaction $trx) => $this->formatMerchantTransaction($trx));

        return response()->json($paginator);
    }

    /**
     * GET /api/v1/merchant/receipts
     */
    public function receipts(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');
        $status = $request->query('status');

        $receipts = BlockchainReceipt::query()
            ->whereHas('transaction', fn ($query) => $query->where('merchant_id', $merchant->id))
            ->when(
                $status && ReceiptStatus::tryFrom($status),
                fn ($query) => $query->where('status', ReceiptStatus::from($status))
            )
            ->with('transaction:id,uuid,reference,amount,currency,status,paid_at')
            ->latest('id')
            ->paginate(15);

        return response()->json($receipts);
    }

    /**
     * POST /api/v1/merchant/receipts/{receipt}/submit
     */
    public function submitReceipt(Request $request, BlockchainReceipt $receipt): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $receipt->loadMissing('transaction');

        if ($receipt->transaction?->merchant_id !== $merchant->id) {
            return response()->json(['message' => 'Receipt not found.'], 404);
        }

        if ($receipt->status === ReceiptStatus::Confirmed) {
            return response()->json([
                'submitted' => true,
                'message' => 'Receipt is already confirmed on-chain.',
                'receipt' => $receipt,
            ]);
        }

        $submitted = $this->receiptService->processReceipt($receipt, $this->blockchainGateway);
        $receipt->refresh();

        return response()->json([
            'submitted' => $submitted,
            'receipt' => $receipt,
        ]);
    }

    /**
     * GET /api/v1/merchant/settlement
     * Page 6B (/merchant-portal/settlement): balance, bank account, disbursement history, and webhook settings.
     */
    public function settlementOverview(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $ledger = $this->feeCalculator->summarizeMerchantLedger($merchant);

        $settlements = $merchant->settlements()
            ->latest('id')
            ->limit(10)
            ->get()
            ->map(fn (Settlement $settlement) => [
                'uuid' => $settlement->uuid,
                'reference' => $settlement->reference,
                'amount' => (string) $settlement->amount,
                'amount_idr' => (int) round((float) $settlement->amount),
                'bank_name' => $settlement->bank_name,
                'bank_account_number' => $settlement->bank_account_number,
                'bank_account_holder' => $settlement->bank_account_holder,
                'status' => $settlement->status,
                'disbursed_at' => $settlement->disbursed_at->toIso8601String(),
            ]);

        $webhookLogs = $merchant->webhookLogs()
            ->latest('id')
            ->limit(10)
            ->get()
            ->map(fn ($log) => [
                'id' => $log->id,
                'event_type' => $log->event_type,
                'endpoint_url' => $log->endpoint_url,
                'status' => $log->status,
                'response_code' => $log->response_code,
                'delivered_at' => $log->delivered_at->toIso8601String(),
                'payload' => $log->payload,
            ]);

        return response()->json([
            'merchant' => [
                'uuid' => $merchant->uuid,
                'merchant_code' => $merchant->merchant_code ?? AuthService::SANDBOX_MERCHANT_CODE,
                'name' => $merchant->name,
                'mode' => 'sandbox',
            ],
            'balance' => [
                'verified' => true,
                'gross_volume' => $ledger['gross_volume'],
                'gross_volume_idr' => (int) round((float) $ledger['gross_volume']),
                'total_fees' => $ledger['total_fees'],
                'total_fees_idr' => (int) round((float) $ledger['total_fees']),
                'mdr_and_ppn_idr' => (int) round((float) $ledger['mdr_and_ppn_total']),
                'platform_fee_and_ppn_idr' => (int) round((float) $ledger['platform_fee_and_ppn_total']),
                'net_volume' => $ledger['net_volume'],
                'net_volume_idr' => (int) round((float) $ledger['net_volume']),
                'disbursed_volume' => $ledger['disbursed_volume'],
                'available_balance' => $ledger['available_balance'],
                'available_balance_idr' => (int) round((float) $ledger['available_balance']),
            ],
            'bank' => [
                'bank_name' => $merchant->bank_name,
                'bank_account_number' => $merchant->bank_account_number,
                'bank_account_holder' => $merchant->bank_account_holder ?: $merchant->name,
                'settlement_schedule' => $merchant->settlement_schedule ?? 'Otomatis Harian • 17:00 WIB',
            ],
            'webhook' => [
                'webhook_url' => $merchant->webhook_url ?? 'https://api.kopikriya.id/webhooks/paymentkuy',
                'events' => $merchant->webhook_events ?? ['transaction.settled', 'settlement.disbursed'],
                'supported_events' => [
                    [
                        'key' => 'transaction.settled',
                        'description' => 'Kirim notifikasi saat pembayaran selesai & tercatat on-chain',
                    ],
                    [
                        'key' => 'settlement.disbursed',
                        'description' => 'Kirim notifikasi saat dana cair ke rekening bank UMKM',
                    ],
                ],
            ],
            'settlements' => $settlements,
            'webhook_logs' => $webhookLogs,
        ]);
    }

    /**
     * POST /api/v1/merchant/settlement/disburse
     * Page 6B "Cairkan Dana Sekarang" — record off-chain settlement payout + audit log + simulated webhook.
     */
    public function disburse(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:1000'],
        ]);

        $outcome = DB::transaction(function () use ($merchant, $validated): array {
            $lockedMerchant = Merchant::whereKey($merchant->id)->lockForUpdate()->firstOrFail();

            $ledger = $this->feeCalculator->summarizeMerchantLedger($lockedMerchant);
            $availableBalance = $ledger['available_balance'];

            if (bccomp($availableBalance, '0.00', 2) <= 0) {
                return [
                    'error' => response()->json([
                        'message' => 'Saldo siap cair kosong (Rp 0).',
                    ], 422),
                ];
            }

            $payoutAmount = isset($validated['amount'])
                ? number_format((float) $validated['amount'], 2, '.', '')
                : $availableBalance;

            if (bccomp($payoutAmount, $availableBalance, 2) > 0) {
                return [
                    'error' => response()->json([
                        'message' => 'Nominal pencairan melebihi saldo siap cair.',
                    ], 422),
                ];
            }

            $disbursedAt = now();
            $settlement = Settlement::create([
                'uuid' => (string) Str::uuid(),
                'merchant_id' => $lockedMerchant->id,
                'reference' => 'STL-'.Str::ulid(),
                'amount' => $payoutAmount,
                'bank_name' => $lockedMerchant->bank_name,
                'bank_account_number' => $lockedMerchant->bank_account_number,
                'bank_account_holder' => $lockedMerchant->bank_account_holder ?: $lockedMerchant->name,
                'status' => 'disbursed',
                'disbursed_at' => $disbursedAt,
            ]);

            $this->auditService->record('settlement.disbursed', null, [
                'settlement_uuid' => $settlement->uuid,
                'reference' => $settlement->reference,
                'merchant_code' => $lockedMerchant->merchant_code ?? AuthService::SANDBOX_MERCHANT_CODE,
                'amount' => (string) $settlement->amount,
                'bank_name' => $settlement->bank_name,
                'bank_account_last4' => substr($settlement->bank_account_number, -4),
                'status' => 'disbursed',
                'disbursed_at' => $disbursedAt->toIso8601String(),
            ], $lockedMerchant, $settlement);

            $webhookLog = $this->webhookService->dispatchSimulated($lockedMerchant, 'settlement.disbursed', [
                'settlement_reference' => $settlement->reference,
                'amount' => (string) $settlement->amount,
                'bank_name' => $settlement->bank_name,
                'bank_account_number' => $settlement->bank_account_number,
                'status' => 'disbursed',
                'disbursed_at' => $disbursedAt->toIso8601String(),
            ]);

            $remainingBalance = bcsub($availableBalance, $payoutAmount, 2);

            return [
                'settlement' => $settlement,
                'remaining_balance' => $remainingBalance,
                'webhook_log' => $webhookLog,
            ];
        });

        if (isset($outcome['error'])) {
            return $outcome['error'];
        }

        /** @var Settlement $settlement */
        $settlement = $outcome['settlement'];

        return response()->json([
            'message' => 'Dana settlement berhasil dicairkan ke rekening UMKM.',
            'settlement' => [
                'uuid' => $settlement->uuid,
                'reference' => $settlement->reference,
                'amount' => (string) $settlement->amount,
                'amount_idr' => (int) round((float) $settlement->amount),
                'bank_name' => $settlement->bank_name,
                'bank_account_number' => $settlement->bank_account_number,
                'bank_account_holder' => $settlement->bank_account_holder,
                'status' => $settlement->status,
                'disbursed_at' => $settlement->disbursed_at->toIso8601String(),
            ],
            'available_balance' => $outcome['remaining_balance'],
            'available_balance_idr' => (int) round((float) $outcome['remaining_balance']),
            'webhook_dispatched' => $outcome['webhook_log'] !== null,
        ], 201);
    }

    /**
     * PUT /api/v1/merchant/webhook
     * Page 6B "Simpan Pengaturan Webhook".
     */
    public function updateWebhook(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $validated = $request->validate([
            'webhook_url' => ['required', 'url', 'max:255'],
            'events' => ['required', 'array'],
            'events.*' => ['string', 'in:transaction.settled,settlement.disbursed'],
        ]);

        $merchant->forceFill([
            'webhook_url' => $validated['webhook_url'],
            'webhook_events' => array_values(array_unique($validated['events'])),
        ])->save();

        return response()->json([
            'message' => 'Pengaturan webhook berhasil disimpan.',
            'webhook' => [
                'webhook_url' => $merchant->webhook_url,
                'events' => $merchant->webhook_events,
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function formatMerchantTransaction(Transaction $trx): array
    {
        $order = $trx->order;
        $buyerName = $order?->customer?->name ?? 'Guest Customer';
        $items = $order?->orderItems ?? collect();

        $itemSummary = 'Tagihan Kustom';
        if ($items->isNotEmpty()) {
            $first = $items->first();
            $itemSummary = $first->quantity > 1
                ? "{$first->product_name} ({$first->quantity}x)"
                : $first->product_name;

            if ($items->count() > 1) {
                $itemSummary .= ' (+'.($items->count() - 1).' lainnya)';
            }
        } elseif ($order?->notes) {
            $itemSummary = $order->notes;
        }

        $methodLabel = match ($trx->payment_method) {
            'qris' => 'QRIS Instan',
            'va' => 'Virtual Account '.($trx->payment_channel ?? 'BCA'),
            'ewallet' => 'E-Wallet '.($trx->payment_channel ?? 'GoPay'),
            default => $trx->payment_method ? 'Kartu Kredit/Debit' : 'Sandbox Method',
        };

        $fee = $trx->feeBreakdown;
        $feeAmount = $fee ? (string) $fee->total_fee_amount : '0.00';
        $netMerchantAmount = $fee ? (string) $fee->net_merchant_amount : (string) $trx->amount;

        return [
            'uuid' => $trx->uuid,
            'reference' => $trx->reference,
            'order_number' => $order?->order_number,
            'buyer_name' => $buyerName,
            'item_summary' => $itemSummary,
            'buyer_and_item' => "{$buyerName} • {$itemSummary}",
            'payment_method' => $trx->payment_method,
            'payment_channel' => $trx->payment_channel,
            'payment_method_label' => $methodLabel,
            'amount' => (string) $trx->amount,
            'amount_idr' => (int) round((float) $trx->amount),
            'fee_amount' => $feeAmount,
            'fee_amount_idr' => (int) round((float) $feeAmount),
            'net_merchant_amount' => $netMerchantAmount,
            'net_merchant_amount_idr' => (int) round((float) $netMerchantAmount),
            'fee_breakdown' => $fee ? $this->feeCalculator->formatBreakdown($fee) : null,
            'currency' => $trx->currency,
            'status' => $trx->status->value,
            'status_badge' => strtoupper($trx->status->value),
            'paid_at' => $trx->paid_at?->toIso8601String(),
            'verify_reference' => $trx->reference,
            'blockchain_receipt' => $trx->blockchainReceipt ? [
                'status' => $trx->blockchainReceipt->status->value,
                'block_number' => $trx->blockchainReceipt->block_number,
                'tx_hash' => $trx->blockchainReceipt->tx_hash,
            ] : null,
        ];
    }
}
