<?php

namespace App\Http\Controllers\Api\Admin;

use App\Enums\TransactionStatus;
use App\Http\Controllers\Controller;
use App\Models\Merchant;
use App\Models\Settlement;
use App\Models\Transaction;
use App\Models\TransactionFeeBreakdown;
use App\Services\FeeCalculatorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __construct(
        private readonly FeeCalculatorService $feeCalculator,
    ) {}

    /**
     * GET /api/v1/admin/dashboard
     * Show PaymentKuy platform profit summary, gas fee deductions, and per-merchant revenue breakdown.
     */
    public function index(Request $request): JsonResponse
    {
        $settledStatsByMerchant = Transaction::query()
            ->where('status', TransactionStatus::Settled)
            ->selectRaw('merchant_id, COUNT(*) as settled_count, COALESCE(SUM(amount), 0) as gross_volume, COALESCE(SUM(CASE WHEN EXISTS (SELECT 1 FROM transaction_fee_breakdowns WHERE transaction_fee_breakdowns.transaction_id = transactions.id) THEN 0 ELSE amount END), 0) as legacy_gross_volume')
            ->groupBy('merchant_id')
            ->get()
            ->keyBy('merchant_id');

        $feeStatsByMerchant = TransactionFeeBreakdown::query()
            ->whereHas('transaction', fn ($query) => $query->where('status', TransactionStatus::Settled))
            ->selectRaw('merchant_id, COUNT(*) as fee_tx_count, COALESCE(SUM(mdr_amount), 0) as mdr_total, COALESCE(SUM(mdr_ppn_amount), 0) as mdr_ppn_total, COALESCE(SUM(platform_margin_amount), 0) as platform_margin_total, COALESCE(SUM(platform_admin_amount), 0) as platform_admin_total, COALESCE(SUM(platform_gross_fee), 0) as platform_gross_total, COALESCE(SUM(platform_ppn_amount), 0) as platform_ppn_total, COALESCE(SUM(total_fee_amount), 0) as total_fee_total, COALESCE(SUM(net_merchant_amount), 0) as net_merchant_total, COALESCE(SUM(estimated_gas_fee), 0) as estimated_gas_total, COALESCE(SUM(platform_net_margin), 0) as platform_net_margin_total')
            ->groupBy('merchant_id')
            ->get()
            ->keyBy('merchant_id');

        $disbursedByMerchant = Settlement::query()
            ->selectRaw('merchant_id, COALESCE(SUM(amount), 0) as disbursed_volume')
            ->groupBy('merchant_id')
            ->get()
            ->keyBy('merchant_id');

        $merchants = Merchant::query()->orderBy('id')->get();

        $totalSettled = 0;
        $totalFeeTx = 0;
        $totalGross = '0.00';
        $totalMdr = '0.00';
        $totalMdrPpn = '0.00';
        $totalPlatformGross = '0.00';
        $totalPlatformPpn = '0.00';
        $totalEstimatedGas = '0.00';
        $totalPlatformNet = '0.00';
        $totalNetMerchant = '0.00';

        $merchantRows = $merchants->map(function (Merchant $merchant) use (
            $settledStatsByMerchant,
            $feeStatsByMerchant,
            $disbursedByMerchant,
            &$totalSettled,
            &$totalFeeTx,
            &$totalGross,
            &$totalMdr,
            &$totalMdrPpn,
            &$totalPlatformGross,
            &$totalPlatformPpn,
            &$totalEstimatedGas,
            &$totalPlatformNet,
            &$totalNetMerchant,
        ): array {
            $trxStats = $settledStatsByMerchant->get($merchant->id);
            $feeStats = $feeStatsByMerchant->get($merchant->id);
            $disbursedStats = $disbursedByMerchant->get($merchant->id);

            $settledCount = (int) ($trxStats?->settled_count ?? 0);
            $feeTxCount = (int) ($feeStats?->fee_tx_count ?? 0);
            $legacyTxCount = max(0, $settledCount - $feeTxCount);

            $grossVolume = $this->decimal($trxStats?->gross_volume ?? 0);
            $legacyGross = $this->decimal($trxStats?->legacy_gross_volume ?? 0);
            $mdrTotal = $this->decimal($feeStats?->mdr_total ?? 0);
            $mdrPpnTotal = $this->decimal($feeStats?->mdr_ppn_total ?? 0);
            $platformGross = $this->decimal($feeStats?->platform_gross_total ?? 0);
            $platformPpn = $this->decimal($feeStats?->platform_ppn_total ?? 0);
            $totalFees = $this->decimal($feeStats?->total_fee_total ?? 0);
            $estimatedGas = $this->decimal($feeStats?->estimated_gas_total ?? 0);
            $platformNet = $this->decimal($feeStats?->platform_net_margin_total ?? 0);
            $feeBasedNetMerchant = $this->decimal($feeStats?->net_merchant_total ?? 0);
            $netMerchant = bcadd($feeBasedNetMerchant, $legacyGross, 2);
            $disbursed = $this->decimal($disbursedStats?->disbursed_volume ?? 0);

            $totalSettled += $settledCount;
            $totalFeeTx += $feeTxCount;
            $totalGross = bcadd($totalGross, $grossVolume, 2);
            $totalMdr = bcadd($totalMdr, $mdrTotal, 2);
            $totalMdrPpn = bcadd($totalMdrPpn, $mdrPpnTotal, 2);
            $totalPlatformGross = bcadd($totalPlatformGross, $platformGross, 2);
            $totalPlatformPpn = bcadd($totalPlatformPpn, $platformPpn, 2);
            $totalEstimatedGas = bcadd($totalEstimatedGas, $estimatedGas, 2);
            $totalPlatformNet = bcadd($totalPlatformNet, $platformNet, 2);
            $totalNetMerchant = bcadd($totalNetMerchant, $netMerchant, 2);

            return [
                'uuid' => $merchant->uuid,
                'merchant_code' => $merchant->merchant_code,
                'name' => $merchant->name,
                'business_category' => $merchant->business_category,
                'settled_count' => $settledCount,
                'fee_tx_count' => $feeTxCount,
                'legacy_tx_count' => $legacyTxCount,
                'gross_volume' => $grossVolume,
                'gross_volume_idr' => (int) round((float) $grossVolume),
                'mdr_pass_through_idr' => (int) round((float) $mdrTotal),
                'ppn_collected_idr' => (int) round((float) bcadd($mdrPpnTotal, $platformPpn, 2)),
                'total_fees_idr' => (int) round((float) $totalFees),
                'net_merchant' => $netMerchant,
                'net_merchant_idr' => (int) round((float) $netMerchant),
                'disbursed_idr' => (int) round((float) $disbursed),
                'platform_gross_fee' => $platformGross,
                'platform_gross_fee_idr' => (int) round((float) $platformGross),
                'estimated_gas_fee' => $estimatedGas,
                'estimated_gas_fee_idr' => (int) round((float) $estimatedGas),
                'platform_net_margin' => $platformNet,
                'platform_net_margin_idr' => (int) round((float) $platformNet),
            ];
        })->values();

        $recentFeeTransactions = TransactionFeeBreakdown::query()
            ->with([
                'transaction:id,reference,order_id,paid_at,status',
                'transaction.order:id,order_number',
                'merchant:id,name,merchant_code',
            ])
            ->whereHas('transaction', fn ($query) => $query->where('status', TransactionStatus::Settled))
            ->latest('id')
            ->limit((int) $request->query('limit', 20))
            ->get()
            ->map(function (TransactionFeeBreakdown $row): array {
                return array_merge(
                    [
                        'reference' => $row->transaction?->reference,
                        'order_number' => $row->transaction?->order?->order_number,
                        'merchant_name' => $row->merchant?->name,
                        'merchant_code' => $row->merchant?->merchant_code,
                        'paid_at' => $row->transaction?->paid_at?->toIso8601String(),
                    ],
                    $this->feeCalculator->formatBreakdown($row, includePlatformMargin: true),
                );
            })
            ->values();

        $totalPpn = bcadd($totalMdrPpn, $totalPlatformPpn, 2);

        return response()->json([
            'admin' => [
                'name' => $request->user()?->name ?? 'PaymentKuy Admin',
                'email' => $request->user()?->email ?? 'admin@paymentkuy.test',
                'gas_benchmark_per_tx_idr' => (int) config('payment.fees.estimated_gas_fee_idr', 75),
                'blockchain_note' => 'Anchoring MVP berjalan di Ethereum Sepolia Testnet (ETH uji coba); margin bersih dihitung menggunakan estimasi gas produksi Layer-2 Rp 75/transaksi.',
            ],
            'totals' => [
                'merchants_count' => $merchants->count(),
                'total_settled_transactions' => $totalSettled,
                'fee_transactions_count' => $totalFeeTx,
                'legacy_transactions_count' => max(0, $totalSettled - $totalFeeTx),
                'gross_volume' => $totalGross,
                'gross_volume_idr' => (int) round((float) $totalGross),
                'mdr_pass_through' => $totalMdr,
                'mdr_pass_through_idr' => (int) round((float) $totalMdr),
                'ppn_collected' => $totalPpn,
                'ppn_collected_idr' => (int) round((float) $totalPpn),
                'platform_gross_fee' => $totalPlatformGross,
                'platform_gross_fee_idr' => (int) round((float) $totalPlatformGross),
                'estimated_gas_fee' => $totalEstimatedGas,
                'estimated_gas_fee_idr' => (int) round((float) $totalEstimatedGas),
                'platform_net_margin' => $totalPlatformNet,
                'platform_net_margin_idr' => (int) round((float) $totalPlatformNet),
                'merchant_net_settlement' => $totalNetMerchant,
                'merchant_net_settlement_idr' => (int) round((float) $totalNetMerchant),
            ],
            'merchants' => $merchantRows,
            'recent_transactions' => $recentFeeTransactions,
        ]);
    }

    private function decimal(mixed $value): string
    {
        return number_format((float) $value, 2, '.', '');
    }
}
