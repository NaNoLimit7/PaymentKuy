<?php

namespace App\Services;

use App\Enums\TransactionStatus;
use App\Models\Merchant;
use App\Models\Transaction;
use App\Models\TransactionFeeBreakdown;

class FeeCalculatorService
{
    /**
     * Calculate pass-through MDR, platform fee, PPN 11%, net merchant payout, and internal platform net margin.
     *
     * @return array{
     *     payment_method: string,
     *     payment_channel: ?string,
     *     gross_amount: string,
     *     mdr_amount: string,
     *     mdr_ppn_amount: string,
     *     platform_margin_amount: string,
     *     platform_admin_amount: string,
     *     platform_gross_fee: string,
     *     platform_ppn_amount: string,
     *     total_fee_amount: string,
     *     net_merchant_amount: string,
     *     estimated_gas_fee: string,
     *     platform_net_margin: string,
     * }
     */
    public function calculate(string|float|int $grossAmount, string $paymentMethod, ?string $paymentChannel = null): array
    {
        $method = $this->normalizeMethod($paymentMethod);
        $gross = $this->roundIdr((string) $grossAmount);

        $ppnRate = (string) config('payment.fees.ppn_rate', '0.11');
        $marginRate = (string) config('payment.fees.platform_margin_rate', '0.003');
        $estimatedGas = $this->roundIdr((string) config('payment.fees.estimated_gas_fee_idr', 75));

        $channelRates = config("payment.fees.channels.{$method}", config('payment.fees.channels.card', [
            'mdr_rate' => '0.029',
            'mdr_fixed' => '2000.00',
            'platform_admin' => '1000.00',
        ]));

        $mdrVariable = $this->roundIdr(bcmul($gross, (string) $channelRates['mdr_rate'], 4));
        $mdrFixed = $this->roundIdr((string) $channelRates['mdr_fixed']);
        $mdrAmount = bcadd($mdrVariable, $mdrFixed, 2);
        $mdrPpnAmount = $this->roundIdr(bcmul($mdrAmount, $ppnRate, 4));

        $platformMargin = $this->roundIdr(bcmul($gross, $marginRate, 4));
        $platformAdmin = $this->roundIdr((string) $channelRates['platform_admin']);
        $platformGrossFee = bcadd($platformMargin, $platformAdmin, 2);
        $platformPpnAmount = $this->roundIdr(bcmul($platformGrossFee, $ppnRate, 4));

        $totalFee = bcadd(
            bcadd($mdrAmount, $mdrPpnAmount, 2),
            bcadd($platformGrossFee, $platformPpnAmount, 2),
            2
        );
        $netMerchant = bcsub($gross, $totalFee, 2);

        if (bccomp($netMerchant, '0.00', 2) < 0) {
            $netMerchant = '0.00';
        }

        $platformNetMargin = bcsub($platformGrossFee, $estimatedGas, 2);

        return [
            'payment_method' => $method,
            'payment_channel' => $paymentChannel,
            'gross_amount' => $gross,
            'mdr_amount' => $mdrAmount,
            'mdr_ppn_amount' => $mdrPpnAmount,
            'platform_margin_amount' => $platformMargin,
            'platform_admin_amount' => $platformAdmin,
            'platform_gross_fee' => $platformGrossFee,
            'platform_ppn_amount' => $platformPpnAmount,
            'total_fee_amount' => $totalFee,
            'net_merchant_amount' => $netMerchant,
            'estimated_gas_fee' => $estimatedGas,
            'platform_net_margin' => $platformNetMargin,
        ];
    }

    /**
     * Persist a transaction's fee snapshot idempotently when settled.
     */
    public function recordForTransaction(Transaction $transaction): TransactionFeeBreakdown
    {
        $calculated = $this->calculate(
            $transaction->amount,
            (string) ($transaction->payment_method ?? 'card'),
            $transaction->payment_channel,
        );

        return TransactionFeeBreakdown::firstOrCreate(
            ['transaction_id' => $transaction->getKey()],
            array_merge($calculated, ['merchant_id' => $transaction->merchant_id]),
        );
    }

