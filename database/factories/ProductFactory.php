<?php

namespace Database\Factories;

use App\Models\Merchant;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Product>
 */
class ProductFactory extends Factory
{
    public function definition(): array
    {
        return [
            'uuid' => (string) Str::uuid(),
            'merchant_id' => Merchant::factory(),
            'category' => 'kuliner',
            'category_label' => 'Kopi & Kuliner',
            'store_label' => 'Kopi & Kriya Nusantara',
            'sku' => 'SKU-'.strtoupper(Str::random(6)),
            'name' => fake()->words(3, true),
            'description' => fake()->sentence(),
            'image_url' => null,
            'icon' => null,
            'price' => fake()->numberBetween(25, 250) * 1000,
            'currency' => 'IDR',
            'stock' => 50,
            'is_active' => true,
        ];
    }
}
