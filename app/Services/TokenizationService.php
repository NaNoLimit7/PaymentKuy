<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\PaymentToken;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;

class TokenizationService
{
    public function tokenize(Customer $customer, array $mockData): PaymentToken
    {
        $tokenType = $mockData['token_type'] ?? $mockData['type'] ?? 'card';

        if (! in_array($tokenType, ['card', 'bank_account', 'ewallet', 'qris'], true)) {
            throw new \InvalidArgumentException('Unsupported token type.');
        }

        $rawNumber = (string) ($mockData['number'] ?? $mockData['account_ref'] ?? '');
        $number = preg_replace('/\D+/', '', $rawNumber);

        if ($number === '' && in_array($tokenType, ['qris', 'bank_account'], true)) {
            $number = $this->generateMockChannelNumber($tokenType, (string) ($mockData['brand'] ?? ''));
        }

        if (strlen($number) < 4) {
            throw new \InvalidArgumentException('Mock payment data must contain at least four digits.');
        }

        $payload = Arr::except($mockData, ['cvv', 'cvc', 'security_code', 'card_cvv']);
        $expiresAt = $this->parseExpiry($mockData['expires_at'] ?? null);

        $prefix = match ($tokenType) {
            'qris' => 'tok_qris_',
            'ewallet' => 'tok_ew_',
            'bank_account' => 'tok_va_',
            default => 'tok_',
        };

        $accountRef = $mockData['account_ref'] ?? match ($tokenType) {
            'bank_account' => trim(chunk_split($number, 4, ' ')),
            'qris' => 'QRIS-'.$number,
            default => null,
        };

        return PaymentToken::create([
            'token' => $prefix.bin2hex(random_bytes(14)),
            'customer_id' => $customer->getKey(),
            'token_type' => $tokenType,
            'brand' => $mockData['brand'] ?? null,
            'last4' => substr($number, -4),
            'account_ref' => $accountRef,
            'fingerprint' => hash_hmac(
                'sha256',
                $tokenType.':'.$number,
                (string) config('payment.token_fingerprint_key')
            ),
            'encrypted_payload' => Crypt::encryptString(
                json_encode($payload, JSON_THROW_ON_ERROR)
            ),
            'expires_at' => $expiresAt,
        ]);
    }

    private function generateMockChannelNumber(string $tokenType, string $brand): string
    {
        if ($tokenType === 'qris') {
            return (string) random_int(100000000000, 999999999999);
        }

        $prefix = match (strtoupper($brand)) {
            'MANDIRI' => '88908',
            'BNI' => '8810',
            'BRI' => '8826',
            default => '8801',
        };

        $suffix = str_pad((string) random_int(1, 999999999999), 12, '0', STR_PAD_LEFT);

        return $prefix.$suffix;
    }

    private function parseExpiry(mixed $value): ?Carbon
    {
        if ($value === null || $value === '') {
            return null;
        }

        $trimmed = trim((string) $value);

        if (preg_match('/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/', $trimmed, $matches)) {
            $format = strlen($matches[2]) === 2 ? 'm/y' : 'm/Y';
            $parsed = Carbon::createFromFormat($format, $trimmed);

            return $parsed ? $parsed->endOfMonth() : null;
        }

        return Carbon::parse($trimmed);
    }
}
