<?php

namespace App\Http\Controllers\Api\Merchant;

use App\Http\Controllers\Controller;
use App\Models\Merchant;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ProductController extends Controller
{
    /**
     * GET /api/v1/merchant/products
     * List all products owned by the authenticated merchant.
     */
    public function index(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $products = $merchant->products()->latest('id')->get();

        return response()->json([
            'products' => $products,
        ]);
    }

    /**
     * POST /api/v1/merchant/products
     * Create a new mock storefront product owned by the authenticated merchant.
     */
    public function store(Request $request): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        $validated = $request->validate([
            'sku' => [
                'required',
                'string',
                'max:50',
                Rule::unique('products', 'sku')->where('merchant_id', $merchant->id),
            ],
            'category' => ['nullable', 'string', 'in:kuliner,fashion,jasa'],
            'category_label' => ['nullable', 'string', 'max:80'],
            'store_label' => ['nullable', 'string', 'max:120'],
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:1000'],
            'image_url' => ['nullable', 'string', 'max:255'],
            'icon' => ['nullable', 'string', 'max:50'],
            'price' => ['required', 'numeric', 'min:1000'],
            'stock' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $product = Product::create([
            'uuid' => (string) Str::uuid(),
            'merchant_id' => $merchant->id,
            'category' => $validated['category'] ?? 'kuliner',
            'category_label' => $validated['category_label'] ?? 'Kopi & Kuliner',
            'store_label' => $validated['store_label'] ?? $merchant->name,
            'sku' => $validated['sku'],
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'image_url' => $validated['image_url'] ?? null,
            'icon' => $validated['icon'] ?? null,
            'price' => $validated['price'],
            'currency' => 'IDR',
            'stock' => $validated['stock'] ?? 100,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json(['product' => $product], 201);
    }

    /**
     * PATCH /api/v1/merchant/products/{product}
     * Update a product owned by the authenticated merchant.
     */
    public function update(Request $request, Product $product): JsonResponse
    {
        /** @var Merchant $merchant */
        $merchant = $request->attributes->get('merchant');

        if ($product->merchant_id !== $merchant->id) {
            return response()->json(['message' => 'Product not found.'], 404);
        }

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:150'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'price' => ['sometimes', 'numeric', 'min:1000'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        $product->update($validated);

        return response()->json(['product' => $product]);
    }
}
