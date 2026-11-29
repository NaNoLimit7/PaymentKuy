<?php

namespace App\Services;

use App\Contracts\BlockchainGateway;
use App\Enums\ReceiptStatus;
use App\Enums\TransactionStatus;
use App\Models\AuditLog;
use App\Models\BlockchainReceipt;
use App\Models\Merchant;
use App\Models\Settlement;
use App\Models\Transaction;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class AuditLogService
{
    /**
     * Record an immutable, SHA-256 hash-chained audit entry scoped per transaction or settlement.
     *
     * @param  array<string, mixed>  $payload
     */
    public function record(
        string $event,
        ?Transaction $transaction,
        array $payload,
        ?Merchant $merchant = null,
        ?Settlement $settlement = null,
    ): AuditLog {
        return DB::transaction(function () use ($event, $transaction, $payload, $merchant, $settlement): AuditLog {
            $query = AuditLog::query()->orderByDesc('id')->lockForUpdate();

            if ($transaction !== null) {
                $query->where('transaction_id', $transaction->getKey());
            } elseif ($settlement !== null) {
                $query->where('settlement_id', $settlement->getKey());
            } else {
                $query->whereNull('transaction_id')->whereNull('settlement_id');
            }

            $last = $query->first();

            $prevHash = $last?->record_hash ?? str_repeat('0', 64);
            $createdAt = now();
            $payloadHash = hash('sha256', $this->canonicalJson($payload));
            $recordHash = hash(
                'sha256',
                $prevHash.$event.$payloadHash.$this->timestamp($createdAt)
            );

            return AuditLog::create([
                'transaction_id' => $transaction?->getKey(),
                'merchant_id' => $merchant?->getKey() ?? $transaction?->merchant_id ?? $settlement?->merchant_id,
                'settlement_id' => $settlement?->getKey(),
                'event_type' => $event,
                'payload' => $payload,
                'payload_hash' => $payloadHash,
                'prev_hash' => $prevHash,
                'record_hash' => $recordHash,
                'created_at' => $createdAt,
            ]);
        });
    }

    /**
     * Verify SHA-256 hash chain integrity across all per-transaction, per-settlement, and system logs.
     */
    public function verifyChain(): bool
    {
        $previousByScope = [];

        foreach (AuditLog::query()->orderBy('id')->cursor() as $log) {
            $scopeKey = $this->scopeKey($log);
            $expectedPrevHash = $previousByScope[$scopeKey] ?? str_repeat('0', 64);

            $payloadHash = hash('sha256', $this->canonicalJson($log->payload));

            if (! hash_equals($log->payload_hash, $payloadHash)) {
                return false;
            }

            if (! hash_equals($log->prev_hash, $expectedPrevHash)) {
                return false;
            }

            $expectedHash = hash(
                'sha256',
                $log->prev_hash.$log->event_type.$log->payload_hash.$this->timestamp($log->created_at)
            );

            if (! hash_equals($log->record_hash, $expectedHash)) {
                return false;
            }

            $previousByScope[$scopeKey] = $log->record_hash;
        }

        return true;
    }

    /**
     * Perform multi-layer anti-tampering verification across order items, order, transaction,
     * per-transaction SHA-256 audit chain, local receipt hash, and Sepolia on-chain state.
     *
     * @return array<string, mixed>
     */
    public function verifyTransactionAudit(Transaction $transaction, ?BlockchainGateway $gateway = null): array
    {
        $transaction->loadMissing([
            'order.orderItems',
            'order.merchant',
            'paymentToken',
            'auditLogs' => fn ($query) => $query->orderBy('id'),
            'blockchainReceipt',
        ]);

        $order = $transaction->order;
        $receipt = $transaction->blockchainReceipt;
        $tamperReasons = [];

        // 1. Order items sum vs Order amount
        $orderItemsValid = true;
        if ($order && $order->orderItems->isNotEmpty()) {
            $computedTotal = '0.00';

            foreach ($order->orderItems as $item) {
                $expectedLineSubtotal = bcmul((string) $item->unit_price, (string) $item->quantity, 2);

                if (bccomp($expectedLineSubtotal, (string) $item->subtotal, 2) !== 0) {
                    $orderItemsValid = false;
                    $tamperReasons[] = "Subtotal item '{$item->product_name}' tidak cocok dengan harga satuan x jumlah.";
                }

                $computedTotal = bcadd($computedTotal, (string) $item->subtotal, 2);
            }

            if (bccomp($computedTotal, (string) $order->amount, 2) !== 0) {
                $orderItemsValid = false;
                $tamperReasons[] = 'Total penjumlahan item pesanan tidak cocok dengan nominal Order.';
            }
        }

        // 2. Order amount/currency/merchant vs Transaction
        $orderTransactionMatch = true;
        if (! $order) {
            $orderTransactionMatch = false;
            $tamperReasons[] = 'Data Order induk tidak ditemukan.';
        } else {
            if (bccomp((string) $order->amount, (string) $transaction->amount, 2) !== 0) {
                $orderTransactionMatch = false;
                $tamperReasons[] = 'Nominal Order tidak cocok dengan nominal Transaksi.';
            }

            if ($order->currency !== $transaction->currency || (int) $order->merchant_id !== (int) $transaction->merchant_id) {
                $orderTransactionMatch = false;
                $tamperReasons[] = 'Mata uang atau merchant Order tidak cocok dengan Transaksi.';
            }
        }

        // 3. Per-transaction SHA-256 hash chain + payload consistency with live Transaction
        $logs = $transaction->auditLogs->sortBy('id')->values();
        $auditChainValid = $logs->isNotEmpty();
        $expectedPrevHash = str_repeat('0', 64);
        $auditBlocks = [];
        $validBlocksCount = 0;

        if ($logs->isEmpty()) {
            $tamperReasons[] = 'Audit log transaksi tidak ditemukan.';
        }

        foreach ($logs as $index => $log) {
            $blockErrors = [];
            $computedPayloadHash = hash('sha256', $this->canonicalJson($log->payload));

            if (! hash_equals($log->payload_hash, $computedPayloadHash)) {
                $blockErrors[] = 'Payload JSON telah dimodifikasi (payload_hash mismatch).';
            }

            if (! hash_equals($log->prev_hash, $expectedPrevHash)) {
                $blockErrors[] = 'Rantai prev_hash terputus dari blok sebelumnya.';
            }

            $computedRecordHash = hash(
                'sha256',
                $log->prev_hash.$log->event_type.$log->payload_hash.$this->timestamp($log->created_at)
            );

            if (! hash_equals($log->record_hash, $computedRecordHash)) {
                $blockErrors[] = 'record_hash blok tidak valid.';
            }

            if (($log->payload['reference'] ?? null) !== $transaction->reference) {
                $blockErrors[] = 'Referensi transaksi pada payload audit tidak cocok.';
            }

            if (isset($log->payload['amount']) && bccomp((string) $log->payload['amount'], (string) $transaction->amount, 2) !== 0) {
                $blockErrors[] = 'Nominal pada payload audit tidak cocok dengan nominal Transaksi aktual.';
            }

            if ($log->event_type === 'transaction.settled') {
                if (($log->payload['gateway_ref'] ?? null) !== $transaction->gateway_ref) {
                    $blockErrors[] = 'gateway_ref pada payload audit tidak cocok dengan Transaksi.';
                }
            }

            $blockValid = $blockErrors === [];
            if (! $blockValid) {
                $auditChainValid = false;
                $tamperReasons = array_merge($tamperReasons, $blockErrors);
            } else {
                $validBlocksCount++;
            }

            $auditBlocks[] = [
                'block_index' => $index + 1,
                'event_type' => $log->event_type,
                'status_badge' => match ($log->event_type) {
                    'transaction.settled' => 'SETTLED',
                    'transaction.expired' => 'EXPIRED',
                    default => 'PENDING',
                },
                'recorded_at' => $log->created_at->toIso8601String(),
                'prev_hash' => $log->prev_hash,
                'prev_hash_label' => $index === 0 ? 'Previous Hash' : "Previous Hash (Terkait Blok {$index})",
                'current_hash' => $log->record_hash,
                'payload_hash' => $log->payload_hash,
                'is_valid' => $blockValid,
                'errors' => $blockErrors,
                'payload' => $log->payload,
            ];

            $expectedPrevHash = $log->record_hash;
        }

        // 4. Local BlockchainReceipt consistency & live Keccak-256 recomputation
        $isSettled = $transaction->status === TransactionStatus::Settled;
        $receiptHashMatch = true;
        $onChainVerified = false;
        $liveReceiptHash = null;

        if ($isSettled) {
            if (! $logs->contains(fn (AuditLog $log) => $log->event_type === 'transaction.settled')) {
                $auditChainValid = false;
                $tamperReasons[] = 'Log event transaction.settled tidak ditemukan.';
            }

            if ($transaction->paid_at === null || $transaction->gateway_ref === null || $transaction->amount_minor === null || ! $receipt) {
                $receiptHashMatch = false;
                $tamperReasons[] = 'Data settlement atau catatan BlockchainReceipt tidak lengkap.';
            } else {
                $liveReceiptHash = app(ReceiptHasher::class)->compute(
                    $transaction->reference,
                    (string) $transaction->amount_minor,
                    $transaction->paid_at->timestamp,
                    $transaction->gateway_ref,
                );

                if (
                    ! hash_equals($receipt->receipt_hash, $liveReceiptHash) ||
                    (int) $receipt->amount_minor !== (int) $transaction->amount_minor ||
                    $receipt->contract_order_id !== $transaction->reference ||
                    $receipt->gateway_ref !== $transaction->gateway_ref ||
                    (int) $receipt->settlement_time !== (int) $transaction->paid_at->timestamp
                ) {
                    $receiptHashMatch = false;
                    $tamperReasons[] = 'Hash atau parameter BlockchainReceipt lokal tidak cocok dengan data Transaksi aktual.';
                }

                $settledLog = $logs->firstWhere('event_type', 'transaction.settled');
                if ($settledLog && (! isset($settledLog->payload['receipt_hash']) || ! hash_equals((string) $settledLog->payload['receipt_hash'], $liveReceiptHash))) {
                    $receiptHashMatch = false;
                    $tamperReasons[] = 'receipt_hash pada audit log tidak cocok dengan hash Keccak-256 aktual.';
                }

                // 5. On-chain Smart Contract check using LIVE transaction probe values
                if ($gateway !== null && $receipt->status === ReceiptStatus::Confirmed) {
                    $liveProbe = new BlockchainReceipt([
                        'contract_order_id' => $transaction->reference,
                        'amount_minor' => $transaction->amount_minor,
                        'settlement_time' => $transaction->paid_at->timestamp,
                        'gateway_ref' => $transaction->gateway_ref,
                        'receipt_hash' => $liveReceiptHash,
                    ]);

                    try {
                        $onChainVerified = $gateway->verifyReceipt($liveProbe);
                    } catch (\Throwable) {
                        $onChainVerified = false;
                    }

                    if (! $onChainVerified) {
                        $tamperReasons[] = 'Verifikasi hash Keccak-256 pada Smart Contract Ethereum Sepolia tidak cocok atau belum tercatat.';
                    }
                }
            }
        }

        $tamperReasons = array_values(array_unique($tamperReasons));

        $hasLocalTamper = ! $orderItemsValid || ! $orderTransactionMatch || ! $auditChainValid || ($isSettled && ! $receiptHashMatch);
        $hasOnChainTamper = $isSettled && $receipt?->status === ReceiptStatus::Confirmed && $gateway !== null && ! $onChainVerified;

        if ($hasLocalTamper || $hasOnChainTamper) {
            $verdict = 'TAMPERED';
            $overallValid = false;
        } elseif ($transaction->status === TransactionStatus::Pending) {
            $verdict = 'PENDING';
            $overallValid = false;
        } elseif ($transaction->status === TransactionStatus::Expired) {
            $verdict = 'EXPIRED';
            $overallValid = false;
        } elseif ($receipt?->status !== ReceiptStatus::Confirmed) {
            $verdict = 'PENDING_ANCHOR';
            $overallValid = false;
        } else {
            $verdict = 'VALID';
            $overallValid = true;
        }

        return [
            'overall_valid' => $overallValid,
            'verdict' => $verdict,
            'checks' => [
                'order_items_valid' => $orderItemsValid,
                'order_transaction_match' => $orderTransactionMatch,
                'audit_chain_valid' => $auditChainValid,
                'receipt_hash_match' => $receiptHashMatch,
                'on_chain_verified' => $onChainVerified,
            ],
            'tamper_reasons' => $tamperReasons,
            'connected_blocks' => sprintf('%d/%d', $validBlocksCount, $logs->count()),
            'valid_blocks_count' => $validBlocksCount,
            'total_blocks_count' => $logs->count(),
            'live_receipt_hash' => $liveReceiptHash,
            'audit_blocks' => $auditBlocks,
        ];
    }

    private function scopeKey(AuditLog $log): string
    {
        if ($log->transaction_id !== null) {
            return 'trx:'.$log->transaction_id;
        }

        if ($log->settlement_id !== null) {
            return 'stl:'.$log->settlement_id;
        }

        return 'system';
    }

    private function canonicalJson(array $payload): string
    {
        return json_encode(
            $this->sortKeys($payload),
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
        );
    }

    private function sortKeys(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        if (array_is_list($value)) {
            return array_map(fn (mixed $item) => $this->sortKeys($item), $value);
        }

        ksort($value);

        return array_map(fn (mixed $item) => $this->sortKeys($item), $value);
    }

    private function timestamp(Carbon $createdAt): string
    {
        return $createdAt->format('Y-m-d H:i:s.u');
    }
}
