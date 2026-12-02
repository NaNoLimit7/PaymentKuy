<?php

use App\Http\Controllers\Api\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Api\AuditController;
use App\Http\Controllers\Api\Merchant\DashboardController as MerchantDashboardController;
use App\Http\Controllers\Api\Merchant\ProductController as MerchantProductController;
use App\Http\Controllers\Api\MockAuthController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\SandboxController;
use App\Http\Controllers\Api\TokenController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Middleware\AuthenticateMerchant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

/*
|--------------------------------------------------------------------------
| PaymentKuy API Routes (Aligned with Page 1 - Page 6B + M2M Gateway)
|--------------------------------------------------------------------------
*/

Route::prefix('v1')->group(function () {
    // Public UMKM catalog (Page 2, 2B, 2C)
    Route::get('/products', [ProductController::class, 'index']);

    // Mock Authentication & 2-Role Switcher (Customer / Merchant - Page 1A, 1B, Navbar)
    Route::prefix('mock-auth')->group(function () {
        Route::get('/status', [MockAuthController::class, 'status']);
        Route::post('/switch', [MockAuthController::class, 'switchRole']);
        Route::post('/merchant/login', [MockAuthController::class, 'merchantLogin']);
        Route::post('/merchant/register', [MockAuthController::class, 'merchantRegister']);
        Route::post('/admin/login', [MockAuthController::class, 'adminLogin']);

        Route::middleware('auth:sanctum')->group(function () {
            Route::post('/logout', [MockAuthController::class, 'logout']);
        });
    });

    // Public Sandbox Simulation & Guest Checkout (Page 1, Page 2-2D, Page 3-3D, Page 4)
    Route::prefix('sandbox')->group(function () {
        Route::get('/overview', [SandboxController::class, 'overview']);
        Route::post('/checkout', [SandboxController::class, 'checkout']);
        Route::post('/transactions/{reference}/prepare', [SandboxController::class, 'prepareMethod']);
        Route::post('/transactions/{reference}/pay', [SandboxController::class, 'pay']);
        Route::get('/transactions/{reference}', [SandboxController::class, 'showTransaction']);
        Route::post('/transactions/{reference}/anchor', [SandboxController::class, 'anchorTransaction']);
    });

    // Public Audit Verification Portal (Page 5 & Page 5B)
    Route::get('/verify', [AuditController::class, 'publicVerify']);
    Route::get('/verify/{query}', [AuditController::class, 'publicVerify']);

    // Merchant Portal & Settlement Routes (Strictly Role: Merchant — Page 6 & Page 6B)
    Route::middleware(['auth:sanctum', 'role:merchant'])
        ->prefix('merchant')
        ->group(function () {
            Route::get('/profile', [MerchantDashboardController::class, 'profile']);
            Route::get('/dashboard', [MerchantDashboardController::class, 'profile']);
            Route::post('/api-key/rotate', [MerchantDashboardController::class, 'rotateApiKey']);

            Route::get('/products', [MerchantProductController::class, 'index']);
            Route::post('/products', [MerchantProductController::class, 'store']);
            Route::patch('/products/{product}', [MerchantProductController::class, 'update']);

            Route::get('/orders', [MerchantDashboardController::class, 'orders']);
            Route::get('/transactions', [MerchantDashboardController::class, 'transactions']);
            Route::get('/receipts', [MerchantDashboardController::class, 'receipts']);
            Route::post('/receipts/{receipt}/submit', [MerchantDashboardController::class, 'submitReceipt']);

            // Page 6B Settlement & Webhook Settings
            Route::get('/settlement', [MerchantDashboardController::class, 'settlementOverview']);
            Route::post('/settlement/disburse', [MerchantDashboardController::class, 'disburse']);
            Route::put('/webhook', [MerchantDashboardController::class, 'updateWebhook']);
        });

    // Platform Admin Profit & Ledger Routes (Strictly Role: Admin — /admin/dashboard)
    Route::middleware(['auth:sanctum', 'role:admin'])
        ->prefix('admin')
        ->group(function () {
            Route::get('/dashboard', [AdminDashboardController::class, 'index']);
        });

    // Merchant Gateway M2M API routes (authenticated via X-Api-Key)
    Route::middleware(AuthenticateMerchant::class)->group(function () {
        Route::post('/tokens', [TokenController::class, 'store']);
        Route::post('/transactions', [TransactionController::class, 'store']);
        Route::post('/transactions/{uuid}/pay', [TransactionController::class, 'pay']);
        Route::get('/transactions/{uuid}', [TransactionController::class, 'show']);
        Route::get('/orders/{uuid}/transactions', [TransactionController::class, 'byOrder']);
        Route::get('/audit/verify', [AuditController::class, 'verify']);
        Route::get('/audit/transactions/{uuid}', [AuditController::class, 'transaction']);
    });
});
