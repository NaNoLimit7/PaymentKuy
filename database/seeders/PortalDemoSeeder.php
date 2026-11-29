<?php

namespace Database\Seeders;

use App\Enums\UserRole;
use App\Models\Product;
use App\Services\AuthService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class PortalDemoSeeder extends Seeder
{
    public function run(): void
    {
        $authService = app(AuthService::class);
        $merchant = $authService->resolveSandboxMerchant();
        $authService->resolveMockUser(UserRole::Merchant);
        $authService->resolveMockUser(UserRole::Customer);

        $catalog = [
            // Page 2: Kopi & Kuliner
            [
                'sku' => 'KKN-KUL-01',
                'category' => 'kuliner',
                'category_label' => 'Kopi & Kuliner',
                'store_label' => 'Kopi & Kriya Nusantara',
                'name' => 'Kopi Arabika Gayo 250g',
                'description' => 'Biji kopi arabika single-origin Gayo panggang medium dalam kemasan pouch.',
                'image_url' => '/images/products/kopi-gayo.jpg',
                'icon' => null,
                'price' => 85000,
                'stock' => 100,
            ],
            [
                'sku' => 'KKN-KUL-02',
                'category' => 'kuliner',
                'category_label' => 'Kopi & Kuliner',
                'store_label' => 'Seduh Nusantara',
                'name' => 'Drip Bag Coffee Box',
                'description' => 'Paket kopi seduh praktis drip bag siap tuang berisi 10 sachet.',
                'image_url' => '/images/products/drip-bag.jpg',
                'icon' => null,
                'price' => 65000,
                'stock' => 100,
            ],
            [
                'sku' => 'KKN-KUL-03',
                'category' => 'kuliner',
                'category_label' => 'Kopi & Kuliner',
                'store_label' => 'Dapur Malang',
                'name' => 'Keripik Tempe Artisan',
                'description' => 'Keripik tempe renyah khas Malang dengan bumbu rempah tradisional.',
                'image_url' => '/images/products/keripik-tempe.jpg',
                'icon' => null,
                'price' => 55000,
                'stock' => 100,
            ],
            [
                'sku' => 'KKN-KUL-04',
                'category' => 'kuliner',
                'category_label' => 'Kopi & Kuliner',
                'store_label' => 'Kriya Kasongan',
                'name' => 'Cangkir Keramik Handmade',
                'description' => 'Cangkir keramik buatan pengrajin Kasongan dengan glasir natural.',
                'image_url' => '/images/products/cangkir-keramik.jpg',
                'icon' => null,
                'price' => 120000,
                'stock' => 50,
            ],

            // Page 2B: Fashion & Kriya
            [
                'sku' => 'KKN-FSH-01',
                'category' => 'fashion',
                'category_label' => 'Fashion & Kriya',
                'store_label' => 'Tenun Lombok Atelier',
                'name' => 'Kemeja Tenun Etnik',
                'description' => 'Kemeja tenun etnik Lombok bermotif ikat tradisional.',
                'image_url' => '/images/products/kemeja-tenun.jpg',
                'icon' => null,
                'price' => 245000,
                'stock' => 40,
            ],
            [
                'sku' => 'KKN-FSH-02',
                'category' => 'fashion',
                'category_label' => 'Fashion & Kriya',
                'store_label' => 'Kriya Bali',
                'name' => 'Tas Rotan Handmade',
                'description' => 'Tas selempang rotan anyaman tangan pengrajin Bali.',
                'image_url' => '/images/products/tas-rotan.jpg',
                'icon' => null,
                'price' => 180000,
                'stock' => 45,
            ],
            [
                'sku' => 'KKN-FSH-03',
                'category' => 'fashion',
                'category_label' => 'Fashion & Kriya',
                'store_label' => 'Batik Pekalongan',
                'name' => 'Syal Batik Tulis',
                'description' => 'Syal kain batik tulis motif pesisir Pekalongan.',
                'image_url' => '/images/products/syal-batik.jpg',
                'icon' => null,
                'price' => 135000,
                'stock' => 60,
            ],
            [
                'sku' => 'KKN-FSH-04',
                'category' => 'fashion',
                'category_label' => 'Fashion & Kriya',
                'store_label' => 'Alas Kaki Garut',
                'name' => 'Sepatu Kulit Lokal',
                'description' => 'Sepatu derby kulit asli buatan pengrajin Garut.',
                'image_url' => '/images/products/sepatu-kulit.jpg',
                'icon' => null,
                'price' => 320000,
                'stock' => 30,
            ],

            // Page 2C: Jasa & Digital
            [
                'sku' => 'KKN-JSA-01',
                'category' => 'jasa',
                'category_label' => 'Jasa & Digital',
                'store_label' => 'Studio Aksara',
                'name' => 'Jasa Desain Logo UMKM',
                'description' => '3 konsep logo, file vektor, dan panduan warna jenama.',
                'image_url' => null,
                'icon' => 'pen-tool',
                'price' => 350000,
                'stock' => 999,
            ],
            [
                'sku' => 'KKN-JSA-02',
                'category' => 'jasa',
                'category_label' => 'Jasa & Digital',
                'store_label' => 'Lensa Niaga',
                'name' => 'Paket Foto Produk Katalog',
                'description' => '15 foto studio resolusi tinggi siap unggah marketplace.',
                'image_url' => null,
                'icon' => 'camera',
                'price' => 250000,
                'stock' => 999,
            ],
            [
                'sku' => 'KKN-JSA-03',
                'category' => 'jasa',
                'category_label' => 'Jasa & Digital',
                'store_label' => 'Mitra Usaha Legal',
                'name' => 'Konsultasi Pajak & Legalitas',
                'description' => 'Pendampingan NIB OSS, NPWP, dan pelaporan pajak UMKM.',
                'image_url' => null,
                'icon' => 'scale',
                'price' => 200000,
                'stock' => 999,
            ],
            [
                'sku' => 'KKN-JSA-04',
                'category' => 'jasa',
                'category_label' => 'Jasa & Digital',
                'store_label' => 'WebKarya Digital',
                'name' => 'Pembuatan Website Toko',
                'description' => 'Toko online responsif terintegrasi API PaymentKuy.',
                'image_url' => null,
                'icon' => 'monitor',
                'price' => 750000,
                'stock' => 999,
            ],
        ];

        foreach ($catalog as $item) {
            Product::updateOrCreate(
                ['merchant_id' => $merchant->id, 'sku' => $item['sku']],
                [
                    'uuid' => (string) Str::uuid(),
                    'category' => $item['category'],
                    'category_label' => $item['category_label'],
                    'store_label' => $item['store_label'],
                    'name' => $item['name'],
                    'description' => $item['description'],
                    'image_url' => $item['image_url'],
                    'icon' => $item['icon'],
                    'price' => $item['price'],
                    'currency' => 'IDR',
                    'stock' => $item['stock'],
                    'is_active' => true,
                ]
            );
        }
    }
}
