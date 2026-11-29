<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Merchant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MockAuthRoleTest extends TestCase
{
    use RefreshDatabase;

    public function test_role_switcher_toggles_between_customer_and_merchant_and_guards_page_6(): void
    {
        $this->seed();

        // Guest cannot access Page 6 merchant portal
        $this->getJson('/api/v1/merchant/profile')->assertStatus(401);
        $this->getJson('/api/v1/merchant/settlement')->assertStatus(401);

        // Switch to customer perspective without password
        $customerSwitch = $this->postJson('/api/v1/mock-auth/switch', ['role' => 'customer']);
        $customerSwitch->assertStatus(200)
            ->assertJsonPath('role', 'customer')
            ->assertJsonPath('is_mock', true);

        $customerToken = $customerSwitch->json('token');

        // Customer perspective is blocked (403 Forbidden) from Page 6 & 6B
        $this->withToken($customerToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertStatus(403);

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        $this->withToken($customerToken)
            ->getJson('/api/v1/merchant/settlement')
            ->assertStatus(403);

        $this->flushHeaders();
        $this->app['auth']->forgetGuards();

        // Switch to merchant perspective without password
        $merchantSwitch = $this->postJson('/api/v1/mock-auth/switch', ['role' => 'merchant']);
        $merchantSwitch->assertStatus(200)
            ->assertJsonPath('role', UserRole::Merchant->value)
            ->assertJsonPath('profile.name', 'Kopi & Kriya Nusantara');

        $merchantToken = $merchantSwitch->json('token');

        $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertStatus(200)
            ->assertJsonPath('merchant.name', 'Kopi & Kriya Nusantara');
    }

    public function test_page_1a_mock_merchant_login_and_page_1b_mock_register_grant_merchant_access(): void
    {
        $this->seed();

        // Page 1A login works with arbitrary password (mocked)
        $loginRes = $this->postJson('/api/v1/mock-auth/merchant/login', [
            'email' => 'pemilik@kopikriya.id',
            'password' => 'anything-mock',
        ]);

        $loginRes->assertStatus(200)
            ->assertJsonPath('role', 'merchant')
            ->assertJsonPath('is_mock', true);

        // Page 1B register has NO password field, updates sandbox merchant profile and grants merchant role
        $regRes = $this->postJson('/api/v1/mock-auth/merchant/register', [
            'business_name' => 'Roastery Malang Sejahtera',
            'business_category' => 'Kopi & Kuliner',
            'email' => 'halo@roasterymalang.id',
            'bank_name' => 'Mandiri',
            'bank_account_number' => '137000889911',
        ]);

        $regRes->assertStatus(201)
            ->assertJsonPath('role', 'merchant')
            ->assertJsonPath('profile.name', 'Roastery Malang Sejahtera')
            ->assertJsonPath('profile.bank_name', 'Mandiri')
            ->assertJsonPath('profile.bank_account_number', '137000889911');

        $merchantToken = $regRes->json('token');

        $this->withToken($merchantToken)
            ->getJson('/api/v1/merchant/profile')
            ->assertStatus(200)
            ->assertJsonPath('merchant.name', 'Roastery Malang Sejahtera')
            ->assertJsonPath('merchant.email', 'halo@roasterymalang.id');

        $this->assertDatabaseHas(Merchant::class, [
            'name' => 'Roastery Malang Sejahtera',
            'bank_name' => 'Mandiri',
            'bank_account_number' => '137000889911',
        ]);
    }
}
