<?php

namespace App\Services;

use App\Enums\UserRole;
use App\Models\Customer;
use App\Models\Merchant;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class AuthService
{
    public const SANDBOX_MERCHANT_CODE = 'MRC-KKN-0921';

    public const DEFAULT_SANDBOX_SERVER_KEY = 'PK-SBX-SERVER-89A4F2C10E7B3D56';

    public const DEFAULT_SANDBOX_CLIENT_KEY = 'PK-SBX-CLIENT-44D9E1B72C8A0F13';

    /**
     * Resolve or provision the primary sandbox merchant used across the demo portal.
     */
    public function resolveSandboxMerchant(): Merchant
    {
        $merchant = Merchant::query()
            ->where('merchant_code', self::SANDBOX_MERCHANT_CODE)
            ->first()
            ?? Merchant::query()->where('status', 'active')->orderBy('id')->first();

        if ($merchant) {
            $dirty = false;

            if (! $merchant->merchant_code) {
                $merchant->merchant_code = self::SANDBOX_MERCHANT_CODE;
                $dirty = true;
            }

            if (! $merchant->sandbox_server_key) {
                $merchant->sandbox_server_key = self::DEFAULT_SANDBOX_SERVER_KEY;
                $merchant->api_key_hash = hash('sha256', self::DEFAULT_SANDBOX_SERVER_KEY);
                $merchant->api_key_hint = $this->maskKey(self::DEFAULT_SANDBOX_SERVER_KEY);
                $dirty = true;
            }

            if (! $merchant->snap_client_key) {
                $merchant->snap_client_key = self::DEFAULT_SANDBOX_CLIENT_KEY;
                $dirty = true;
            }

            if ($dirty) {
                $merchant->save();
            }

            return $merchant;
        }

        return Merchant::create([
            'uuid' => (string) Str::uuid(),
            'merchant_code' => self::SANDBOX_MERCHANT_CODE,
            'name' => 'Kopi & Kriya Nusantara',
            'business_category' => 'Kopi & Kuliner',
            'email' => 'pemilik@kopikriya.id',
            'api_key_hash' => hash('sha256', self::DEFAULT_SANDBOX_SERVER_KEY),
            'api_key_hint' => $this->maskKey(self::DEFAULT_SANDBOX_SERVER_KEY),
            'sandbox_server_key' => self::DEFAULT_SANDBOX_SERVER_KEY,
            'snap_client_key' => self::DEFAULT_SANDBOX_CLIENT_KEY,
            'bank_name' => 'BCA',
            'bank_account_number' => '5420881920',
            'bank_account_holder' => 'Kopi & Kriya Nusantara',
            'settlement_schedule' => 'Otomatis Harian • 17:00 WIB',
            'webhook_url' => 'https://api.kopikriya.id/webhooks/paymentkuy',
            'webhook_events' => ['transaction.settled', 'settlement.disbursed'],
            'status' => 'active',
        ]);
    }

    /**
     * Resolve or create the demo account matching the requested mock perspective role.
     */
    public function resolveMockUser(UserRole $role): User
    {
        return DB::transaction(function () use ($role): User {
            if ($role === UserRole::Merchant) {
                $merchant = $this->resolveSandboxMerchant();
                $user = $merchant->user
                    ?? User::where('email', 'merchant@paymentkuy.test')->first();

                if (! $user) {
                    $user = new User([
                        'name' => 'Lekbatak67',
                        'email' => 'merchant@paymentkuy.test',
                        'password' => Hash::make('sandbox-mock-only'),
                    ]);
                    $user->role = UserRole::Merchant;
                    $user->email_verified_at = now();
                    $user->save();
                } elseif ($user->role !== UserRole::Merchant) {
                    $user->role = UserRole::Merchant;
                    $user->save();
                }

                if ($merchant->user_id !== $user->id) {
                    $merchant->forceFill(['user_id' => $user->id])->save();
                }

                return $user->fresh(['merchant']);
            }

            if ($role === UserRole::Admin) {
                $user = User::where('email', 'admin@paymentkuy.test')->first();

                if (! $user) {
                    $user = new User([
                        'name' => 'PaymentKuy Admin',
                        'email' => 'admin@paymentkuy.test',
                        'password' => Hash::make('sandbox-mock-only'),
                    ]);
                    $user->role = UserRole::Admin;
                    $user->email_verified_at = now();
                    $user->save();
                } elseif ($user->role !== UserRole::Admin) {
                    $user->role = UserRole::Admin;
                    $user->save();
                }

                return $user;
            }

            $user = User::where('email', 'customer@paymentkuy.test')->first();

            if (! $user) {
                $user = new User([
                    'name' => 'Lekbatak67',
                    'email' => 'customer@paymentkuy.test',
                    'password' => Hash::make('sandbox-mock-only'),
                ]);
                $user->role = UserRole::Customer;
                $user->email_verified_at = now();
                $user->save();
            } elseif ($user->role !== UserRole::Customer) {
                $user->role = UserRole::Customer;
                $user->save();
            }

            if (! $user->customer) {
                $existingCustomer = Customer::where('email', 'customer@paymentkuy.test')
                    ->whereNull('user_id')
                    ->first()
                    ?? Customer::whereNull('user_id')->first();

                if ($existingCustomer) {
                    $existingCustomer->forceFill(['user_id' => $user->id])->save();
                } else {
                    Customer::create([
                        'user_id' => $user->id,
                        'uuid' => (string) Str::uuid(),
                        'name' => 'Budi Santoso',
                        'email' => 'customer@paymentkuy.test',
                        'phone' => '081234567890',
                    ]);
                }
            }

            return $user->fresh(['customer']);
        });
    }

    /**
     * Mock merchant registration for Page 1B: updates sandbox merchant profile without password.
     *
     * @param  array{
     *     business_name: string,
     *     business_category: string,
     *     email: string,
     *     bank_name: string,
     *     bank_account_number: string,
     *     webhook_url?: string|null,
     * }  $data
     */
    public function mockRegisterMerchant(array $data): User
    {
        return DB::transaction(function () use ($data): User {
            $merchantUser = $this->resolveMockUser(UserRole::Merchant);
            $merchant = $this->resolveSandboxMerchant();

            $merchant->forceFill([
                'name' => $data['business_name'],
                'business_category' => $data['business_category'],
                'email' => Str::lower($data['email']),
                'bank_name' => $data['bank_name'],
                'bank_account_number' => $data['bank_account_number'],
                'bank_account_holder' => $data['business_name'],
                'webhook_url' => $data['webhook_url'] ?? $merchant->webhook_url ?? 'https://api.kopikriya.id/webhooks/paymentkuy',
                'webhook_events' => $merchant->webhook_events ?? ['transaction.settled', 'settlement.disbursed'],
                'status' => 'active',
            ])->save();

            return $merchantUser->fresh(['merchant']);
        });
    }

    /**
     * Rotate a merchant's API key and return the new sandbox key.
     */
    public function rotateMerchantApiKey(Merchant $merchant): string
    {
        $plain = 'PK-SBX-SERVER-'.strtoupper(bin2hex(random_bytes(8)));

        $merchant->forceFill([
            'api_key_hash' => hash('sha256', $plain),
            'api_key_hint' => $this->maskKey($plain),
            'sandbox_server_key' => $plain,
        ])->save();

        return $plain;
    }

    /**
     * Format the active mock user and role-specific profile for JSON responses.
     *
     * @return array<string, mixed>
     */
    public function formatUserProfile(User $user): array
    {
        $user->loadMissing(['customer', 'merchant']);

        $profile = null;

        if ($user->isCustomer() && $user->customer) {
            $profile = [
                'type' => 'customer',
                'uuid' => $user->customer->uuid,
                'name' => $user->customer->name,
                'email' => $user->customer->email,
                'phone' => $user->customer->phone,
            ];
        } elseif ($user->isMerchant() && $user->merchant) {
            $merchant = $user->merchant;

            $profile = [
                'type' => 'merchant',
                'uuid' => $merchant->uuid,
                'merchant_code' => $merchant->merchant_code ?? self::SANDBOX_MERCHANT_CODE,
                'name' => $merchant->name,
                'business_category' => $merchant->business_category ?? 'Kopi & Kuliner',
                'email' => $merchant->email ?? 'pemilik@kopikriya.id',
                'status' => $merchant->status,
                'api_key_hint' => $merchant->api_key_hint,
                'bank_name' => $merchant->bank_name,
                'bank_account_number' => $merchant->bank_account_number,
                'bank_account_holder' => $merchant->bank_account_holder,
            ];
        } elseif ($user->isAdmin()) {
            $profile = [
                'type' => 'admin',
                'name' => $user->name,
                'email' => $user->email,
            ];
        }

        return [
            'user' => [
                'id' => $user->id,
                'display_name' => $user->name,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role->value,
            ],
            'role' => $user->role->value,
            'profile' => $profile,
        ];
    }

    private function maskKey(string $plain): string
    {
        return substr($plain, 0, 14).'...'.substr($plain, -4);
    }
}
