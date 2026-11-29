<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserHasRole
{
    /**
     * Ensure the authenticated user matches the required role and has an active domain profile.
     */
    public function handle(Request $request, Closure $next, string $role): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $expectedRole = UserRole::tryFrom($role);

        if (! $expectedRole || $user->role !== $expectedRole) {
            return response()->json([
                'message' => 'Forbidden: invalid role for this resource.',
            ], 403);
        }

        if ($expectedRole === UserRole::Customer) {
            $customer = $user->customer;

            if (! $customer) {
                return response()->json([
                    'message' => 'Forbidden: customer profile not provisioned.',
                ], 403);
            }

            $request->attributes->set('customer', $customer);
        }

        if ($expectedRole === UserRole::Merchant) {
            $merchant = $user->merchant;

            if (! $merchant || $merchant->status !== 'active') {
                return response()->json([
                    'message' => 'Forbidden: merchant account is missing or inactive.',
                ], 403);
            }

            $request->attributes->set('merchant', $merchant);
        }

        return $next($request);
    }
}
