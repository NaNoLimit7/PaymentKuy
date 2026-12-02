<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'transaction_id',
    'merchant_id',
    'payment_method',
    'payment_channel',
    'gross_amount',
    'mdr_amount',
    'mdr_ppn_amount',
    'platform_margin_amount',
    'platform_admin_amount',
    'platform_gross_fee',
    'platform_ppn_amount',
    'total_fee_amount',
    'net_merchant_amount',
    'estimated_gas_fee',
    'platform_net_margin',
])]
class TransactionFeeBreakdown extends Model
{
    protected function casts(): array
    {
        return [
            'gross_amount' => 'decimal:2',
            'mdr_amount' => 'decimal:2',
            'mdr_ppn_amount' => 'decimal:2',
            'platform_margin_amount' => 'decimal:2',
            'platform_admin_amount' => 'decimal:2',
            'platform_gross_fee' => 'decimal:2',
            'platform_ppn_amount' => 'decimal:2',
            'total_fee_amount' => 'decimal:2',
            'net_merchant_amount' => 'decimal:2',
            'estimated_gas_fee' => 'decimal:2',
            'platform_net_margin' => 'decimal:2',
        ];
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }

    public function merchant(): BelongsTo
    {
        return $this->belongsTo(Merchant::class);
    }
}
