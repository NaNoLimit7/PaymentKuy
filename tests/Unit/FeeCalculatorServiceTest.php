<?php

namespace Tests\Unit;

use App\Services\FeeCalculatorService;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class FeeCalculatorServiceTest extends TestCase
{
    private FeeCalculatorService $calculator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->calculator = new FeeCalculatorService;
    }

    /**
     * @return array<string, array{0: int, 1: string, 2: array<string, string>}>
     */
    public static function channelFeeVectors(): array
    {
        return [
            'qris 100k exact pdf benchmark' => [
                100000,
                'qris',
                [
                    'mdr_amount' => '700.00',
                    'mdr_ppn_amount' => '77.00',
                    'platform_margin_amount' => '300.00',
                    'platform_admin_amount' => '500.00',
                    'platform_gross_fee' => '800.00',
                    'platform_ppn_amount' => '88.00',
                    'total_fee_amount' => '1665.00',
                    'net_merchant_amount' => '98335.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '725.00',
                ],
            ],
            'qris 85k integer rupiah rounding' => [
                85000,
                'qris',
                [
                    'mdr_amount' => '595.00',
                    'mdr_ppn_amount' => '65.00',
                    'platform_margin_amount' => '255.00',
                    'platform_admin_amount' => '500.00',
                    'platform_gross_fee' => '755.00',
                    'platform_ppn_amount' => '83.00',
                    'total_fee_amount' => '1498.00',
                    'net_merchant_amount' => '83502.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '680.00',
                ],
            ],
            'ewallet 100k 2 percent mdr' => [
                100000,
                'ewallet',
                [
                    'mdr_amount' => '2000.00',
                    'mdr_ppn_amount' => '220.00',
                    'platform_margin_amount' => '300.00',
                    'platform_admin_amount' => '500.00',
                    'platform_gross_fee' => '800.00',
                    'platform_ppn_amount' => '88.00',
                    'total_fee_amount' => '3108.00',
                    'net_merchant_amount' => '96892.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '725.00',
                ],
            ],
            'va 150k fixed mdr' => [
                150000,
                'va',
                [
                    'mdr_amount' => '4000.00',
                    'mdr_ppn_amount' => '440.00',
                    'platform_margin_amount' => '450.00',
                    'platform_admin_amount' => '1000.00',
                    'platform_gross_fee' => '1450.00',
                    'platform_ppn_amount' => '160.00',
                    'total_fee_amount' => '6050.00',
                    'net_merchant_amount' => '143950.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '1375.00',
                ],
            ],
            'card 100k percentage plus fixed mdr' => [
                100000,
                'card',
                [
                    'mdr_amount' => '4900.00',
                    'mdr_ppn_amount' => '539.00',
                    'platform_margin_amount' => '300.00',
                    'platform_admin_amount' => '1000.00',
                    'platform_gross_fee' => '1300.00',
                    'platform_ppn_amount' => '143.00',
                    'total_fee_amount' => '6882.00',
                    'net_merchant_amount' => '93118.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '1225.00',
                ],
            ],
            'va 10k minimum checkout stays positive net' => [
                10000,
                'va',
                [
                    'mdr_amount' => '4000.00',
                    'mdr_ppn_amount' => '440.00',
                    'platform_margin_amount' => '30.00',
                    'platform_admin_amount' => '1000.00',
                    'platform_gross_fee' => '1030.00',
                    'platform_ppn_amount' => '113.00',
                    'total_fee_amount' => '5583.00',
                    'net_merchant_amount' => '4417.00',
                    'estimated_gas_fee' => '75.00',
                    'platform_net_margin' => '955.00',
                ],
            ],
        ];
    }

    /**
     * @param  array<string, string>  $expected
     */
    #[DataProvider('channelFeeVectors')]
    public function test_calculates_exact_channel_fees_and_net_margins(int $amount, string $method, array $expected): void
    {
        $result = $this->calculator->calculate($amount, $method);

        foreach ($expected as $key => $value) {
            $this->assertSame($value, $result[$key], "Mismatch for field {$key}");
        }
    }
}
