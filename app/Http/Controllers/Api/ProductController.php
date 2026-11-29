<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProductController extends Controller
{
    /**
     * GET /api/v1/products
     * List active sandbox UMKM catalog products (optionally filtered by category for Page 2/2B/2C).
     */
    public function index(Request $request): JsonResponse
    {
        $category = $request->query('category');
        $merchantUuid = $request->query('merchant_uuid');

        $products = Product::query()
            ->active()
            ->whereHas('merchant', fn ($query) => $query->where('status', 'active'))
            ->when($category, fn ($query) => $query->where('category', $category))
            ->when($merchantUuid, function ($query) use ($merchantUuid) {
                $query->whereHas('merchant', fn ($merchantQuery) => $merchantQuery->where('uuid', $merchantUuid));
            })
            ->with('merchant:id,uuid,merchant_code,name,status')
            ->orderBy('id')
            ->get();

        return response()->json([
            'categories' => [
                ['key' => 'kuliner', 'label' => 'Kopi & Kuliner'],
                ['key' => 'fashion', 'label' => 'Fashion & Kriya'],
                ['key' => 'jasa', 'label' => 'Jasa & Digital'],
            ],
            'products' => $products->map(fn (Product $product) => [
                'uuid' => $product->uuid,
                'sku' => $product->sku,
                'category' => $product->category,
                'category_label' => $product->category_label,
                'store_label' => $product->store_label ?: $product->merchant->name,
                'name' => $product->name,
                'description' => $product->description,
                'image_url' => $product->image_url,
                'icon' => $product->icon,
                'price' => (string) $product->price,
                'price_idr' => (int) round((float) $product->price),
                'currency' => $product->currency,
                'stock' => $product->stock,
                'merchant' => [
                    'uuid' => $product->merchant->uuid,
                    'merchant_code' => $product->merchant->merchant_code,
                    'name' => $product->merchant->name,
                ],
            ]),
        ]);
    }
}
