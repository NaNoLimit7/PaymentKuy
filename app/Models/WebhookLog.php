<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'merchant_id',
    'event_type',
    'endpoint_url',
    'payload',
    'signature',
    'status',
    'response_code',
    'delivered_at',
])]
class WebhookLog extends Model
{
    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'response_code' => 'integer',
            'delivered_at' => 'datetime',
        ];
    }

    public function merchant(): BelongsTo
    {
        return $this->belongsTo(Merchant::class);
    }
}
