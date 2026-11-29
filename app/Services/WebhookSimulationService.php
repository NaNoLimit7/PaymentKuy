<?php

namespace App\Services;

use App\Models\Merchant;
use App\Models\WebhookLog;

class WebhookSimulationService
{
    /**
     * Record a simulated webhook notification if the merchant enabled the event.
     *
     * @param  array<string, mixed>  $data
     */
    public function dispatchSimulated(Merchant $merchant, string $eventType, array $data): ?WebhookLog
    {
        $enabledEvents = $merchant->webhook_events ?? ['transaction.settled', 'settlement.disbursed'];

        if (! $merchant->webhook_url || ! in_array($eventType, $enabledEvents, true)) {
            return null;
        }

        $payload = [
            'event' => $eventType,
            'merchant_code' => $merchant->merchant_code ?? $merchant->uuid,
            'timestamp' => now()->toIso8601String(),
            'data' => $data,
        ];

        $signatureSecret = $merchant->sandbox_server_key ?? config('payment.token_fingerprint_key', 'paymentkuy_sandbox');
        $signature = hash_hmac('sha256', json_encode($payload, JSON_THROW_ON_ERROR), (string) $signatureSecret);

        return WebhookLog::create([
            'merchant_id' => $merchant->getKey(),
            'event_type' => $eventType,
            'endpoint_url' => $merchant->webhook_url,
            'payload' => $payload,
            'signature' => $signature,
            'status' => 'simulated_delivered',
            'response_code' => 200,
            'delivered_at' => now(),
        ]);
    }
}
