<?php

namespace App\DTOs;

readonly class ReceiptResult
{
    public function __construct(
        public string $txHash,
        public int $blockNumber,
        public string $status = 'confirmed',
        public ?int $gasUsed = null,
        public ?string $gasFee = null,
    ) {}
}
