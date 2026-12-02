<?php

namespace App\Http\Controllers\Api;

use App\Contracts\BlockchainGateway;
use App\Enums\ReceiptStatus;
use App\Enums\TransactionStatus;
use App\Exceptions\TransactionExpiredException;
use App\Http\Controllers\Controller;
use App\Models\BlockchainReceipt;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PaymentToken;
use App\Models\Product;
use App\Models\Transaction;
use App\Services\AuthService;
use App\Services\BlockchainReceiptService;
use App\Services\IdempotencyChecker;
use App\Services\TokenizationService;
use App\Services\WebhookSimulationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class SandboxController extends Controller
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly TokenizationService $tokenization,
        private readonly BlockchainReceiptService $receiptService,
        private readonly BlockchainGateway $blockchainGateway,
        private readonly IdempotencyChecker $idempotency,
        private readonly WebhookSimulationService $webhookService,
    ) {}

    /**
     * GET /api/v1/sandbox/overview
     * Public landing page metadata & latest Sepolia proof preview for Page 1 (/).
     */
    public function overview(): JsonResponse
    {
        $merchant = $this->authService->resolveSandboxMerchant();

        $latestConfirmed = BlockchainReceipt::query()
            ->where('status', ReceiptStatus::Confirmed)
            ->with(['transaction.paymentToken'])
            ->latest('id')
            ->first();

        $sampleTransaction = $latestConfirmed?->transaction;

        return response()->json([
            'merchant' => [
                'name' => $merchant->name,
                'merchant_code' => $merchant->merchant_code,
                'business_category' => $merchant->business_category,
            ],
            'blockchain' => [
                'network' => (string) config('payment.receipt.network', 'sepolia'),
                'contract_address' => config('payment.receipt.contract_address', '0x26B92A0F7D3d9E97A8A3DDaEa1c2CB6068EbD7aD'),
                'signer_address' => config('payment.receipt.signer_address', '0x9c8d8b3585fEf637A6A151FD76f7a2c3648BB679'),
            ],
            'stats' => [
                'total_settled' => Transaction::where('status', TransactionStatus::Settled)->count(),
                'total_on_chain_confirmed' => BlockchainReceipt::where('status', ReceiptStatus::Confirmed)->count(),
            ],
            'live_preview' => [
                'sample_amount_idr' => $sampleTransaction ? (int) round((float) $sampleTransaction->amount) : 85000,
                'sample_token_preview' => $sampleTransaction?->paymentToken
                    ? substr($sampleTransaction->paymentToken->token, 0, 10).'...'
                    : 'tok_53b4...',
                'sample_block_number' => $latestConfirmed?->block_number ?? 12094415,
                'sample_reference' => $sampleTransaction?->reference,
            ],
        ]);
    }

    /**
     * POST /api/v1/sandbox/checkout
     * Create 1 Order and 1 pending Transaction from either multi-product Page 2 selection or Page 2D custom invoice.
     */
    public function checkout(Request $request): JsonResponse
    {
        $minCheckoutAmount = (int) config('payment.fees.min_checkout_amount_idr', 10000);

        $validated = $request->validate([
            'items' => ['required_without:custom_invoice', 'array', 'min:1'],
            'items.*.product_uuid' => ['required', 'string', 'uuid'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100'],
            'custom_invoice' => ['required_without:items', 'array'],
            'custom_invoice.amount' => ['required_with:custom_invoice', 'numeric', "min:{$minCheckoutAmount}", 'max:1000000000'],
            'custom_invoice.notes' => ['nullable', 'string', 'max:255'],
            'custom_invoice.invoice_number' => ['nullable', 'string', 'max:50'],
            'customer_name' => ['nullable', 'string', 'max:150'],
            'customer_email' => ['nullable', 'email', 'max:190'],
            'customer_phone' => ['nullable', 'string', 'max:30'],
        ]);

        if (! empty($validated['items']) && ! empty($validated['custom_invoice'])) {
            return response()->json([
                'message' => 'Pilih salah satu: items katalog atau custom_invoice, tidak keduanya.',
            ], 422);
        }

        $merchant = $this->authService->resolveSandboxMerchant();
        $customer = $this->resolveGuestCustomer($request, $validated);

        $result = DB::transaction(function () use ($merchant, $customer, $validated, $minCheckoutAmount): array {
            if (! empty($validated['custom_invoice'])) {
                $invoice = $validated['custom_invoice'];
                $requestedNumber = isset($invoice['invoice_number']) ? trim((string) $invoice['invoice_number']) : '';
                $orderNumber = $requestedNumber !== '' ? $requestedNumber : 'INV-'.strtoupper(Str::random(10));

                if ($requestedNumber !== '' && Order::where('merchant_id', $merchant->id)->where('order_number', $orderNumber)->exists()) {
                    return [
                        'error' => response()->json([
                            'message' => 'Nomor referensi / invoice sudah digunakan.',
                            'errors' => [
                                'custom_invoice.invoice_number' => ['Nomor referensi / invoice sudah digunakan.'],
                            ],
                        ], 422),
                    ];
                }

                $amount = number_format((float) $invoice['amount'], 2, '.', '');
                $notes = isset($invoice['notes']) && trim((string) $invoice['notes']) !== ''
                    ? trim((string) $invoice['notes'])
                    : 'Pembayaran Pesanan Kustom — '.$merchant->name;

                $order = Order::create([
                    'uuid' => (string) Str::uuid(),
                    'merchant_id' => $merchant->id,
                    'customer_id' => $customer->id,
                    'order_number' => $orderNumber,
                    'amount' => $amount,
                    'currency' => 'IDR',
                    'notes' => $notes,
                    'is_custom_invoice' => true,
                ]);

                OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => null,
                    'product_name' => $notes,
                    'unit_price' => $amount,
                    'quantity' => 1,
                    'subtotal' => $amount,
                ]);

                $transaction = Transaction::pending($order);

                return ['order' => $order->fresh(['merchant', 'orderItems']), 'transaction' => $transaction];
            }

            $itemsInput = collect($validated['items']);
            $quantitiesByUuid = [];
            foreach ($itemsInput as $item) {
                $uuid = $item['product_uuid'];
                $quantitiesByUuid[$uuid] = ($quantitiesByUuid[$uuid] ?? 0) + (int) $item['quantity'];
            }

            $products = Product::query()
                ->whereIn('uuid', array_keys($quantitiesByUuid))
                ->lockForUpdate()
                ->get()
                ->keyBy('uuid');

            $totalAmount = '0.00';
            $lineEntries = [];

            foreach ($quantitiesByUuid as $uuid => $qty) {
                $product = $products->get($uuid);

                if (! $product || ! $product->is_active) {
                    return [
                        'error' => response()->json([
                            'message' => 'Salah satu produk tidak ditemukan atau tidak aktif.',
                        ], 422),
                    ];
                }

                if ($product->stock < $qty) {
                    return [
                        'error' => response()->json([
                            'message' => "Stok tidak mencukupi untuk produk '{$product->name}'.",
                        ], 422),
                    ];
                }

                $subtotal = bcmul((string) $product->price, (string) $qty, 2);
                $totalAmount = bcadd($totalAmount, $subtotal, 2);
                $lineEntries[] = [
                    'product' => $product,
                    'quantity' => $qty,
                    'subtotal' => $subtotal,
                ];
            }

            if (bccomp($totalAmount, number_format($minCheckoutAmount, 2, '.', ''), 2) < 0) {
                return [
                    'error' => response()->json([
                        'message' => 'Minimum total checkout adalah Rp '.number_format($minCheckoutAmount, 0, ',', '.').'.',
                    ], 422),
                ];
            }

            $order = Order::create([
                'uuid' => (string) Str::uuid(),
                'merchant_id' => $merchant->id,
                'customer_id' => $customer->id,
                'order_number' => 'ORD-'.strtoupper(Str::random(8)),
                'amount' => $totalAmount,
                'currency' => 'IDR',
                'is_custom_invoice' => false,
            ]);

            foreach ($lineEntries as $entry) {
                /** @var Product $product */
                $product = $entry['product'];

                OrderItem::create([
                    'order_id' => $order->id,
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'unit_price' => $product->price,
                    'quantity' => $entry['quantity'],
                    'subtotal' => $entry['subtotal'],
                ]);

                $product->decrement('stock', $entry['quantity']);
            }

            $transaction = Transaction::pending($order);

            return ['order' => $order->fresh(['merchant', 'orderItems']), 'transaction' => $transaction];
        });

        if (isset($result['error'])) {
            return $result['error'];
        }

        /** @var Order $order */
        $order = $result['order'];
        /** @var Transaction $transaction */
        $transaction = $result['transaction'];

        return response()->json([
            'order' => [
                'uuid' => $order->uuid,
                'order_number' => $order->order_number,
                'amount' => (string) $order->amount,
                'amount_idr' => (int) round((float) $order->amount),
                'currency' => $order->currency,
                'notes' => $order->notes,
                'is_custom_invoice' => $order->is_custom_invoice,
                'merchant' => [
                    'uuid' => $order->merchant->uuid,
                    'merchant_code' => $order->merchant->merchant_code,
                    'name' => $order->merchant->name,
                ],
                'items' => $order->orderItems->map(fn (OrderItem $item) => [
                    'product_name' => $item->product_name,
                    'unit_price' => (string) $item->unit_price,
                    'quantity' => $item->quantity,
                    'subtotal' => (string) $item->subtotal,
                ]),
            ],
            'transaction' => [
                'uuid' => $transaction->uuid,
                'reference' => $transaction->reference,
                'amount' => (string) $transaction->amount,
                'amount_idr' => (int) round((float) $transaction->amount),
                'currency' => $transaction->currency,
                'status' => $transaction->status->value,
                'expires_at' => $transaction->expires_at->toIso8601String(),
                'expiry_minutes' => (int) config('payment.transaction_expiry_minutes', 60),
            ],
            'payment_options' => [
                'va_banks' => ['BCA', 'Mandiri', 'BNI', 'BRI'],
                'ewallets' => ['GoPay', 'OVO', 'DANA', 'ShopeePay'],
            ],
        ], 201);
    }

    /**
     * POST /api/v1/sandbox/transactions/{reference}/prepare
     * Generate deterministic mock QRIS / VA / E-Wallet preview data for Page 3B & 3C before payment confirmation.
     */
    public function prepareMethod(Request $request, string $reference): JsonResponse
    {
        $validated = $request->validate([
            'payment_method' => ['required', 'string', 'in:card,qris,va,ewallet'],
            'payment_channel' => ['nullable', 'string', 'max:50'],
        ]);

        $transaction = $this->findTransaction($reference);

        if ($transaction->status === TransactionStatus::Settled) {
            return response()->json(['message' => 'Transaksi sudah dibayar.'], 409);
        }

        if ($transaction->status === TransactionStatus::Expired || $transaction->expires_at->lessThanOrEqualTo(now())) {
            return response()->json(['message' => 'transaction_expired'], 422);
        }

        $method = $validated['payment_method'];
        $channel = $validated['payment_channel'] ?? match ($method) {
            'va' => 'BCA',
            'ewallet' => 'GoPay',
            'qris' => 'QRIS',
            default => 'Visa',
        };

        $seed = hash('sha256', $transaction->reference.'|'.$method.'|'.$channel);

        $preview = match ($method) {
            'qris' => [
                'session_token_preview' => 'tok_qris_'.substr($seed, 0, 8).'...',
                'qr_payload' => sprintf(
                    'PAYMENTKUY:QRIS:%s:%s:%s',
                    $transaction->merchant->merchant_code ?? 'MRC-KKN-0921',
                    $transaction->reference,
                    (int) round((float) $transaction->amount)
                ),
                'merchant_name' => $transaction->merchant->name,
            ],
            'va' => [
                'bank' => $channel,
                'va_number' => $this->deterministicVaNumber($channel, $seed),
                'va_number_formatted' => trim(chunk_split($this->deterministicVaNumber($channel, $seed), 4, ' ')),
                'session_token_preview' => 'tok_va_'.substr($seed, 0, 8).'...',
            ],
            'ewallet' => [
                'provider' => $channel,
                'session_token_preview' => 'tok_ew_'.substr($seed, 0, 8).'...',
            ],
            default => [
                'brand' => $channel,
                'session_token_preview' => 'tok_'.substr($seed, 0, 8).'...',
            ],
        };

        return response()->json([
            'transaction_reference' => $transaction->reference,
            'payment_method' => $method,
            'payment_channel' => $channel,
            'expires_at' => $transaction->expires_at->toIso8601String(),
            'preview' => $preview,
        ]);
    }

    /**
     * POST /api/v1/sandbox/transactions/{reference}/pay
     * Tokenize payment method (with dummy fallback), settle transaction, log simulated webhook, and submit synchronously to Sepolia.
     */
    public function pay(Request $request, string $reference): Response
    {
        $validated = $request->validate([
            'payment_method' => ['required', 'string', 'in:card,qris,va,ewallet'],
            'payment_channel' => ['nullable', 'string', 'max:50'],
            'customer_name' => ['nullable', 'string', 'max:150'],
            'customer_email' => ['nullable', 'email', 'max:190'],
            'payment_token' => ['nullable', 'string'],
            'number' => ['nullable', 'string', 'max:40'],
            'card_number' => ['nullable', 'string', 'max:40'],
            'phone_number' => ['nullable', 'string', 'max:30'],
            'card_expiry' => ['nullable', 'string', 'max:15'],
            'expires_at' => ['nullable', 'string', 'max:30'],
            'cvv' => ['nullable', 'string', 'max:10'],
            'gateway_ref' => ['nullable', 'string', 'max:100'],
        ]);

        $transaction = $this->findTransaction($reference);
        $idempotencyKey = $request->header('Idempotency-Key');

        $process = function () use ($transaction, $validated): JsonResponse {
            $trx = Transaction::query()
                ->whereKey($transaction->getKey())
                ->with(['order.merchant', 'order.customer', 'order.orderItems', 'blockchainReceipt'])
                ->firstOrFail();

            if ($trx->status === TransactionStatus::Settled) {
                return response()->json(['message' => 'Transaksi sudah dibayar (settled).'], 409);
            }

            if ($trx->status === TransactionStatus::Expired) {
                return response()->json(['message' => 'transaction_expired'], 422);
            }

            // Update buyer metadata when supplied on Page 3; keep dummy defaults otherwise
            $customer = $trx->order->customer;
            $customerName = isset($validated['customer_name']) && trim((string) $validated['customer_name']) !== ''
                ? trim((string) $validated['customer_name'])
                : null;
            $customerEmail = isset($validated['customer_email']) && trim((string) $validated['customer_email']) !== ''
                ? Str::lower(trim((string) $validated['customer_email']))
                : null;

            if ($customerEmail !== null) {
                $customer = Customer::updateOrCreate(
                    ['email' => $customerEmail],
                    [
                        'uuid' => (string) Str::uuid(),
                        'name' => $customerName ?? $customer->name ?? 'Guest Customer',
                    ]
                );
                if ($trx->order->customer_id !== $customer->id) {
                    $trx->order->forceFill(['customer_id' => $customer->id])->save();
                }
            } elseif ($customerName !== null && $customer->email === 'guest@sandbox.paymentkuy.test') {
                $customer->forceFill(['name' => $customerName])->save();
            }

            $method = $validated['payment_method'];
            $channel = $validated['payment_channel'] ?? match ($method) {
                'va' => 'BCA',
                'ewallet' => 'GoPay',
                'qris' => 'QRIS',
                default => 'Visa',
            };

            if (! empty($validated['payment_token'])) {
                $token = PaymentToken::where('token', $validated['payment_token'])
                    ->whereNull('revoked_at')
                    ->first();

                if (! $token) {
                    return response()->json(['message' => 'Payment token tidak valid atau telah dicabut.'], 422);
                }
            } else {
                $token = $this->createTokenForMethod($customer, $trx, $method, $channel, $validated);
            }

            try {
                $trx->settle(
                    token: $token,
                    gatewayRef: $validated['gateway_ref'] ?? null,
                    paymentMethod: $method,
                    paymentChannel: $channel,
                );
            } catch (TransactionExpiredException) {
                return response()->json(['message' => 'transaction_expired'], 422);
            }

            $trx->refresh()->load(['order.merchant', 'order.customer', 'order.orderItems', 'paymentToken', 'blockchainReceipt', 'feeBreakdown']);

            $receipt = $trx->blockchainReceipt;
            $fee = $trx->feeBreakdown;
            $anchored = false;

            if ($receipt) {
                if (! app()->runningUnitTests() && function_exists('set_time_limit')) {
                    @set_time_limit(120);
                }

                $anchored = $this->receiptService->processReceipt($receipt, $this->blockchainGateway);
                $receipt->refresh();
            }

            // Simulate webhook notification log when transaction settles
            $this->webhookService->dispatchSimulated($trx->merchant, 'transaction.settled', [
                'transaction_reference' => $trx->reference,
                'order_number' => $trx->order->order_number,
                'amount' => (string) $trx->amount,
                'gross_amount' => (string) $trx->amount,
                'total_fee' => $fee ? (string) $fee->total_fee_amount : '0.00',
                'net_merchant_amount' => $fee ? (string) $fee->net_merchant_amount : (string) $trx->amount,
                'fee_breakdown' => $fee ? [
                    'mdr_amount' => (string) $fee->mdr_amount,
                    'mdr_ppn_amount' => (string) $fee->mdr_ppn_amount,
                    'platform_fee_amount' => (string) $fee->platform_gross_fee,
                    'platform_ppn_amount' => (string) $fee->platform_ppn_amount,
                ] : null,
                'currency' => $trx->currency,
                'payment_method' => $trx->payment_method,
                'payment_channel' => $trx->payment_channel,
                'payment_token' => $trx->paymentToken?->token,
                'sepolia_tx_hash' => $receipt?->tx_hash,
                'sepolia_block_number' => $receipt?->block_number,
            ]);

            return response()->json($this->formatConfirmationPayload($trx, $anchored));
        };

        if ($idempotencyKey) {
            // Strip CVV before passing payload to IdempotencyChecker hash
            $idempotencyPayload = array_diff_key($validated, ['cvv' => true]);

            return $this->idempotency->handle(
                merchant: $transaction->merchant,
                key: $idempotencyKey,
                endpoint: "/api/v1/sandbox/transactions/{$transaction->reference}/pay",
                payload: $idempotencyPayload,
                process: $process,
            );
        }

        return $process();
    }

    /**
     * GET /api/v1/sandbox/transactions/{reference}
     * Fetch live transaction & Sepolia receipt confirmation status (for Page 4 polling or refresh).
     */
    public function showTransaction(string $reference): JsonResponse
    {
        $trx = $this->findTransaction($reference);
        $anchored = $trx->blockchainReceipt?->status === ReceiptStatus::Confirmed;

        return response()->json($this->formatConfirmationPayload($trx, $anchored));
    }

    /**
     * POST /api/v1/sandbox/transactions/{reference}/anchor
     * Retry anchoring a settled transaction to Sepolia if initial sync call timed out.
     */
    public function anchorTransaction(string $reference): JsonResponse
    {
        $trx = $this->findTransaction($reference);

        if ($trx->status !== TransactionStatus::Settled || ! $trx->blockchainReceipt) {
            return response()->json([
                'message' => 'Hanya transaksi berstatus settled yang dapat di-anchor ke Sepolia.',
            ], 422);
        }

        if (! app()->runningUnitTests() && function_exists('set_time_limit')) {
            @set_time_limit(120);
        }

        $anchored = $this->receiptService->processReceipt($trx->blockchainReceipt, $this->blockchainGateway);
        $trx->refresh()->load(['order.merchant', 'order.customer', 'order.orderItems', 'paymentToken', 'blockchainReceipt']);

        return response()->json($this->formatConfirmationPayload($trx, $anchored));
    }

    /**
     * @param  array<string, mixed>  $validated
     */
    private function resolveGuestCustomer(Request $request, array $validated): Customer
    {
        $email = isset($validated['customer_email']) && trim((string) $validated['customer_email']) !== ''
            ? Str::lower(trim((string) $validated['customer_email']))
            : null;
        $name = isset($validated['customer_name']) && trim((string) $validated['customer_name']) !== ''
            ? trim((string) $validated['customer_name'])
            : 'Guest Customer';

        if ($email !== null) {
            return Customer::firstOrCreate(
                ['email' => $email],
                [
                    'uuid' => (string) Str::uuid(),
                    'name' => $name,
                    'phone' => $validated['customer_phone'] ?? null,
                ]
            );
        }

        $authCustomer = $request->user('sanctum')?->customer;
        if ($authCustomer) {
            return $authCustomer;
        }

        return Customer::firstOrCreate(
            ['email' => 'guest@sandbox.paymentkuy.test'],
            [
                'uuid' => (string) Str::uuid(),
                'name' => $name,
                'phone' => $validated['customer_phone'] ?? '081200000000',
            ]
        );
    }

    /**
     * @param  array<string, mixed>  $validated
     */
    private function createTokenForMethod(
        Customer $customer,
        Transaction $trx,
        string $method,
        string $channel,
        array $validated,
    ): PaymentToken {
        $seed = hash('sha256', $trx->reference.'|'.$method.'|'.$channel);

        return match ($method) {
            'qris' => $this->tokenization->tokenize($customer, [
                'token_type' => 'qris',
                'brand' => 'QRIS',
                'account_ref' => 'QRIS-'.substr($seed, 0, 12),
            ]),
            'va' => $this->tokenization->tokenize($customer, [
                'token_type' => 'bank_account',
                'brand' => $channel,
                'number' => $this->deterministicVaNumber($channel, $seed),
                'account_ref' => trim(chunk_split($this->deterministicVaNumber($channel, $seed), 4, ' ')),
            ]),
            'ewallet' => $this->tokenization->tokenize($customer, [
                'token_type' => 'ewallet',
                'brand' => $channel,
                'number' => $validated['phone_number'] ?? $validated['number'] ?? '081234567890',
            ]),
            default => $this->tokenization->tokenize($customer, [
                'token_type' => 'card',
                'brand' => $channel,
                'number' => $validated['card_number'] ?? $validated['number'] ?? '4111111111114242',
                'expires_at' => $validated['card_expiry'] ?? $validated['expires_at'] ?? '12/28',
            ]),
        };
    }

    private function deterministicVaNumber(string $bank, string $seed): string
    {
        $prefix = match (strtoupper($bank)) {
            'MANDIRI' => '88908',
            'BNI' => '8810',
            'BRI' => '8826',
            default => '8801',
        };

        $digits = preg_replace('/\D+/', '', $seed).'0123456789012345';

        return $prefix.substr($digits, 0, 16 - strlen($prefix));
    }

    private function findTransaction(string $referenceOrUuid): Transaction
    {
        return Transaction::query()
            ->where(fn ($query) => $query->where('reference', $referenceOrUuid)->orWhere('uuid', $referenceOrUuid))
            ->with(['order.merchant', 'order.customer', 'order.orderItems', 'paymentToken', 'blockchainReceipt'])
            ->firstOrFail();
    }

    /**
     * Format Page 4 response payload cleanly.
     *
     * @return array<string, mixed>
     */
    private function formatConfirmationPayload(Transaction $trx, bool $anchored): array
    {
        $receipt = $trx->blockchainReceipt;
        $tokenPreview = $trx->paymentToken
            ? substr($trx->paymentToken->token, 0, 12).'...'
            : null;

        $methodLabel = match ($trx->payment_method) {
            'qris' => 'QRIS Instan',
            'va' => 'Virtual Account '.($trx->payment_channel ?? 'BCA'),
            'ewallet' => 'E-Wallet '.($trx->payment_channel ?? 'GoPay'),
            default => 'Kartu Kredit/Debit',
        };

        return [
            'success' => true,
            'uuid' => $trx->uuid,
            'reference' => $trx->reference,
            'order_uuid' => $trx->order->uuid,
            'order_number' => $trx->order->order_number,
            'merchant_name' => $trx->order->merchant->name,
            'customer_name' => $trx->order->customer->name,
            'customer_email' => $trx->order->customer->email,
            'amount' => (string) $trx->amount,
            'amount_idr' => (int) round((float) $trx->amount),
            'currency' => $trx->currency,
            'status' => $trx->status->value,
            'status_label' => strtoupper($trx->status->value),
            'payment_method' => $trx->payment_method,
            'payment_channel' => $trx->payment_channel,
            'payment_method_label' => $tokenPreview ? "{$methodLabel} ({$tokenPreview})" : $methodLabel,
            'payment_token' => $trx->paymentToken ? [
                'token' => $trx->paymentToken->token,
                'token_type' => $trx->paymentToken->token_type,
                'brand' => $trx->paymentToken->brand,
                'last4' => $trx->paymentToken->last4,
                'account_ref' => $trx->paymentToken->account_ref,
            ] : null,
            'gateway_ref' => $trx->gateway_ref,
            'paid_at' => $trx->paid_at?->toIso8601String(),
            'expires_at' => $trx->expires_at?->toIso8601String(),
            'verify_reference' => $trx->reference,
            'blockchain' => $receipt ? [
                'anchored' => $anchored || $receipt->status === ReceiptStatus::Confirmed,
                'status' => $receipt->status->value,
                'network' => $receipt->network,
                'contract_address' => $receipt->contract_address ?? config('payment.receipt.contract_address'),
                'contract_order_id' => $receipt->contract_order_id,
                'receipt_hash' => $receipt->receipt_hash,
                'tx_hash' => $receipt->tx_hash,
                'block_number' => $receipt->block_number,
                'gas_used' => $receipt->gas_used,
                'gas_fee' => $receipt->gas_fee,
                'confirmed_at' => $receipt->confirmed_at?->toIso8601String(),
                'last_error' => $receipt->last_error,
                'etherscan_url' => $receipt->tx_hash ? "https://sepolia.etherscan.io/tx/{$receipt->tx_hash}" : null,
            ] : null,
        ];
    }
}