    /**
     * Summarize a merchant's settled gross volume, legacy-compatible fees, net payout, disbursed amount, and balance.
     *
     * @return array{
     *     gross_volume: string,
     *     total_fees: string,
     *     mdr_and_ppn_total: string,
     *     platform_fee_and_ppn_total: string,
     *     net_volume: string,
     *     disbursed_volume: string,
     *     available_balance: string,
     * }
     */
    public function summarizeMerchantLedger(Merchant $merchant): array
    {
        $grossVolume = $this->formatDecimal((float) $merchant->transactions()
            ->where('status', TransactionStatus::Settled)
            ->sum('amount'));

        $settledFeeQuery = $merchant->feeBreakdowns()
            ->whereHas('transaction', fn ($query) => $query->where('status', TransactionStatus::Settled));

        $totalFees = $this->formatDecimal((float) (clone $settledFeeQuery)->sum('total_fee_amount'));
        $mdrSum = $this->formatDecimal((float) (clone $settledFeeQuery)->sum('mdr_amount'));
        $mdrPpnSum = $this->formatDecimal((float) (clone $settledFeeQuery)->sum('mdr_ppn_amount'));
        $platformGrossSum = $this->formatDecimal((float) (clone $settledFeeQuery)->sum('platform_gross_fee'));
        $platformPpnSum = $this->formatDecimal((float) (clone $settledFeeQuery)->sum('platform_ppn_amount'));

        $netVolume = bcsub($grossVolume, $totalFees, 2);
        if (bccomp($netVolume, '0.00', 2) < 0) {
            $netVolume = '0.00';
        }

        $disbursedVolume = $this->formatDecimal((float) $merchant->settlements()->sum('amount'));
        $availableBalance = bcsub($netVolume, $disbursedVolume, 2);
        if (bccomp($availableBalance, '0.00', 2) < 0) {
            $availableBalance = '0.00';
        }

        return [
            'gross_volume' => $grossVolume,
            'total_fees' => $totalFees,
            'mdr_and_ppn_total' => bcadd($mdrSum, $mdrPpnSum, 2),
            'platform_fee_and_ppn_total' => bcadd($platformGrossSum, $platformPpnSum, 2),
            'net_volume' => $netVolume,
            'disbursed_volume' => $disbursedVolume,
            'available_balance' => $availableBalance,
        ];
    }

    /**
     * Format a TransactionFeeBreakdown model for API responses.
     *
     * @return array<string, mixed>
     */
    public function formatBreakdown(TransactionFeeBreakdown $breakdown, bool $includePlatformMargin = false): array
    {
        $data = [
            'payment_method' => $breakdown->payment_method,
            'payment_channel' => $breakdown->payment_channel,
            'gross_amount' => (string) $breakdown->gross_amount,
            'gross_amount_idr' => (int) round((float) $breakdown->gross_amount),
            'mdr_amount' => (string) $breakdown->mdr_amount,
            'mdr_amount_idr' => (int) round((float) $breakdown->mdr_amount),
            'mdr_ppn_amount' => (string) $breakdown->mdr_ppn_amount,
            'mdr_ppn_amount_idr' => (int) round((float) $breakdown->mdr_ppn_amount),
            'platform_margin_amount' => (string) $breakdown->platform_margin_amount,
            'platform_admin_amount' => (string) $breakdown->platform_admin_amount,
            'platform_gross_fee' => (string) $breakdown->platform_gross_fee,
            'platform_gross_fee_idr' => (int) round((float) $breakdown->platform_gross_fee),
            'platform_ppn_amount' => (string) $breakdown->platform_ppn_amount,
            'platform_ppn_amount_idr' => (int) round((float) $breakdown->platform_ppn_amount),
            'total_fee_amount' => (string) $breakdown->total_fee_amount,
            'total_fee_amount_idr' => (int) round((float) $breakdown->total_fee_amount),
            'net_merchant_amount' => (string) $breakdown->net_merchant_amount,
            'net_merchant_amount_idr' => (int) round((float) $breakdown->net_merchant_amount),
        ];

        if ($includePlatformMargin) {
            $data['estimated_gas_fee'] = (string) $breakdown->estimated_gas_fee;
            $data['estimated_gas_fee_idr'] = (int) round((float) $breakdown->estimated_gas_fee);
            $data['platform_net_margin'] = (string) $breakdown->platform_net_margin;
            $data['platform_net_margin_idr'] = (int) round((float) $breakdown->platform_net_margin);
        }

        return $data;
    }

    private function normalizeMethod(string $paymentMethod): string
    {
        return match (strtolower(trim($paymentMethod))) {
            'qris' => 'qris',
            'ewallet', 'e-wallet' => 'ewallet',
            'va', 'bank_account' => 'va',
            default => 'card',
        };
    }

    private function roundIdr(string $amount): string
    {
        return number_format(round((float) $amount, 0, PHP_ROUND_HALF_UP), 2, '.', '');
    }

    private function formatDecimal(float $amount): string
    {
        return number_format($amount, 2, '.', '');
    }
}
