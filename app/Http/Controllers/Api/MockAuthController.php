<?php

namespace App\Http\Controllers\Api;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Services\AuthService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MockAuthController extends Controller
{
    public function __construct(private readonly AuthService $authService) {}

    /**
     * GET /api/v1/mock-auth/status
     * Return active mock perspective (defaults to public customer/guest if no bearer token).
     */
    public function status(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');

        if (! $user) {
            $sandboxMerchant = $this->authService->resolveSandboxMerchant();

            return response()->json([
                'authenticated' => false,
                'role' => UserRole::Customer->value,
                'display_name' => 'Guest Checkout',
                'available_roles' => [
                    ['role' => UserRole::Customer->value, 'label' => 'Customer (Sandbox Checkout)'],
                    ['role' => UserRole::Merchant->value, 'label' => $sandboxMerchant->name],
                ],
                'profile' => null,
            ]);
        }

        return response()->json(array_merge(
            ['authenticated' => true],
            $this->authService->formatUserProfile($user),
        ));
    }

    /**
     * POST /api/v1/mock-auth/switch
     * Switch mock perspective cleanly between customer and merchant without passwords.
     */
    public function switchRole(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'role' => ['required', 'string', 'in:customer,merchant'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);

        $role = UserRole::from($validated['role']);
        $user = $this->authService->resolveMockUser($role);
        $bearerToken = $user->createToken($validated['device_name'] ?? 'mock-role-switcher')->plainTextToken;

        return response()->json(array_merge(
            [
                'token' => $bearerToken,
                'token_type' => 'Bearer',
                'is_mock' => true,
            ],
            $this->authService->formatUserProfile($user),
        ));
    }

    /**
     * POST /api/v1/mock-auth/merchant/login
     * Mock login for Page 1A (/merchant/login) — grants Merchant perspective without real password check.
     */
    public function merchantLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['nullable', 'email', 'max:190'],
            'password' => ['nullable', 'string'],
        ]);

        $user = $this->authService->resolveMockUser(UserRole::Merchant);
        $bearerToken = $user->createToken('mock-merchant-login')->plainTextToken;

        return response()->json(array_merge(
            [
                'token' => $bearerToken,
                'token_type' => 'Bearer',
                'is_mock' => true,
                'login_email_input' => $validated['email'] ?? $user->merchant?->email,
            ],
            $this->authService->formatUserProfile($user),
        ));
    }

    /**
     * POST /api/v1/mock-auth/merchant/register
     * Mock registration for Page 1B (/merchant/register) — updates sandbox merchant profile and grants Merchant role.
     */
    public function merchantRegister(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'business_name' => ['required', 'string', 'max:150'],
            'business_category' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:190'],
            'bank_name' => ['required', 'string', 'max:40'],
            'bank_account_number' => ['required', 'string', 'max:40'],
        ]);

        $user = $this->authService->mockRegisterMerchant($validated);
        $merchant = $user->merchant;
        $bearerToken = $user->createToken('mock-merchant-register')->plainTextToken;

        return response()->json(array_merge(
            [
                'token' => $bearerToken,
                'token_type' => 'Bearer',
                'is_mock' => true,
                'merchant_server_key' => $merchant?->sandbox_server_key ?? AuthService::DEFAULT_SANDBOX_SERVER_KEY,
                'snap_client_key' => $merchant?->snap_client_key ?? AuthService::DEFAULT_SANDBOX_CLIENT_KEY,
            ],
            $this->authService->formatUserProfile($user),
        ), 201);
    }

    /**
     * POST /api/v1/mock-auth/admin/login
     * Mock login for hidden /admin portal — grants Admin perspective for platform profit analytics.
     */
    public function adminLogin(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['nullable', 'email', 'max:190'],
            'password' => ['nullable', 'string'],
        ]);

        $user = $this->authService->resolveMockUser(UserRole::Admin);
        $bearerToken = $user->createToken('mock-admin-login')->plainTextToken;

        return response()->json(array_merge(
            [
                'token' => $bearerToken,
                'token_type' => 'Bearer',
                'is_mock' => true,
                'login_email_input' => $validated['email'] ?? $user->email,
            ],
            $this->authService->formatUserProfile($user),
        ));
    }

    /**
     * POST /api/v1/mock-auth/logout
     * Clear the current mock role token.
     */
    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()?->currentAccessToken();

        if ($token && method_exists($token, 'delete')) {
            $token->delete();
        }

        return response()->json([
            'message' => 'Mock session cleared.',
            'role' => UserRole::Customer->value,
        ]);
    }
}
