const API = '/api/v1';
const app = document.querySelector('#app');

const state = {
    token: localStorage.getItem('paymentkuy_token') || '',
    role: localStorage.getItem('paymentkuy_role') || 'customer',
    displayName: localStorage.getItem('paymentkuy_display_name') || 'Guest Checkout',
    route: location.pathname,
    cart: JSON.parse(localStorage.getItem('paymentkuy_cart') || '[]'),
    products: [],
    customerTransactions: JSON.parse(localStorage.getItem('paymentkuy_customer_transactions') || '[]'),
    merchant: null,
    checkout: null,
    checkoutTimer: null,
    paymentDeadline: null,
};

const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
}[character]));

const money = (value) => new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
}).format(Number(value || 0));

const date = (value) => {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '—';
    return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
};

const initials = (name = 'PaymentKuy') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'PK';

const demoProductImages = {
    'Kopi Arabika Gayo 250g': '/images/products/kopi-arabika-gayo-250g.png',
    'Cangkir Keramik Handmade': '/images/products/cangkir-keramik-handmade.png',
    'Keripik Tempe Artisan': '/images/products/keripik-tempe-artisan.png',
    'Drip Bag Coffee Box': '/images/products/drip-bag-coffee-box.png',
    'Sepatu Kulit Lokal': '/images/products/sepatu-kulit-lokal.png',
    'Syal Batik Tulis': '/images/products/syal-batik-tulis.png',
    'Tas Rotan Handmade': '/images/products/tas-rotan-handmade.png',
    'Kemeja Tenun Etnik': '/images/products/kemeja-tenun-etnik.png',
};

const productImageUrl = (product) => demoProductImages[product.name] || product.image_url || '';
const tokenHeaders = () => state.token ? { Authorization: `Bearer ${state.token}` } : {};

async function api(path, options = {}) {
    const headers = { Accept: 'application/json', ...tokenHeaders(), ...options.headers };
    if (options.body && !(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(options.body);
    }
    const response = await fetch(`${API}${path}`, { ...options, headers });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = payload.message || Object.values(payload.errors || {}).flat()[0] || 'Terjadi kendala. Silakan coba lagi.';
        const err = new Error(message);
        err.status = response.status;
        err.errors = payload.errors || {};
        throw err;
    }
    return payload;
}

function setSession(token, role, displayName) {
    state.token = token || '';
    state.role = role || 'customer';
    state.displayName = displayName || (state.role === 'merchant' ? 'Merchant Sandbox' : 'Guest Checkout');
    if (state.token) {
        localStorage.setItem('paymentkuy_token', state.token);
    } else {
        localStorage.removeItem('paymentkuy_token');
    }
    localStorage.setItem('paymentkuy_role', state.role);
    localStorage.setItem('paymentkuy_display_name', state.displayName);
}

function go(path) {
    history.pushState({}, '', path);
    state.route = path;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function notify(message, type = 'success') {
    const host = document.querySelector('#toast-host');
    if (!host) return;
    host.innerHTML = `<div class="toast toast-${type}">${esc(message)}</div>`;
    window.setTimeout(() => { if (host) host.innerHTML = ''; }, 3800);
}

function icon(name, size = 20) {
    const paths = {
        home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
        grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
        receipt: '<path d="M4 3h16v18l-3-2-3 2-3-2-3 2-4-2z"/><path d="M8 8h8M8 12h8M8 16h4"/>',
        shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
        wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h.01"/><path d="M6 5V3h12v2"/>',
        box: '<path d="m12 3 9 5-9 5-9-5z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
        brush: '<path d="m14 4 6 6-9.5 9.5a3.5 3.5 0 0 1-5-5L15 5"/><path d="m13 5 6 6"/>',
        camera: '<path d="M14 5h-4L8 8H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-4z"/><circle cx="12" cy="14" r="3"/>',
        gavel: '<path d="m14 5 5 5M11 8l5-5 5 5-5 5M3 21l9-9M7 17l-3-3M12 22h10"/>',
        layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
        arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
        check: '<path d="m5 12 4 4L19 6"/>',
        lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
        menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        minus: '<path d="M5 12h14"/>',
        external: '<path d="M14 3h7v7m0-7-9 9"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
        copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
        key: '<circle cx="8" cy="15" r="4"/><path d="m10.85 12.15 8.15-8.15 3 3-2 2 2 2-3 3-2-2-3.32 3.32"/>',
        eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        webhook: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.5 6.6-4M8.7 13.5l6.6 4"/>',
        coffee: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3M10 2v3M14 2v3"/>',
        tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5"/>',
        store: '<path d="M3 9l2-5h14l2 5"/><path d="M3 9v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9"/><path d="M9 21V13h6v8"/>',
        qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2"/>',
        flask: '<path d="M10 2v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V2"/><path d="M8.5 2h7"/><path d="M7 15h10"/>',
        refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
    };
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
}

function buildQrSvg(payload = '') {
    const size = 25;
    const grid = Array.from({ length: size }, () => Array(size).fill(false));

    const drawFinder = (ox, oy) => {
        for (let r = 0; r < 7; r += 1) {
            for (let c = 0; c < 7; c += 1) {
                const border = r === 0 || r === 6 || c === 0 || c === 6;
                const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
                grid[oy + r][ox + c] = border || inner;
            }
        }
    };

    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    for (let i = 8; i < size - 8; i += 1) {
        grid[6][i] = i % 2 === 0;
        grid[i][6] = i % 2 === 0;
    }

    let hash = 2166136261;
    for (let i = 0; i < payload.length; i += 1) {
        hash ^= payload.charCodeAt(i);
        hash = Math.imul(hash, 16777619) >>> 0;
    }

    const isReserved = (r, c) =>
        (r < 8 && c < 8)
        || (r < 8 && c >= size - 8)
        || (r >= size - 8 && c < 8)
        || r === 6
        || c === 6;

    let stateBits = hash || 0x9e3779b9;
    for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
            if (isReserved(r, c)) continue;
            stateBits = (Math.imul(stateBits ^ (r * 31 + c), 1664525) + 1013904223) >>> 0;
            grid[r][c] = (stateBits & 1) === 1;
        }
    }

    const rects = [];
    for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
            if (grid[r][c]) {
                rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" rx="0.15"/>`);
            }
        }
    }

    return `<svg class="customer-live-qr" viewBox="0 0 ${size + 4} ${size + 4}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QRIS Simulasi Pembayaran"><rect width="${size + 4}" height="${size + 4}" fill="#ffffff" rx="2"/><g fill="#10384c">${rects.join('')}</g></svg>`;
}

function brand() {
    return `<a class="brand" href="/" data-route="/"><span class="brand-mark">P</span><span>Payment<span class="brand-light">Kuy</span></span></a>`;
}

function publicHeader(active = '') {
    const isMerchant = state.role === 'merchant' && Boolean(state.token);
    const links = isMerchant
        ? [
            ['/', 'Solusi UMKM'],
            ['/verify', 'Verifikasi Audit'],
            ['/merchant/dashboard', 'Portal Merchant'],
        ]
        : [
            ['/', 'Solusi UMKM'],
            ['/sandbox-demo', 'Simulasi Checkout'],
            ['/verify', 'Verifikasi Audit'],
        ];

    return `
        <header class="landing-header">
            <div class="landing-header-inner">
                <a class="landing-brand" href="/" data-route="/">
                    <span class="landing-brand-mark">${icon('shield', 20)}</span>
                    <b>PaymentKuy</b>
                </a>
                <nav aria-label="Navigasi utama">
                    ${links.map(([url, label]) => `<a class="${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}
                </nav>
                <div class="landing-login">
                    <span class="role-pill-toggle ${isMerchant ? 'is-merchant' : 'is-customer'}">
                        ${icon(isMerchant ? 'store' : 'user', 15)}
                        <span>${isMerchant ? 'Role: Merchant' : 'Role: Customer'}</span>
                    </span>
                    ${isMerchant
        ? `<a class="button landing-merchant" href="/merchant/dashboard" data-route="/merchant/dashboard">Dashboard Merchant</a><button type="button" class="button landing-customer" data-action="logout">Mode Customer</button>`
        : `<a class="button landing-merchant" href="/merchant/login" data-route="/merchant/login">Masuk Merchant</a>`}
                </div>
            </div>
        </header>
    `;
}

function footer() {
    return `<footer class="landing-footer"><span>PaymentKuy © ${new Date().getFullYear()} • Infrastruktur Payment Facilitator &amp; Audit On-Chain</span><b>Kepatuhan UU PDP &amp; UU P2SK</b></footer>`;
}

function shell(content, active = '') {
    return `${publicHeader(active)}<main>${content}</main>${footer()}<div id="toast-host" aria-live="polite"></div>`;
}

function customerShell(content, active = '/sandbox-demo') {
    const isMerchant = state.role === 'merchant' && Boolean(state.token);
    const nav = [
        ['/', 'Solusi UMKM'],
        ['/sandbox-demo', 'Simulasi Checkout'],
        ['/verify', 'Verifikasi Audit'],
    ];
    if (isMerchant) {
        nav.push(['/merchant/dashboard', 'Portal Merchant']);
    }
    return `
        <div class="customer-app">
            <header class="merchant-dashboard-header customer-dashboard-header">
                <a class="landing-brand" href="/" data-route="/">
                    <span class="landing-brand-mark">${icon('shield', 20)}</span>
                    <b>PaymentKuy</b>
                </a>
                <nav class="merchant-dashboard-nav">
                    ${nav.map(([url, label]) => `<a class="${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}
                </nav>
                <div class="merchant-header-actions">
                    <a class="button button-outline button-small" href="/customer/dashboard" data-route="/customer/dashboard">${icon('receipt', 15)} Riwayat (${state.customerTransactions.length})</a>
                    ${isMerchant
        ? `<a class="merchant-account-chip" href="/merchant/dashboard" data-route="/merchant/dashboard">${icon('store', 15)} <span>Portal Merchant</span></a><button type="button" class="merchant-logout" data-action="logout">${icon('user', 15)} Mode Customer</button>`
        : `<span class="merchant-account-chip">${icon('user', 15)} <span>Role: Customer</span></span><a class="button landing-merchant button-small" href="/merchant/login" data-route="/merchant/login">Masuk Merchant</a>`}
                </div>
            </header>
            ${content}
            <div id="toast-host" aria-live="polite"></div>
        </div>
    `;
}

function statusBadge(status = 'pending') {
    const map = {
        settled: ['SETTLED', 'good'],
        confirmed: ['CONFIRMED', 'good'],
        pending: ['PENDING', 'pending'],
        submitted: ['SUBMITTED', 'pending'],
        expired: ['EXPIRED', 'muted'],
        failed: ['FAILED', 'danger'],
    };
    const [label, color] = map[String(status).toLowerCase()] || [status, 'muted'];
    return `<span class="badge badge-${color}"><i></i>${esc(label)}</span>`;
}

function emptyState(title, description, action = '') {
    return `<div class="empty-state"><span class="empty-icon">${icon('receipt', 24)}</span><h3>${esc(title)}</h3><p>${esc(description)}</p>${action}</div>`;
}

function landingPage(overview = null) {
    const preview = overview?.live_preview || {};
    const sampleAmount = money(preview.sample_amount_idr || 85000);
    const sampleToken = preview.sample_token_preview || 'tok_53b4...';
    const sampleBlock = preview.sample_block_number || 12094415;
    const sampleRef = preview.sample_reference || '';
    const sectors = [
        ['coffee', 'F&B • Kedai', 'Kuliner', 'Terima pembayaran QRIS instan di meja kasir maupun pemesanan online dengan bukti settlement otomatis.'],
        ['tag', 'Lokal • Artisan', 'Fashion & Kriya', 'Dukung transaksi kartu, e-wallet, dan Virtual Account untuk butik batik, kerajinan keramik, dan jenama lokal.'],
        ['brush', 'Agensi • Studio', 'Jasa Kreatif', 'Kirim tagihan proyek dan terima pelunasan klien korporat dengan jejak audit digital yang terverifikasi publik.'],
        ['store', 'Toko • Grosir', 'Retail', 'Rekonsiliasi harian otomatis untuk toko modern dan jaringan ritel UMKM dengan webhook real-time.'],
    ];

    return `
        ${publicHeader('/')}
        <main class="landing-page">
            <section class="landing-hero">
                <div class="landing-hero-inner">
                    <div class="landing-hero-copy">
                        <span class="landing-kicker">${icon('shield', 16)} Payment Facilitator Berbasis Audit On-Chain • Ethereum Sepolia</span>
                        <h1>Terima Pembayaran Digital untuk Semua Jenis UMKM dengan Bukti Anti-Manipulasi</h1>
                        <p>Satu integrasi API untuk QRIS, Virtual Account, dan Kartu. Dilengkapi tokenisasi privasi UU PDP dan pencatatan bukti otomatis ke Ethereum Sepolia.</p>
                        <div class="landing-hero-actions">
                            ${(state.role === 'merchant' && Boolean(state.token))
        ? `<a class="button landing-merchant" href="/merchant/dashboard" data-route="/merchant/dashboard">${icon('store', 16)} Buka Dashboard Merchant</a><a class="button landing-customer" href="/verify" data-route="/verify">${icon('shield', 16)} Verifikasi Audit Publik</a>`
        : `<a class="button landing-merchant" href="/sandbox-demo" data-route="/sandbox-demo">${icon('arrow', 16)} Coba Simulasi Checkout</a><a class="button landing-customer" href="/merchant/login" data-route="/merchant/login">${icon('store', 16)} Masuk / Daftar Merchant</a>`}
                        </div>
                    </div>
                    <article class="proof-flow">
                        <div class="proof-flow-heading">
                            <h2>${icon('receipt', 21)} Alur Bukti Transaksi Real-Time</h2>
                            <span class="valid-chip">${icon('check', 13)} VALID</span>
                        </div>
                        <div class="proof-flow-row">
                            <span class="proof-flow-icon">${icon('qr', 21)}</span>
                            <div><b>1. Kanal Pembayaran Terpadu</b><small>QRIS, Virtual Account, Kartu</small></div>
                            <strong>${esc(sampleAmount)}</strong>
                        </div>
                        <div class="proof-flow-row">
                            <span class="proof-flow-icon">${icon('lock', 21)}</span>
                            <div><b>2. Tokenisasi Privasi UU PDP</b><small>Data sensitif disamarkan otomatis</small></div>
                            <strong class="proof-token">${esc(sampleToken)}</strong>
                        </div>
                        <div class="proof-flow-row proof-flow-chain">
                            <span class="proof-flow-icon">${icon('box', 21)}</span>
                            <div><b>3. Anchoring Ethereum Sepolia</b><small>Hash SHA-256 &amp; Keccak-256</small></div>
                            <strong>#${esc(sampleBlock)}</strong>
                        </div>
                        ${sampleRef ? `<div class="proof-flow-cta"><a href="/verify/${encodeURIComponent(sampleRef)}" data-route="/verify/${encodeURIComponent(sampleRef)}">Lihat bukti terbaru (${esc(sampleRef)}) ${icon('arrow', 14)}</a></div>` : ''}
                    </article>
                </div>
            </section>
            <section class="sector-section">
                <div class="sector-heading">
                    <h2>Dirancang untuk Berbagai Sektor UMKM Indonesia</h2>
                    <span>4 Sektor Utama Terintegrasi</span>
                </div>
                <div class="sector-grid">
                    ${sectors.map(([ico, label, title, description]) => `
                        <article class="sector-card">
                            <div class="sector-card-top"><span>${icon(ico, 20)}</span><small>${esc(label)}</small></div>
                            <h3>${esc(title)}</h3>
                            <p>${esc(description)}</p>
                        </article>
                    `).join('')}
                </div>
            </section>
        </main>
        ${footer()}
        <div id="toast-host" aria-live="polite"></div>
    `;
}

function authPage(mode = 'login') {
    const register = mode === 'register';
    const fields = register
        ? `
            <label>Nama Usaha / Toko<input name="business_name" required placeholder="Kopi &amp; Kriya Nusantara"></label>
            <label>Kategori Usaha
                <select name="business_category" required>
                    <option value="Kopi & Kuliner">Kopi &amp; Kuliner</option>
                    <option value="Fashion & Kriya">Fashion &amp; Kriya</option>
                    <option value="Jasa & Digital">Jasa &amp; Digital</option>
                </select>
            </label>
            <label>Email Bisnis<input type="email" name="email" required placeholder="pemilik@kopikriya.id"></label>
            <label>Nomor Rekening Pencairan / Settlement</label>
            <div class="merchant-bank-fields">
                <select name="bank_name" aria-label="Nama bank"><option>BCA</option><option>Mandiri</option><option>BNI</option><option>BRI</option></select>
                <input name="bank_account_number" required inputmode="numeric" placeholder="5420881920" aria-label="Nomor rekening">
            </div>
            <small class="merchant-form-hint">Dana hasil transaksi akan dicairkan ke rekening terverifikasi ini.</small>
            <div class="merchant-privacy-note">${icon('shield', 19)}<span>Data usaha Anda dilindungi enkripsi sesuai UU PDP dan langsung terhubung ke mode Sandbox Ethereum Sepolia.</span></div>
        `
        : `
            <label>Email Bisnis<input type="email" name="email" value="pemilik@kopikriya.id" placeholder="pemilik@kopikriya.id"></label>
            <label class="merchant-password-label"><span>Kata Sandi</span><a href="#forgot" data-action="forgot-password">Lupa Kata Sandi?</a></label>
            <div class="merchant-password-field">
                <span>${icon('lock', 18)}</span>
                <input type="password" name="password" value="sandbox-demo" placeholder="Masukkan kata sandi">
                <button type="button" data-action="toggle-password" aria-label="Tampilkan kata sandi">${icon('eye', 18)}</button>
            </div>
        `;

    return `
        <main class="merchant-auth-screen">
            <header class="merchant-auth-header">
                <a class="landing-brand" href="/" data-route="/"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a>
                <a href="${register ? '/merchant/login' : '/'}" data-route="${register ? '/merchant/login' : '/'}">${register ? '← Sudah Punya Akun? Masuk' : '← Kembali ke Beranda'}</a>
            </header>
            <section class="merchant-auth-card ${register ? 'is-register' : ''}">
                <span class="privacy-pill">${register ? 'Aktivasi Sandbox Instan' : 'Portal UMKM & API (Mockup)'}</span>
                <h1>${register ? 'Daftar Akun Merchant UMKM Baru' : 'Masuk ke Portal Merchant'}</h1>
                <p class="merchant-auth-description">${register ? 'Lengkapi profil usaha Anda untuk langsung mendapatkan API Key Sandbox dan dashboard settlement.' : 'Kelola transaksi, kredensial API, dan pencairan dana usaha Anda. (Mode mock: isi email apa saja untuk masuk.)'}</p>
                <form id="merchant-auth-form" class="merchant-auth-form">
                    ${fields}
                    <button class="button landing-merchant full-width" type="submit">${register ? `${icon('key', 18)} Buat Akun &amp; Dapatkan API Key` : 'Masuk ke Dashboard'}</button>
                </form>
                ${!register ? '<div class="merchant-auth-bottom"><span>Belum memiliki akun merchant PaymentKuy?</span><a href="/merchant/register" data-route="/merchant/register">Daftar Akun UMKM Baru</a></div>' : ''}
            </section>
            <footer class="merchant-auth-footer">PaymentKuy © ${new Date().getFullYear()} • ${register ? 'Onboarding Merchant UMKM' : 'Keamanan Akses Berbasis Role & Patuh UU PDP'}</footer>
            <div id="toast-host" aria-live="polite"></div>
        </main>
    `;
}

function dashboardShell(active, title, subtitle, body, merchantName) {
    const nav = [
        ['/merchant/dashboard', 'Merchant API'],
        ['/merchant/products', 'Produk Katalog'],
        ['/merchant/settlement', 'Settlement & Pencairan'],
        ['/merchant/audit', 'Verifikasi Audit'],
    ];
    const secondaryHeading = ['/merchant/products', '/merchant/transactions'].includes(active)
        ? `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div></div>`
        : '';

    return `
        <div class="dashboard-layout">
            <header class="merchant-dashboard-header">
                <a class="landing-brand" href="/" data-route="/">
                    <span class="landing-brand-mark">${icon('shield', 20)}</span>
                    <b>PaymentKuy</b>
                </a>
                <nav class="merchant-dashboard-nav">
                    ${nav.map(([url, label]) => `<a class="${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}
                </nav>
                <div class="merchant-header-actions">
                    <span class="merchant-account-chip" title="${esc(merchantName || 'Merchant')}">${icon('store', 15)} <span>${esc(merchantName || 'Merchant')}</span></span>
                    <button type="button" class="merchant-logout" data-action="logout">${icon('user', 15)} Mode Customer</button>
                </div>
            </header>
            <main class="dashboard-content">${secondaryHeading}${body}</main>
            <div id="toast-host" aria-live="polite"></div>
        </div>
    `;
}

async function requireMerchant() {
    if (!state.token || state.role !== 'merchant') {
        notify('Halaman Portal Merchant hanya dapat diakses oleh role Merchant.', 'error');
        go('/merchant/login');
        return null;
    }
    try {
        const data = await api('/merchant/profile');
        state.merchant = data;
        return data;
    } catch (error) {
        if (error.status === 401 || error.status === 403 || /unauthenticated|unauthorized|forbidden|merchant/i.test(error.message)) {
            setSession('', 'customer', 'Guest Checkout');
            notify('Silakan masuk sebagai Merchant terlebih dahulu untuk mengakses halaman ini.', 'error');
            go('/merchant/login');
            return null;
        }
        throw error;
    }
}

async function merchantDashboard() {
    const data = await requireMerchant();
    if (!data) return;
    const stats = data.stats || {};
    const merchantName = data.merchant?.name || 'Kopi & Kriya Nusantara';
    const credentials = data.credentials || {};
    const recent = data.recent_transactions || [];
    const rows = recent.slice(0, 5).map((row) => `
        <tr>
            <td class="mono-text">${esc(row.reference || '—')}</td>
            <td>${esc(row.buyer_name || 'Guest Customer')} • ${esc(row.item_summary || 'Pesanan PaymentKuy')}</td>
            <td>${esc(row.payment_method_label || '—')}</td>
            <td>
                <b>${money(row.net_merchant_amount_idr ?? row.amount_idr ?? row.amount)}</b>
                <small class="fee-subtext">${Number(row.fee_amount_idr || 0) > 0 ? `Bruto ${money(row.amount_idr)} • Fee −${money(row.fee_amount_idr)}` : 'Transaksi legacy (tanpa potongan)'}</small>
            </td>
            <td>${statusBadge(row.status)}</td>
            <td><a class="merchant-audit-button" href="/merchant/audit?ref=${encodeURIComponent(row.reference || '')}" data-route="/merchant/audit?ref=${encodeURIComponent(row.reference || '')}">${icon('shield', 14)} Verifikasi Audit</a></td>
        </tr>
    `).join('');

    const body = `
        <div class="merchant-dashboard-heading">
            <div>
                <h1>PaymentKuy Merchant Portal — ${esc(merchantName)}</h1>
                <p>Kelola kunci integrasi API, pantau net settlement transaksi UMKM, dan verifikasi bukti on-chain.</p>
            </div>
            <span class="merchant-sandbox-badge">${icon('flask', 15)} Mode Sandbox Aktif</span>
        </div>
        <section class="merchant-metrics">
            <article><div>Pendapatan Bersih (Net) ${icon('wallet', 20)}</div><strong>${money(stats.net_volume_idr ?? stats.gross_volume_idr)}</strong><small>Bruto ${money(stats.gross_volume_idr)} • Potongan ${money(stats.total_fees_idr || 0)}</small></article>
            <article><div>Transaksi Berhasil ${icon('check', 20)}</div><strong>${Number(stats.settled_count || 0)} Transaksi</strong><small>Tingkat keberhasilan settlement ${Number(stats.settlement_success_rate || 0).toLocaleString('id-ID')}%</small></article>
            <article><div>Bukti On-Chain ${icon('box', 20)}</div><strong>${Number(stats.receipts_confirmed || 0)} Bukti</strong><small>${Number(stats.on_chain_coverage_percent || 0)}% ter-anchor ke Ethereum Sepolia</small></article>
        </section>
        <section class="merchant-credentials">
            <div class="merchant-credentials-heading">
                <h2>${icon('grid', 22)} Kredensial API &amp; Webhook Merchant</h2>
                <div class="credential-meta-actions">
                    <span>Merchant ID: ${esc(credentials.merchant_id || data.merchant?.merchant_code || '—')}</span>
                    <button type="button" class="button button-outline button-small" data-action="rotate-api-key">${icon('refresh', 14)} Rotate Server Key</button>
                </div>
            </div>
            <div class="credential-grid">
                <div><span>Merchant Server Key</span><code>${esc(credentials.server_key || data.merchant?.api_key_hint || '—')}</code><button type="button" data-action="copy" data-copy="${esc(credentials.server_key || '')}" aria-label="Salin Merchant Server Key">${icon('copy', 17)}</button></div>
                <div><span>Snap Client Key</span><code>${esc(credentials.snap_client_key || '—')}</code><button type="button" data-action="copy" data-copy="${esc(credentials.snap_client_key || '')}" aria-label="Salin Snap Client Key">${icon('copy', 17)}</button></div>
                <div><span>URL Webhook</span><code>${esc(credentials.webhook_url || '—')}</code><button type="button" data-action="copy" data-copy="${esc(credentials.webhook_url || '')}" aria-label="Salin URL Webhook">${icon('copy', 17)}</button></div>
            </div>
        </section>
        <section class="merchant-transactions">
            <div class="merchant-transactions-heading">
                <h2>Riwayat Transaksi Terakhir</h2>
                <a href="/merchant/transactions" data-route="/merchant/transactions">Lihat semua transaksi →</a>
            </div>
            <div class="table-wrap">
                <table>
                    <thead><tr><th>ID Transaksi</th><th>Pembeli &amp; Produk</th><th>Metode</th><th>Net Merchant</th><th>Status</th><th>Audit On-Chain</th></tr></thead>
                    <tbody>${rows || '<tr><td colspan="6"><div class="merchant-empty">Belum ada transaksi tercatat. Transaksi terbaru akan muncul di sini.</div></td></tr>'}</tbody>
                </table>
            </div>
        </section>
    `;
    app.innerHTML = dashboardShell('/merchant/dashboard', 'Merchant API', '', body, merchantName);
}

function transactionsTable(rows = [], withAction = true) {
    if (!rows.length) return emptyState('Belum ada transaksi', 'Transaksi terbaru akan muncul di sini setelah customer melakukan pembayaran.');
    return `<div class="table-wrap"><table><thead><tr><th>TRANSAKSI</th><th>PEMBELI / PESANAN</th><th>METODE</th><th>NET MERCHANT</th><th>STATUS</th><th>TANGGAL</th>${withAction ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((row) => `<tr><td><b class="mono-text">${esc(row.reference || row.order_number || '—')}</b><small>${esc(row.order_number || '')}</small></td><td><b>${esc(row.buyer_name || row.customer?.name || 'Guest Customer')}</b><small>${esc(row.item_summary || row.order?.notes || 'Pesanan PaymentKuy')}</small></td><td>${esc(row.payment_method_label || '—')}</td><td><b>${money(row.net_merchant_amount_idr ?? row.amount_idr ?? row.amount)}</b><small>${Number(row.fee_amount_idr || 0) > 0 ? `Bruto ${money(row.amount_idr)} • Fee −${money(row.fee_amount_idr)}` : 'Legacy (Rp 0 fee)'}</small></td><td>${statusBadge(row.status)}</td><td>${date(row.paid_at || row.created_at)}</td>${withAction ? `<td><a class="table-action" href="/verify/${encodeURIComponent(row.verify_reference || row.reference || '')}" data-route="/verify/${encodeURIComponent(row.verify_reference || row.reference || '')}">Verifikasi</a></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}

async function merchantTransactions() {
    const data = await requireMerchant();
    if (!data) return;
    const result = await api('/merchant/transactions?per_page=20');
    const body = `<section class="dashboard-panel"><div class="panel-heading"><div><h2>Semua transaksi</h2><p>Riwayat transaksi pembayaran toko.</p></div><label class="search-field">${icon('search', 16)}<input id="transaction-filter" placeholder="Cari referensi"></label></div>${transactionsTable(result.data || [], true)}</section>`;
    app.innerHTML = dashboardShell('/merchant/transactions', 'Transaksi', 'Seluruh pembayaran tercatat di sini.', body, data.merchant?.name);
}

function productCard(product) {
    const imageUrl = productImageUrl(product);
    const visual = imageUrl
        ? `<img src="${esc(imageUrl)}" alt="${esc(product.name)}" loading="lazy">`
        : `<div class="product-placeholder ${esc(product.category || 'kuliner')}">${icon('box', 28)}</div>`;
    return `<article class="product-card"><div class="product-image">${visual}<span class="product-stock">${Number(product.stock || 0)} stok</span></div><div class="product-card-content"><small>${esc(product.store_label || product.merchant?.name || 'PaymentKuy UMKM')}</small><h3>${esc(product.name)}</h3><p>${esc(product.description || 'Produk pilihan dari usaha lokal Indonesia.')}</p><div class="product-card-bottom"><strong>${money(product.price_idr || product.price)}</strong><button type="button" class="button button-soft button-small" data-action="edit-product" data-id="${esc(product.uuid)}">Kelola</button></div></div></article>`;
}

async function merchantProducts() {
    const data = await requireMerchant();
    if (!data) return;
    const result = await api('/merchant/products');
    const cards = result.products?.length
        ? `<div class="product-grid merchant-product-grid">${result.products.map((product) => productCard(product)).join('')}</div>`
        : emptyState('Katalogmu masih kosong', 'Tambahkan produk pertama untuk mulai menjual.', '<button class="button button-primary" data-action="show-product-form">Tambah produk</button>');
    const body = `<section class="dashboard-panel"><div class="panel-heading"><div><h2>Produk toko</h2><p>Kelola katalog yang terlihat pada simulasi checkout.</p></div><button type="button" class="button button-primary button-small" data-action="show-product-form">${icon('plus', 15)} Tambah produk</button></div><div id="product-form-host"></div>${cards}</section>`;
    app.innerHTML = dashboardShell('/merchant/products', 'Katalog produk', 'Kelola produk dan stok yang tersedia di katalog.', body, data.merchant?.name);
}

function productForm(product = {}) {
    return `<form id="product-form" class="product-edit-form"><div class="panel-heading"><div><h3>${product.uuid ? 'Ubah informasi produk' : 'Tambah produk baru'}</h3><p>Informasi produk langsung tampil pada katalog simulasi.</p></div><button type="button" class="icon-button" data-action="hide-product-form">×</button></div><input type="hidden" name="uuid" value="${esc(product.uuid || '')}"><div class="form-grid"><label>Nama produk<input name="name" required value="${esc(product.name || '')}" placeholder="Contoh: Kopi Susu Gula Aren"></label><label>SKU<input name="sku" required value="${esc(product.sku || '')}" ${product.uuid ? 'disabled' : ''} placeholder="KOPI-001"></label><label>Harga (IDR)<input name="price" type="number" required min="1000" value="${esc(product.price || '')}" placeholder="35000"></label><label>Stok<input name="stock" type="number" min="0" value="${esc(product.stock ?? 20)}"></label><label>Kategori<select name="category"><option value="kuliner" ${product.category === 'kuliner' ? 'selected' : ''}>Kopi &amp; Kuliner</option><option value="fashion" ${product.category === 'fashion' ? 'selected' : ''}>Fashion &amp; Kriya</option><option value="jasa" ${product.category === 'jasa' ? 'selected' : ''}>Jasa &amp; Digital</option></select></label><label>URL gambar<input name="image_url" value="${esc(product.image_url || '')}" placeholder="https://..."></label><label class="span-two">Deskripsi<textarea name="description" rows="2" placeholder="Ceritakan produkmu">${esc(product.description || '')}</textarea></label></div><div class="form-actions"><button type="button" class="button button-outline" data-action="hide-product-form">Batal</button><button class="button button-primary" type="submit">Simpan produk</button></div></form>`;
}

async function merchantSettlement() {
    const data = await requireMerchant();
    if (!data) return;
    const result = await api('/merchant/settlement');
    const balance = result.balance || {};
    const bank = result.bank || {};
    const webhook = result.webhook || {};
    const settlements = result.settlements || [];
    const webhookLogs = result.webhook_logs || [];

    const settlementRows = settlements.map((item) => `
        <tr>
            <td class="mono-text">${esc(item.reference)}</td>
            <td>${esc(item.bank_name)} • ${esc(item.bank_account_number)}</td>
            <td><b>${money(item.amount_idr || item.amount)}</b></td>
            <td>${statusBadge(item.status)}</td>
            <td>${date(item.disbursed_at)}</td>
        </tr>
    `).join('');

    const webhookRows = webhookLogs.map((log) => {
        const dataPayload = log.payload?.data || {};
        const feeLine = dataPayload.net_merchant_amount !== undefined
            ? `<small class="fee-subtext">Bruto ${money(dataPayload.gross_amount || dataPayload.amount)} • Potongan −${money(dataPayload.total_fee || 0)} → Net ${money(dataPayload.net_merchant_amount)}</small>`
            : '';

        return `
            <tr>
                <td><code>${esc(log.event_type)}</code>${feeLine}</td>
                <td class="mono-text">${esc(log.endpoint_url)}</td>
                <td><span class="badge badge-good"><i></i>HTTP ${esc(log.response_code)} · ${esc(log.status)}</span></td>
                <td>${date(log.delivered_at)}</td>
            </tr>
        `;
    }).join('');

    const body = `
        <div class="merchant-page-heading">
            <div><h1>Pencairan Dana &amp; Pengaturan Toko — ${esc(data.merchant?.name || 'Merchant')}</h1></div>
            <span class="merchant-sandbox-badge">${icon('flask', 15)} Mode Sandbox Aktif</span>
        </div>
        <div class="settlement-design-grid">
            <section class="settlement-design-card">
                <div class="settlement-design-card-heading">
                    <h2>${icon('wallet', 21)} Saldo Siap Cair (Net Settlement)</h2>
                    <span class="merchant-status-pill">Terverifikasi</span>
                </div>
                <div class="settlement-balance-box">
                    <div>
                        <span>Total Saldo Bersih Tersedia</span>
                        <strong>${money(balance.available_balance_idr)}</strong>
                    </div>
                    <button type="button" class="button landing-merchant" data-action="disburse" ${Number(balance.available_balance_idr || 0) < 1000 ? 'disabled' : ''}>Cairkan Dana Sekarang</button>
                </div>
                <div class="merchant-bank-summary settlement-fee-summary">
                    <div><span>Total Penjualan Bruto (Settled)</span><b>${money(balance.gross_volume_idr ?? balance.gross_volume)}</b></div>
                    <div><span>Pass-Through MDR Kanal &amp; PPN 11%</span><b>− ${money(balance.mdr_and_ppn_idr || 0)}</b></div>
                    <div><span>Biaya Layanan PaymentKuy &amp; PPN 11%</span><b>− ${money(balance.platform_fee_and_ppn_idr || 0)}</b></div>
                    <div><span>Total Hak Bersih Merchant (Net)</span><b>${money(balance.net_volume_idr ?? balance.available_balance_idr)}</b></div>
                </div>
                <h3>Rekening Bank UMKM &amp; Jadwal Transfer</h3>
                <div class="merchant-bank-summary">
                    <div><span>Bank &amp; Nomor Rekening</span><b>${esc(bank.bank_name || '—')} &nbsp;•&nbsp; ${esc(bank.bank_account_number || 'Belum diatur')}</b></div>
                    <div><span>Nama Pemilik Rekening</span><b>${esc(bank.bank_account_holder || data.merchant?.name || '—')}</b></div>
                    <div><span>Jadwal Transfer Otomatis</span><b>${esc(bank.settlement_schedule || 'Otomatis Harian • 17:00 WIB')}</b></div>
                </div>
            </section>
            <section class="settlement-design-card webhook-design-card">
                <div class="settlement-design-card-heading"><h2>${icon('webhook', 21)} Pengaturan Webhook Notifikasi</h2></div>
                <form id="webhook-form" class="merchant-webhook-form">
                    <label>Endpoint URL Webhook<input type="url" name="webhook_url" required value="${esc(webhook.webhook_url || '')}" placeholder="https://api.kopikriya.id/webhooks/paymentkuy"></label>
                    <div class="merchant-webhook-events">
                        <span class="merchant-field-label">Event Notifikasi Aktif</span>
                        ${(webhook.supported_events || []).map((event) => `
                            <label class="merchant-webhook-event">
                                <input type="checkbox" name="events" value="${esc(event.key)}" ${(webhook.events || []).includes(event.key) ? 'checked' : ''}>
                                <span><b>${esc(event.key)}</b><small>${esc(event.description)}</small></span>
                                <i>${icon('check', 13)}</i>
                            </label>
                        `).join('')}
                    </div>
                    <button class="button landing-merchant full-width" type="submit">Simpan Pengaturan Webhook</button>
                </form>
            </section>
        </div>
        <div class="settlement-logs-grid">
            <section class="dashboard-panel">
                <div class="panel-heading"><div><h2>Riwayat Pencairan Dana</h2><p>Catatan settlement yang diteruskan ke rekening UMKM.</p></div></div>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>Referensi</th><th>Rekening Tujuan</th><th>Nominal</th><th>Status</th><th>Waktu Cair</th></tr></thead>
                        <tbody>${settlementRows || '<tr><td colspan="5"><div class="merchant-empty">Belum ada pencairan dana. Klik "Cairkan Dana Sekarang" untuk simulasi.</div></td></tr>'}</tbody>
                    </table>
                </div>
            </section>
            <section class="dashboard-panel">
                <div class="panel-heading"><div><h2>Log Pengiriman Webhook (Simulasi)</h2><p>Event webhook HMAC SHA-256 yang terekam saat transaksi settled atau dana dicairkan.</p></div></div>
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>Event</th><th>Endpoint URL</th><th>Status Pengiriman</th><th>Waktu</th></tr></thead>
                        <tbody>${webhookRows || '<tr><td colspan="4"><div class="merchant-empty">Belum ada log webhook tersimulasi.</div></td></tr>'}</tbody>
                    </table>
                </div>
            </section>
        </div>
    `;
    app.innerHTML = dashboardShell('/merchant/settlement', 'Settlement & Pencairan', '', body, data.merchant?.name);
}

async function merchantAudit() {
    const profile = await requireMerchant();
    if (!profile) return;
    const rows = profile.recent_transactions || [];
    const requestedReference = new URLSearchParams(location.search).get('ref') || rows[0]?.reference || '';
    let audit = null;
    let auditError = '';
    if (requestedReference) {
        try { audit = await api(`/verify/${encodeURIComponent(requestedReference)}`); }
        catch (error) { auditError = error.message; }
    }
    const blocks = (audit?.audit_blocks || []).map((block) => `<article class="hash-audit-card ${block.is_valid ? '' : 'is-tampered'}"><div class="hash-audit-title"><code>${esc(block.event_type)}</code><span class="${block.is_valid ? 'audit-valid' : 'audit-pending'}">${esc(block.status_badge || 'PENDING')}</span></div><div class="hash-audit-detail"><span>Waktu Pencatatan</span><code>${date(block.recorded_at)}</code></div><div class="hash-audit-detail hash-detail-stack"><span>${esc(block.prev_hash_label || 'Previous Hash')}</span><code>${esc(block.prev_hash || '—')}</code></div><div class="hash-audit-detail hash-detail-stack"><span>Current SHA-256 Hash</span><code>${esc(block.current_hash || '—')}</code></div></article>`).join('');
    const chain = audit?.blockchain;
    const tamperHtml = (audit?.tamper_reasons || []).length
        ? `<ul class="tamper-reasons-list">${audit.tamper_reasons.map((reason) => `<li>${esc(reason)}</li>`).join('')}</ul>`
        : '';

    const body = `
        <div class="merchant-page-heading">
            <div>
                <h1>Verifikasi Audit Transaksi Toko</h1>
                <p>Periksa integritas rantai hash SHA-256 dan bukti pencatatan Smart Contract Ethereum Sepolia untuk transaksi atau order toko Anda.</p>
            </div>
            <span class="merchant-sandbox-badge">${icon('flask', 15)} Mode Sandbox Aktif</span>
        </div>
        <form class="merchant-audit-search" id="merchant-audit-search">
            <span>${icon('search', 22)}</span>
            <input name="reference" value="${esc(requestedReference)}" placeholder="Masukkan No. Transaksi (TRX-...) atau Order ID (ORD-...)" aria-label="ID transaksi atau order untuk diverifikasi">
            <button class="button landing-merchant" type="submit">${icon('shield', 16)} Verifikasi Transaksi</button>
        </form>
        ${audit ? `
            <section class="audit-integrity-banner ${audit.overall_valid ? 'valid' : 'invalid'}">
                <span>${icon(audit.overall_valid ? 'check' : 'shield', 24)}</span>
                <div>
                    <b>${esc(audit.banner_title || 'Status Verifikasi Audit')}</b>
                    <p>${audit.overall_valid ? 'Seluruh rantai hash SHA-256 dan nominal item/order cocok dengan receipt permanen di Sepolia.' : 'Audit menemukan ketidaksesuaian atau bukti belum terkonfirmasi di Sepolia.'}</p>
                    ${tamperHtml}
                </div>
                <code>${esc(audit.connected_blocks || `${audit.valid_blocks_count}/${audit.total_blocks_count}`)} Blok Terhubung</code>
            </section>
            <section class="merchant-hash-section">
                <h2>Rantai Hash SHA-256 (Audit Trail)</h2>
                <div class="hash-chain-grid">${blocks || '<div class="merchant-empty">Belum ada catatan audit untuk transaksi ini.</div>'}</div>
            </section>
            <section class="merchant-chain-card">
                <div class="merchant-chain-heading">
                    <span>${icon('box', 24)}</span>
                    <div><h2>Smart Contract Ethereum Sepolia</h2><p>Bukti kriptografi permanen yang tidak dapat diubah oleh pihak mana pun</p></div>
                    <a class="button landing-customer" href="/verify/detail/${encodeURIComponent(audit.summary?.transaction_reference || requestedReference)}" data-route="/verify/detail/${encodeURIComponent(audit.summary?.transaction_reference || requestedReference)}">Inspeksi Payload JSON ${icon('external', 15)}</a>
                </div>
                <div class="merchant-chain-meta">
                    <div><span>Alamat Kontrak</span><code>${esc(chain?.contract_address || '—')}</code></div>
                    <div><span>Keccak-256 Receipt Hash</span><code>${esc(chain?.receipt_hash || 'Menunggu receipt blockchain')}</code></div>
                    <div><span>Nomor Blok</span><code>${esc(chain?.block_number ? `#${chain.block_number}` : '—')}</code></div>
                </div>
            </section>
        ` : `<div class="merchant-audit-feedback ${auditError ? 'error' : ''}">${esc(auditError || 'Masukkan ID transaksi atau order untuk memeriksa bukti audit.')}</div>`}
    `;
    app.innerHTML = dashboardShell('/merchant/audit', 'Verifikasi Audit', '', body, profile.merchant?.name);
}

async function verifyDetailPage(reference, fromMerchant = false) {
    if (fromMerchant) {
        const profile = await requireMerchant();
        if (!profile) return;
    }
    const result = await api(`/verify/${encodeURIComponent(reference)}`);
    const payload = result.detail_payload || {};
    const blockchain = result.blockchain || {};
    const payloadJson = JSON.stringify(payload, null, 2);
    const backUrl = fromMerchant ? `/merchant/audit?ref=${encodeURIComponent(reference)}` : `/verify/${encodeURIComponent(reference)}`;
    const backLabel = fromMerchant ? '← Kembali ke Verifikasi Audit Merchant' : '← Kembali ke Portal Verifikasi Audit (/verify)';

    app.innerHTML = `
        ${publicHeader('/verify')}
        <main class="merchant-payload-screen">
            <a class="payload-back-link" href="${backUrl}" data-route="${backUrl}">${esc(backLabel)}</a>
            <header class="payload-page-heading">
                <div><h1>Inspeksi Payload Kriptografi &amp; Sepolia Etherscan</h1></div>
                <span class="payload-confirmed ${result.overall_valid ? '' : 'is-warning'}">
                    ${icon(result.overall_valid ? 'check' : 'shield', 17)}
                    ${result.overall_valid ? 'CONFIRMED • Finalized on Sepolia' : esc(result.verdict || 'PERLU DITINJAU')}
                </span>
            </header>
            <div class="payload-inspection-grid">
                <section class="payload-json-card">
                    <div class="payload-json-heading">
                        <h2>{ } Payload Kriptografis Terverifikasi (JSON)</h2>
                        <button type="button" data-action="copy" data-copy="${esc(payloadJson)}">${icon('copy', 16)} Salin JSON</button>
                    </div>
                    <pre>${esc(payloadJson)}</pre>
                </section>
                <section class="payload-chain-detail">
                    <h2>Rincian Transaksi Ethereum Sepolia</h2>
                    <div class="payload-chain-info">
                        <div><span>Jaringan</span><b>${esc(blockchain.network || 'Ethereum Sepolia Testnet')}</b></div>
                        <div><span>Nomor Blok</span><b>${esc(blockchain.block_number ? `#${blockchain.block_number}` : (payload.sepolia_block ? `#${payload.sepolia_block}` : '—'))}</b></div>
                        <div><span>Gas Used</span><b>${blockchain.gas_used ? `${Number(blockchain.gas_used).toLocaleString('id-ID')} units` : '—'}</b></div>
                        <div><span>Gas Fee</span><b>${blockchain.gas_fee ? `${esc(blockchain.gas_fee)} SepoliaETH` : '—'}</b></div>
                        <div class="payload-tx-hash"><span>Transaction Hash (Sepolia)</span><code>${esc(blockchain.tx_hash || 'Belum tersedia')}</code></div>
                    </div>
                    ${blockchain.etherscan_url ? `<a class="button landing-merchant full-width" href="${esc(blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Buka di Sepolia Etherscan ${icon('external', 16)}</a>` : ''}
                </section>
            </div>
        </main>
        ${footer()}
        <div id="toast-host" aria-live="polite"></div>
    `;
}

function saveCart() {
    localStorage.setItem('paymentkuy_cart', JSON.stringify(state.cart));
}

function cartSummary() {
    const distinctCount = state.cart.length;
    const totalQuantity = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = state.cart.reduce((sum, item) => sum + Number(item.product.price_idr || item.product.price) * item.quantity, 0);
    return { distinctCount, totalQuantity, totalAmount };
}

function rememberCustomerTransaction(reference) {
    state.customerTransactions = [...new Set([...state.customerTransactions, reference])].slice(-12);
    localStorage.setItem('paymentkuy_customer_transactions', JSON.stringify(state.customerTransactions));
}

function generateDefaultInvoiceCode() {
    const dateStamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `INV-UMKM-${dateStamp}-${suffix}`;
}

function updateInvoiceSummary() {
    const amount = document.querySelector('#invoice-amount');
    const reference = document.querySelector('#invoice-reference');
    const amountLabel = document.querySelector('#invoice-summary-amount');
    const referenceLabel = document.querySelector('#invoice-summary-reference');
    if (amountLabel && amount) {
        amountLabel.textContent = money(Number(String(amount.value).replace(/\D/g, '')));
    }
    if (referenceLabel && reference) {
        referenceLabel.textContent = reference.value || 'Custom Invoice';
    }
}

function requireCustomerRole() {
    if (state.role === 'merchant' && Boolean(state.token)) {
        notify('Simulasi Checkout hanya tersedia untuk role Customer. Klik "Mode Customer" terlebih dahulu.', 'error');
        go('/merchant/dashboard');
        return false;
    }
    return true;
}

async function catalogPage(category = 'kuliner') {
    if (!requireCustomerRole()) return;
    const normalizedCategory = ['kuliner', 'fashion', 'jasa', 'invoice'].includes(category) ? category : 'kuliner';
    const categories = [
        ['kuliner', 'Kopi & Kuliner'],
        ['fashion', 'Fashion & Kriya'],
        ['jasa', 'Jasa & Digital'],
        ['invoice', 'Input Nominal Bebas'],
    ];
    const tabs = categories.map(([key, label]) => `<a class="${normalizedCategory === key ? 'active' : ''}" href="/sandbox-demo?category=${key}" data-category="${key}">${label}</a>`).join('');

    if (normalizedCategory === 'invoice') {
        const invoiceRef = generateDefaultInvoiceCode();
        const body = `
            <div class="customer-catalog-notice">${icon('flask', 18)} Mode Simulasi Kasir Instan — Ketik nominal tagihan bebas untuk menguji alur pembayaran Custom Invoice tanpa login pembeli.</div>
            <main class="dashboard-content customer-dashboard-content">
                <div class="customer-catalog-heading">
                    <h1>Sandbox Simulasi Checkout Multi-UMKM</h1>
                    <p>Input Nominal Bebas / Custom Invoice — Buat tagihan cepat tanpa katalog.</p>
                </div>
                <nav class="customer-category-tabs">${tabs}</nav>
                <div class="invoice-workspace">
                    <section class="dashboard-panel">
                        <h2>${icon('receipt', 22)} Kasir Instan &amp; Custom Invoice</h2>
                        <form id="invoice-form" class="customer-invoice-form">
                            <label>Nominal Tagihan (Rupiah)
                                <div class="invoice-amount-field"><span>Rp</span><input id="invoice-amount" name="amount" type="text" inputmode="numeric" required value="150.000"></div>
                                <small class="merchant-form-hint">Minimum tagihan Rp 10.000 agar mendukung semua metode bayar (termasuk VA &amp; Kartu).</small>
                            </label>
                            <div class="invoice-presets">Nominal Cepat: ${[50000, 100000, 150000, 500000].map((amount) => `<button type="button" class="${amount === 150000 ? 'active' : ''}" data-action="invoice-preset" data-amount="${amount}">${money(amount)}</button>`).join('')}</div>
                            <label>Catatan Pembayaran<input id="invoice-notes" name="notes" value="Pembayaran Pesanan Kustom — Kopi &amp; Kriya Nusantara"></label>
                            <label>Nomor Referensi / Invoice (Opsional)<input id="invoice-reference" name="invoice_number" value="${invoiceRef}"><small id="invoice-ref-error" class="field-error-text"></small></label>
                            <button class="button landing-merchant full-width" type="submit">Buat Tagihan &amp; Lanjut Bayar ${icon('arrow', 16)}</button>
                        </form>
                    </section>
                    <aside class="dashboard-panel">
                        <h2>Ringkasan Tagihan Instan</h2>
                        <div class="invoice-summary-box">
                            <span>Merchant</span><b>Kopi &amp; Kriya Nusantara</b>
                            <span>Referensi</span><b id="invoice-summary-reference">${invoiceRef}</b>
                            <div class="invoice-summary-total"><span>Total Tagihan</span><strong id="invoice-summary-amount">${money(150000)}</strong></div>
                        </div>
                        <p>Pembeli dapat membayar langsung menggunakan Kartu Kredit/Debit, QRIS Instan, Virtual Account, maupun E-Wallet tanpa registrasi akun.</p>
                    </aside>
                </div>
            </main>
        `;
        app.innerHTML = customerShell(body, '/sandbox-demo');
        return;
    }

    const data = await api(`/products?category=${encodeURIComponent(normalizedCategory)}`);
    state.products = data.products || [];

    const cards = state.products.map((product) => {
        const entry = state.cart.find((item) => item.uuid === product.uuid);
        const qty = entry ? entry.quantity : 0;

        if (product.category === 'jasa') {
            const serviceIcons = {
                'Jasa Desain Logo UMKM': 'brush',
                'Paket Foto Produk Katalog': 'camera',
                'Konsultasi Pajak & Legalitas': 'gavel',
                'Pembuatan Website Toko': 'layout',
            };
            const serviceIcon = serviceIcons[product.name] || product.icon || 'grid';
            return `
                <article class="customer-product-card customer-service-card ${qty > 0 ? 'is-selected' : ''}">
                    <div class="service-product-top">
                        <span class="service-product-icon">${icon(serviceIcon, 28)}</span>
                        ${qty > 0 ? `<span class="service-selected-pill">✓ Dipilih (${qty})</span>` : ''}
                    </div>
                    <small>${esc(product.store_label || product.merchant?.name || 'UMKM Lokal')}</small>
                    <h2>${esc(product.name)}</h2>
                    <p>${esc(product.description || 'Layanan profesional untuk mendukung usaha lokal.')}</p>
                    <strong>${money(product.price_idr || product.price)}</strong>
                    ${qty > 0
                        ? `<div class="card-qty-bar"><button type="button" data-action="catalog-qty" data-id="${esc(product.uuid)}" data-delta="-1" aria-label="Kurangi jumlah">${icon('minus', 15)}</button><span>${qty} dipilih</span><button type="button" data-action="catalog-qty" data-id="${esc(product.uuid)}" data-delta="1" aria-label="Tambah jumlah">${icon('plus', 15)}</button></div>`
                        : `<button type="button" class="button landing-merchant full-width" data-action="add-to-order" data-id="${esc(product.uuid)}">Beli Sekarang</button>`}
                </article>
            `;
        }

        const imageUrl = productImageUrl(product);
        const visual = imageUrl
            ? `<img src="${esc(imageUrl)}" alt="${esc(product.name)}" loading="lazy">`
            : `<div class="customer-product-placeholder">${icon('box', 36)}</div>`;

        return `
            <article class="customer-product-card ${qty > 0 ? 'is-selected' : ''}">
                <div class="customer-product-image">
                    ${visual}
                    ${qty > 0 ? `<span class="selected-pill">✓ Dipilih (${qty})</span>` : ''}
                </div>
                <small>${esc(product.store_label || product.merchant?.name || 'UMKM Lokal')}</small>
                <h2>${esc(product.name)}</h2>
                <strong>${money(product.price_idr || product.price)}</strong>
                ${qty > 0
                    ? `<div class="card-qty-bar"><button type="button" data-action="catalog-qty" data-id="${esc(product.uuid)}" data-delta="-1" aria-label="Kurangi jumlah">${icon('minus', 15)}</button><span>${qty} dipilih</span><button type="button" data-action="catalog-qty" data-id="${esc(product.uuid)}" data-delta="1" aria-label="Tambah jumlah">${icon('plus', 15)}</button></div>`
                    : `<button type="button" class="button landing-merchant full-width" data-action="add-to-order" data-id="${esc(product.uuid)}">Beli Sekarang</button>`}
            </article>
        `;
    }).join('');

    const { distinctCount, totalQuantity, totalAmount } = cartSummary();
    const bottomBar = distinctCount > 0
        ? `
            <div class="customer-payment-bar">
                <div>
                    ${icon('wallet', 22)}
                    <b>${distinctCount} Produk (${totalQuantity} item) dipilih • Total: ${money(totalAmount)}</b>
                </div>
                <div class="payment-bar-actions">
                    <button type="button" class="button button-outline" data-action="clear-cart">Reset</button>
                    <button type="button" class="button landing-merchant" data-action="checkout-selected">Lanjut ke Pembayaran ${icon('arrow', 17)}</button>
                </div>
            </div>
        `
        : '';

    const body = `
        <div class="customer-catalog-notice">${icon('flask', 18)} Mode Simulasi Payment Facilitator — Pilih satu atau beberapa produk UMKM di bawah untuk menguji pembayaran tanpa login pembeli.</div>
        <main class="dashboard-content customer-dashboard-content">
            <div class="customer-catalog-heading">
                <h1>Sandbox Simulasi Checkout Multi-UMKM</h1>
                <p>Klik Beli Sekarang untuk memilih produk (bisa lebih dari satu produk lintas kategori menjadi 1 Order ID), lalu lanjut ke pembayaran dan cek audit Sepolia.</p>
            </div>
            <nav class="customer-category-tabs">${tabs}</nav>
            <section class="customer-product-grid">${cards || emptyState('Produk belum tersedia', 'Coba kategori lainnya.')}</section>
        </main>
        ${bottomBar}
    `;
    app.innerHTML = customerShell(body, '/sandbox-demo');
}

async function customerDashboard() {
    if (!requireCustomerRole()) return;
    const refs = state.customerTransactions.slice(-8).reverse();
    const transactions = (await Promise.all(refs.map(async (reference) => {
        try { return await api(`/sandbox/transactions/${encodeURIComponent(reference)}`); } catch { return null; }
    }))).filter(Boolean);
    const settled = transactions.filter((item) => item.status === 'settled');
    const total = settled.reduce((sum, item) => sum + Number(item.amount_idr || item.amount || 0), 0);
    const rows = transactions.map((item) => `<tr><td class="mono-text">${esc(item.reference)}</td><td>${esc(item.merchant_name || 'Kopi & Kriya Nusantara')}</td><td>${esc(item.payment_method_label || '—')}</td><td>${money(item.amount_idr || item.amount)}</td><td>${statusBadge(item.status)}</td><td><a class="button button-soft button-small" href="/verify/${encodeURIComponent(item.verify_reference || item.reference)}" data-route="/verify/${encodeURIComponent(item.verify_reference || item.reference)}">Verifikasi Audit</a></td></tr>`).join('');

    const body = `
        <main class="dashboard-content customer-dashboard-content">
            <div class="merchant-dashboard-heading">
                <div><h1>Riwayat Simulasi Pembeli</h1><p>Daftar transaksi sandbox yang dibuat dari browser ini beserta status bukti on-chain.</p></div>
                <span class="merchant-sandbox-badge">${icon('user', 15)} Guest Checkout Session</span>
            </div>
            <section class="merchant-metrics customer-metrics">
                <article><div>Total Transaksi Saya ${icon('receipt', 20)}</div><strong>${transactions.length} Transaksi</strong><small>Tercatat di sesi sandbox ini</small></article>
                <article><div>Total Belanja Simulasi ${icon('wallet', 20)}</div><strong>${money(total)}</strong><small>Dari transaksi berstatus settled</small></article>
                <article><div>Bukti Audit On-Chain ${icon('check', 20)}</div><strong>${settled.length} Bukti</strong><small>Dapat diverifikasi di portal /verify</small></article>
            </section>
            <section id="transactions" class="customer-history">
                <div class="merchant-transactions-heading"><h2>Riwayat Transaksi Sandbox</h2><a href="/sandbox-demo" data-route="/sandbox-demo">Buat Simulasi Baru →</a></div>
                <div class="table-wrap"><table><thead><tr><th>ID Transaksi</th><th>Merchant</th><th>Metode Bayar</th><th>Nominal</th><th>Status</th><th>Audit Publik</th></tr></thead><tbody>${rows || '<tr><td colspan="6"><div class="merchant-empty">Transaksi Anda akan tampil di sini setelah checkout di /sandbox-demo.</div></td></tr>'}</tbody></table></div>
            </section>
        </main>
    `;
    app.innerHTML = customerShell(body, '/sandbox-demo');
}

function formatCountdown(deadlineMs) {
    const secondsLeft = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function startPaymentCountdown(deadlineMs) {
    if (state.checkoutTimer) {
        window.clearInterval(state.checkoutTimer);
    }
    const countdown = document.querySelector('#payment-countdown');
    if (!countdown || !deadlineMs) return;

    const update = () => {
        const secondsLeft = Math.max(0, Math.floor((deadlineMs - Date.now()) / 1000));
        countdown.textContent = formatCountdown(deadlineMs);
        countdown.classList.toggle('expired', secondsLeft === 0);
        document.querySelectorAll('.payment-submit').forEach((button) => {
            if (!button.dataset.busy) {
                button.disabled = secondsLeft === 0;
            }
        });
    };

    update();
    state.checkoutTimer = window.setInterval(update, 1000);
}

async function checkoutPage(reference) {
    const transaction = await api(`/sandbox/transactions/${encodeURIComponent(reference)}`);
    if (transaction.status === 'settled') {
        go(`/receipt/${encodeURIComponent(transaction.reference)}`);
        return;
    }

    const methods = [
        ['card', 'Kartu Kredit/Debit'],
        ['qris', 'QRIS Instan'],
        ['va', 'Virtual Account'],
        ['ewallet', 'E-Wallet'],
    ];
    state.checkout = transaction;
    state.paymentDeadline = transaction.expires_at
        ? new Date(transaction.expires_at).getTime()
        : Date.now() + (60 * 60 * 1000);

    const initialClock = formatCountdown(state.paymentDeadline);

    const body = `
        <section class="payment-modal">
            <header class="payment-order-header">
                <div><span>Order ID</span><b class="mono-text">${esc(transaction.order_number || reference)}</b></div>
                <div class="payment-order-total">
                    <div class="payment-countdown-wrap"><span id="payment-countdown">${initialClock}</span></div>
                    <div><span>Total Pembayaran</span><b>${money(transaction.amount_idr || transaction.amount)}</b></div>
                </div>
            </header>
            <main class="payment-content">
                <div id="payment-profile"></div>
                <label class="payment-method-label">Metode Pembayaran</label>
                <div class="payment-method-tabs">
                    ${methods.map(([key, label]) => `<button type="button" class="payment-tab ${key === 'card' ? 'active' : ''}" data-action="select-method" data-method="${key}" aria-pressed="${key === 'card'}">${label}</button>`).join('')}
                </div>
                <div id="payment-detail" aria-live="polite"></div>
            </main>
        </section>
    `;

    app.innerHTML = `
        <div class="customer-checkout-overlay">
            <div class="customer-checkout-brand">
                <a class="checkout-brand-name" href="/sandbox-demo" data-route="/sandbox-demo">${icon('shield', 20)} PaymentKuy</a>
                <span>Guest Checkout (Tanpa Login)</span>
                <button type="button" data-route="/sandbox-demo" class="icon-button" aria-label="Kembali ke simulasi">×</button>
            </div>
            ${body}
            <div id="toast-host" aria-live="polite"></div>
        </div>
    `;

    startPaymentCountdown(state.paymentDeadline);
    await loadPaymentMethod('card', reference);
}

async function loadPaymentMethod(method, reference, channel = null) {
    const detail = document.querySelector('#payment-detail');
    if (!detail) return;
    const profile = document.querySelector('#payment-profile');
    if (profile) {
        profile.innerHTML = method === 'card' ? paymentProfileFields() : '';
    }
    detail.innerHTML = '<div class="payment-loading">Menyiapkan metode pembayaran…</div>';
    try {
        const paymentChannel = channel || ({ qris: 'QRIS', va: 'BCA', ewallet: 'GoPay', card: 'Visa' })[method];
        const prepared = await api(`/sandbox/transactions/${encodeURIComponent(reference)}/prepare`, {
            method: 'POST',
            body: { payment_method: method, payment_channel: paymentChannel },
        });
        detail.innerHTML = paymentDetails(method, reference, prepared, state.checkout);
        startPaymentCountdown(state.paymentDeadline);
    } catch (error) {
        detail.innerHTML = `<div class="payment-error">${esc(error.message)}</div>`;
    }
}

function paymentProfileFields() {
    const customerName = localStorage.getItem('paymentkuy_customer_name') || 'Budi Santoso';
    const customerEmail = localStorage.getItem('paymentkuy_customer_email') || 'budi.santoso@email.com';
    return `
        <div class="payment-profile-fields">
            <label>Nama Lengkap<input form="payment-form" name="customer_name" value="${esc(customerName)}" placeholder="Budi Santoso"></label>
            <label>Email Bukti Transaksi<div class="email-input-wrap"><span>${icon('receipt', 15)}</span><input form="payment-form" name="customer_email" type="email" value="${esc(customerEmail)}" placeholder="budi.santoso@email.com"></div></label>
        </div>
    `;
}

function paymentDetails(method, reference, prepared, transaction = {}) {
    const banks = ['BCA', 'Mandiri', 'BNI', 'BRI'];
    const wallets = ['GoPay', 'OVO', 'DANA', 'ShopeePay'];
    const channel = prepared?.payment_channel || ({ qris: 'QRIS', va: 'BCA', ewallet: 'GoPay', card: 'Visa' })[method];
    const preview = prepared?.preview || {};
    const orderNumber = transaction.order_number || reference;
    const amount = money(transaction.amount_idr || transaction.amount);
    const merchantName = preview.merchant_name || transaction.merchant_name || 'Kopi & Kriya Nusantara';
    let methodFields = '';

    if (method === 'qris') {
        const qrMarkup = buildQrSvg(preview.qr_payload || `PAYMENTKUY:${orderNumber}`);
        methodFields = `
            <section class="qris-payment-panel">
                <div class="qris-labels">
                    <span>QRIS</span>
                    <span>GPN</span>
                    <code>${icon('lock', 11)} Sesi: ${esc(preview.session_token_preview || 'tok_qris_demo...')}</code>
                </div>
                ${qrMarkup}
                <h2>${esc(merchantName)}</h2>
                <p>Pindai menggunakan BCA Mobile, GoPay, OVO, DANA, atau aplikasi QRIS lainnya.</p>
                <small>Simulasi sandbox: klik tombol konfirmasi di bawah untuk langsung memproses settlement &amp; pencatatan Sepolia.</small>
            </section>
        `;
    }
    if (method === 'va') {
        methodFields = `
            <div class="channel-selector bank-selector">
                <label>Pilih Bank Virtual Account</label>
                <div>${banks.map((bank) => `<button type="button" class="channel-choice ${bank === channel ? 'active' : ''}" data-action="select-channel" data-method="va" data-channel="${bank}">${bank}</button>`).join('')}</div>
            </div>
            <section class="va-payment-panel">
                <div class="va-panel-heading"><span>Nomor ${esc(channel)} Virtual Account</span><b>Otomatis Terverifikasi</b></div>
                <div class="va-number">
                    <strong class="mono-text">${esc(preview.va_number_formatted || '—')}</strong>
                    <button type="button" class="button button-outline" data-action="copy" data-copy="${esc(preview.va_number || '')}">${icon('copy', 17)} Salin Nomor VA</button>
                </div>
            </section>
            <section class="payment-instructions">
                <h3>Panduan Pembayaran ${esc(channel)} Mobile</h3>
                <ol>
                    <li>Buka aplikasi ${esc(channel)} lalu pilih menu transfer Virtual Account.</li>
                    <li>Masukkan nomor VA <b>${esc(preview.va_number_formatted || '—')}</b> dan pastikan nominal ${amount}.</li>
                    <li>Klik Cek Status di bawah untuk mensimulasikan settlement &amp; audit Sepolia.</li>
                </ol>
            </section>
        `;
    }
    if (method === 'ewallet') {
        methodFields = `
            <div class="channel-selector wallet-selector">
                <label>Pilih Dompet Digital</label>
                <div>${wallets.map((wallet) => `<button type="button" class="channel-choice ${wallet === channel ? 'active' : ''}" data-action="select-channel" data-method="ewallet" data-channel="${wallet}">${wallet}<span>${wallet === channel ? '✓' : '·'}</span></button>`).join('')}</div>
            </div>
            <section class="wallet-payment-panel">
                <label>Nomor HP Akun ${esc(channel)}<span class="session-token">${icon('lock', 11)} Token: ${esc(preview.session_token_preview || 'tok_ew_demo...')}</span></label>
                <input name="phone_number" inputmode="tel" autocomplete="tel" value="0812-3456-7890" required>
                <p>Nomor HP disamarkan otomatis sesuai UU PDP sebelum pencatatan bukti on-chain.</p>
            </section>
        `;
    }
    if (method === 'card') {
        methodFields = `
            <section class="card-payment-panel">
                <div class="card-panel-heading">
                    <label for="card-number">Nomor Kartu</label>
                    <span class="session-token">${icon('lock', 11)} Tokenisasi Aktif: ${esc(preview.session_token_preview || 'tok_demo...')}</span>
                </div>
                <input id="card-number" name="card_number" inputmode="numeric" autocomplete="cc-number" value="4111 1111 1111 4242" placeholder="4111 1111 1111 4242" required>
                <div class="card-expiry-row">
                    <label>Masa Berlaku<input name="card_expiry" inputmode="numeric" autocomplete="cc-exp" value="12/28" placeholder="MM/YY" required></label>
                    <label>CVV<input name="cvv" inputmode="numeric" autocomplete="cc-csc" type="password" value="123" placeholder="123" required></label>
                </div>
            </section>
            <div class="card-privacy-note">${icon('shield', 20)} <span>Data kartu dienkripsi dan ditokenisasi sesuai UU PDP (UU No. 27 Tahun 2022). Nomor kartu asli dan CVV tidak pernah disimpan di server.</span></div>
        `;
    }

    const payLabel = method === 'qris'
        ? 'Saya Sudah Bayar via QRIS'
        : method === 'va'
            ? 'Cek Status Pembayaran VA'
            : method === 'ewallet'
                ? `Lanjut Bayar via ${channel}`
                : `Bayar ${amount} Sekarang`;

    const channelField = `<input type="hidden" name="payment_channel" value="${esc(channel)}">`;
    return `<form id="payment-form" data-reference="${esc(reference)}" data-method="${esc(method)}" class="payment-detail-card payment-detail-${method}">${channelField}${methodFields}<button class="button button-primary full-width payment-submit" type="submit">${icon(method === 'qris' ? 'qr' : method === 'va' ? 'receipt' : method === 'ewallet' ? 'wallet' : 'lock', 19)} <span>${payLabel}</span></button></form>`;
}

async function confirmationPage(reference) {
    const data = await api(`/sandbox/transactions/${encodeURIComponent(reference)}`);
    const blockchain = data.blockchain || {};
    const receiptReference = data.verify_reference || data.reference;
    const isAnchored = Boolean(blockchain.anchored);

    const proofSection = isAnchored
        ? `
            <div class="success-blockchain-proof">
                <span>${icon('box', 23)}</span>
                <div>
                    <b>Bukti Tercatat di Ethereum Sepolia</b>
                    <small>Blok #${esc(blockchain.block_number || '—')} • Keccak-256 Terverifikasi</small>
                </div>
                ${icon('check', 23)}
            </div>
            ${blockchain.etherscan_url ? `<a class="success-explorer-link" href="${esc(blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Buka Transaksi di Sepolia Etherscan ${icon('external', 14)}</a>` : ''}
        `
        : `
            <div class="success-blockchain-proof is-pending">
                <span>${icon('refresh', 21)}</span>
                <div>
                    <b>Transaksi Settled · Menunggu Konfirmasi Sepolia</b>
                    <small>${esc(blockchain.last_error || 'Pencatatan blockchain tertunda. Anda dapat memicu anchor ulang sekarang.')}</small>
                </div>
            </div>
            <button type="button" class="button button-outline full-width retry-anchor-btn" data-action="retry-anchor" data-reference="${esc(data.reference)}">${icon('refresh', 16)} Anchor Ulang ke Ethereum Sepolia</button>
        `;

    const body = `
        <section class="receipt-page payment-success-page">
            <div class="receipt-card payment-success-card">
                <div class="receipt-status-icon">${icon('check', 30)}</div>
                <h1>Pembayaran Berhasil Dikonfirmasi!</h1>
                <p>Pembayaran pada ${esc(data.merchant_name || 'Kopi & Kriya Nusantara')} telah berstatus settled.</p>
                <div class="success-detail-card">
                    <div><span>Merchant</span><b>${esc(data.merchant_name || 'Kopi & Kriya Nusantara')}</b></div>
                    <div><span>Order ID</span><b class="mono-text">${esc(data.order_number || '—')}</b></div>
                    <div><span>Total Pembayaran</span><b>${money(data.amount_idr || data.amount)}</b></div>
                    <div class="success-divider"></div>
                    <div><span>Nama Pembeli</span><b>${esc(data.customer_name || 'Guest Customer')}</b></div>
                    <div><span>Email Bukti</span><b>${esc(data.customer_email || 'guest@sandbox.paymentkuy.test')}</b></div>
                    <div class="success-divider"></div>
                    <div>
                        <span>No. Transaksi</span>
                        <b class="mono-text inline-copy-ref">${esc(data.reference)} <button type="button" class="inline-copy-btn" data-action="copy" data-copy="${esc(data.reference)}" aria-label="Salin nomor transaksi">${icon('copy', 13)}</button></b>
                    </div>
                    <div><span>Metode Bayar</span><b>${esc(data.payment_method_label || '—')}</b></div>
                    <div><span>Status Transaksi</span><b class="settled-pill">● SETTLED / BERHASIL</b></div>
                </div>
                ${proofSection}
                <a href="/verify/${encodeURIComponent(receiptReference)}" data-route="/verify/${encodeURIComponent(receiptReference)}" class="button landing-merchant full-width">${icon('shield', 19)} Lihat Bukti Audit Blockchain</a>
                <a href="/sandbox-demo" data-route="/sandbox-demo" class="button button-outline full-width success-back-button">Kembali ke Simulasi</a>
            </div>
        </section>
    `;

    app.innerHTML = `<div class="customer-receipt-screen payment-success-screen">${body}<div id="toast-host" aria-live="polite"></div></div>`;
}

async function verifyPage(query = '') {
    let result = null;
    let error = '';
    if (query) {
        try { result = await api(`/verify/${encodeURIComponent(query)}`); }
        catch (exception) { error = exception.message; }
    }

    let resultMarkup = '';
    if (result?.found) {
        const summary = result.summary || {};
        const blocks = result.audit_blocks || [];
        const detail = result.detail_payload || {};
        const checks = result.checks || {};
        const orderItems = result.order_items || [];
        const tamperReasons = result.tamper_reasons || [];

        const checkItems = [
            ['Total Item Pesanan ↔ Order', checks.order_items_valid],
            ['Nominal Order ↔ Transaksi', checks.order_transaction_match],
            ['Rantai Hash SHA-256 Lokal', checks.audit_chain_valid],
            ['Hash Keccak-256 Receipt', checks.receipt_hash_match],
            ['Verifikasi On-Chain Sepolia', checks.on_chain_verified],
        ];

        const tamperListHtml = tamperReasons.length
            ? `<div class="tamper-alert-box"><b>Detail Ketidaksesuaian Terdeteksi:</b><ul>${tamperReasons.map((reason) => `<li>${esc(reason)}</li>`).join('')}</ul></div>`
            : '';

        const itemsHtml = orderItems.length
            ? `
                <div class="verify-order-items">
                    <h3>Rincian Item Order (Non-PII)</h3>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Produk / Deskripsi</th><th>Harga Satuan</th><th>Jumlah</th><th>Subtotal</th></tr></thead>
                            <tbody>${orderItems.map((item) => `<tr><td>${esc(item.product_name)}</td><td>${money(item.unit_price)}</td><td>${esc(item.quantity)}</td><td><b>${money(item.subtotal)}</b></td></tr>`).join('')}</tbody>
                        </table>
                    </div>
                </div>
            `
            : '';

        resultMarkup = `
            <section class="verify-result">
                <div class="verify-result-head ${result.overall_valid ? 'valid' : 'invalid'}">
                    <span>${icon(result.overall_valid ? 'check' : 'shield', 22)}</span>
                    <div>
                        <b>${esc(result.banner_title || result.verdict)}</b>
                        <small>${esc(result.connected_blocks || `${result.valid_blocks_count}/${result.total_blocks_count}`)} Blok Terhubung · Dicocokkan via ${esc(result.matched_by === 'order' ? 'Order ID' : 'Transaction Ref')}</small>
                    </div>
                    ${statusBadge(result.overall_valid ? 'confirmed' : (result.verdict || summary.status))}
                </div>
                ${tamperListHtml}
                <div class="verify-checks-strip">
                    ${checkItems.map(([label, ok]) => `<span class="verify-check-pill ${ok ? 'ok' : 'fail'}">${icon(ok ? 'check' : 'shield', 13)} ${esc(label)}</span>`).join('')}
                </div>
                <div class="verify-summary-grid">
                    <div><small>Nomor transaksi</small><b class="mono-text">${esc(summary.transaction_reference)}</b></div>
                    <div><small>Nomor pesanan</small><b class="mono-text">${esc(summary.order_number)}</b></div>
                    <div><small>Merchant</small><b>${esc(summary.merchant_name || 'Merchant')}</b></div>
                    <div><small>Nominal</small><b>${money(summary.amount_idr || summary.amount)}</b></div>
                    <div><small>Metode &amp; Token Privasi</small><b>${esc(summary.payment_method_label || '—')} (${esc(summary.payment_token ? `${summary.payment_token.slice(0, 12)}...` : '—')})</b></div>
                    <div><small>Status Transaksi</small>${statusBadge(summary.status)}</div>
                </div>
                ${itemsHtml}
                <div class="verify-columns">
                    <div class="dashboard-panel">
                        <div class="panel-heading"><div><h2>Rantai Hash SHA-256 (Audit Trail)</h2><p>${esc(result.valid_blocks_count || 0)} dari ${esc(result.total_blocks_count || 0)} blok audit valid</p></div></div>
                        ${blocks.length ? `<div class="audit-chain">${blocks.map((block, index) => `
                            <article class="audit-block ${block.is_valid ? '' : 'is-tampered'}">
                                <span class="chain-node">${icon(block.is_valid ? 'check' : 'shield', 14)}</span>
                                <div class="audit-block-head"><b>${esc(block.event_type || `Blok ${index + 1}`)}</b><small>${date(block.recorded_at)}</small></div>
                                <div class="hash-row"><small>${esc(block.prev_hash_label || 'Previous Hash')}</small><code>${esc(block.prev_hash || 'Genesis')}</code></div>
                                <div class="hash-row"><small>Current SHA-256 Hash</small><code>${esc(block.current_hash || '—')}</code></div>
                            </article>
                        `).join('')}</div>` : emptyState('Belum ada blok audit', 'Catatan transaksi belum tersedia.')}
                    </div>
                    <div class="dashboard-panel blockchain-panel">
                        <div class="panel-heading"><div><h2>Smart Contract Ethereum Sepolia</h2><p>Bukti kriptografi permanen pada testnet publik.</p></div></div>
                        <div class="proof-details">
                            <div><small>Alamat Kontrak</small><code>${esc(result.blockchain?.contract_address || '—')}</code></div>
                            <div><small>Jaringan &amp; Nomor Blok</small><b>${esc(result.blockchain?.network || 'Ethereum Sepolia Testnet')} · ${result.blockchain?.block_number ? `#${result.blockchain.block_number}` : 'Menunggu konfirmasi'}</b></div>
                            <div><small>Keccak-256 Receipt Hash</small><code>${esc(result.blockchain?.receipt_hash || detail.keccak256_receipt || 'Belum tersedia')}</code></div>
                            <div><small>Transaction Hash</small><code>${esc(result.blockchain?.tx_hash || 'Belum tersedia')}</code></div>
                        </div>
                        <div class="verify-chain-actions">
                            <a class="button landing-merchant" href="/verify/detail/${encodeURIComponent(summary.transaction_reference || query)}" data-route="/verify/detail/${encodeURIComponent(summary.transaction_reference || query)}">Inspeksi Payload JSON ${icon('arrow', 14)}</a>
                            ${result.blockchain?.etherscan_url ? `<a class="button button-outline" href="${esc(result.blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Sepolia Etherscan ${icon('external', 14)}</a>` : ''}
                        </div>
                    </div>
                </div>
                <div class="compliance-cards-row">
                    <div class="compliance-note"><span>${icon('shield', 17)}</span><p><b>Kepatuhan UU PDP (UU No. 27 Tahun 2022):</b> Data pribadi pembeli seperti nama, email, dan nomor kartu tidak pernah dipublikasikan ke blockchain atau portal publik ini.</p></div>
                    <div class="compliance-note"><span>${icon('lock', 17)}</span><p><b>Kepatuhan UU P2SK (UU No. 4 Tahun 2023):</b> Menjamin jejak audit transaksi Payment Facilitator yang transparan dan tahan manipulasi laporan.</p></div>
                </div>
            </section>
        `;
    } else if (error) {
        resultMarkup = `<div class="verify-error"><span>${icon('search', 21)}</span><div><b>Transaksi atau Order belum ditemukan</b><p>${esc(error)}</p></div></div>`;
    }

    const body = `
        <section class="verify-hero">
            <span class="eyebrow"><span class="eyebrow-dot"></span> Portal Audit Kriptografi Terbuka</span>
            <h1>Portal Verifikasi Audit Publik</h1>
            <p>Periksa integritas rantai hash SHA-256, kecocokan item order, dan bukti pencatatan Smart Contract Ethereum Sepolia secara terbuka menggunakan Nomor Transaksi atau Order ID.</p>
            <form id="verify-form" class="verify-search">
                <span>${icon('search', 20)}</span>
                <input name="query" value="${esc(query)}" placeholder="Masukkan TRX-... atau ORD-... / INV-..." required>
                <button class="button landing-merchant" type="submit">Verifikasi Transaksi ${icon('arrow', 15)}</button>
            </form>
            <div class="verify-trust">${icon('lock', 14)} Standar Privasi: UU_PDP_27_2022_ANONYMIZED</div>
        </section>
        ${resultMarkup ? `<section class="verify-result-section">${resultMarkup}</section>` : ''}
        <section class="verify-explainer">
            <div>
                <span class="eyebrow">Cara kerja audit</span>
                <h2>Bukti pembayaran yang dapat diverifikasi siapa saja.</h2>
                <p>Setiap transaksi menghasilkan rantai hash SHA-256 per transaksi yang divalidasi silang terhadap data item order, database transaksi, dan hash Keccak-256 di Ethereum Sepolia.</p>
            </div>
            <div class="explain-steps">
                <article><span>01</span><div><b>Cari dengan TRX atau ORD</b><small>Masukkan nomor referensi transaksi atau nomor order/invoice dari struk pembayaran.</small></div></article>
                <article><span>02</span><div><b>Audit Silang 5 Lapisan</b><small>Backend memeriksa kecocokan total item, nominal order, transaksi, rantai SHA-256, dan receipt hash.</small></div></article>
                <article><span>03</span><div><b>Validasi Ethereum Sepolia</b><small>Hash Keccak-256 dicek langsung terhadap kontrak PaymentReceiptRegistry.sol di Sepolia.</small></div></article>
            </div>
        </section>
    `;
    app.innerHTML = shell(body, '/verify');
}

function adminAuthPage() {
    return `
        <main class="merchant-auth-screen">
            <header class="merchant-auth-header">
                <a class="landing-brand" href="/" data-route="/"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy Admin</b></a>
                <a href="/" data-route="/">← Kembali ke Beranda</a>
            </header>
            <section class="merchant-auth-card">
                <span class="privacy-pill">Akses Internal Platform (Mockup)</span>
                <h1>Masuk ke Admin Dashboard</h1>
                <p class="merchant-auth-description">Pantau pendapatan margin transaksi, estimasi biaya gas blockchain, pass-through MDR, dan keuntungan bersih PaymentKuy dari seluruh merchant.</p>
                <form id="admin-auth-form" class="merchant-auth-form">
                    <label>Email Admin<input type="email" name="email" value="admin@paymentkuy.test" placeholder="admin@paymentkuy.test"></label>
                    <label class="merchant-password-label"><span>Kata Sandi</span></label>
                    <div class="merchant-password-field">
                        <span>${icon('lock', 18)}</span>
                        <input type="password" name="password" value="sandbox-admin" placeholder="Masukkan kata sandi">
                        <button type="button" data-action="toggle-password" aria-label="Tampilkan kata sandi">${icon('eye', 18)}</button>
                    </div>
                    <button class="button landing-merchant full-width" type="submit">Masuk ke Admin Dashboard</button>
                </form>
            </section>
            <footer class="merchant-auth-footer">PaymentKuy © ${new Date().getFullYear()} • Role Guarded Platform Profit Ledger</footer>
            <div id="toast-host" aria-live="polite"></div>
        </main>
    `;
}

async function requireAdmin() {
    if (!state.token || state.role !== 'admin') {
        notify('Halaman Admin Dashboard hanya dapat diakses oleh role Admin.', 'error');
        go('/admin');
        return null;
    }
    try {
        return await api('/admin/dashboard');
    } catch (error) {
        if (error.status === 401 || error.status === 403 || /unauthenticated|unauthorized|forbidden|role/i.test(error.message)) {
            setSession('', 'customer', 'Guest Checkout');
            notify('Silakan masuk sebagai Admin terlebih dahulu.', 'error');
            go('/admin');
            return null;
        }
        throw error;
    }
}

async function adminDashboard() {
    const data = await requireAdmin();
    if (!data) return;
    const admin = data.admin || {};
    const totals = data.totals || {};
    const merchants = data.merchants || [];
    const recent = data.recent_transactions || [];

    const merchantRows = merchants.map((m) => `
        <tr>
            <td><b>${esc(m.name)}</b><small>${esc(m.merchant_code || '')} • ${esc(m.business_category || '')}</small></td>
            <td><b>${Number(m.settled_count || 0)} tx</b><small>${Number(m.fee_tx_count || 0)} ber-fee${Number(m.legacy_tx_count || 0) > 0 ? ` • ${m.legacy_tx_count} legacy` : ''}</small></td>
            <td>${money(m.gross_volume_idr)}</td>
            <td>${money(Number(m.mdr_pass_through_idr || 0) + Number(m.ppn_collected_idr || 0))}<small>MDR ${money(m.mdr_pass_through_idr)} + PPN ${money(m.ppn_collected_idr)}</small></td>
            <td><b>${money(m.net_merchant_idr)}</b><small>Sudah cair ${money(m.disbursed_idr)}</small></td>
            <td>${money(m.platform_gross_fee_idr)}</td>
            <td>− ${money(m.estimated_gas_fee_idr)}</td>
            <td><b class="profit-highlight">${money(m.platform_net_margin_idr)}</b></td>
        </tr>
    `).join('');

    const trxRows = recent.map((row) => `
        <tr>
            <td><b class="mono-text">${esc(row.reference || '—')}</b><small>${esc(row.order_number || '')}</small></td>
            <td>${esc(row.merchant_name || 'Merchant')}</td>
            <td>${esc(String(row.payment_channel || row.payment_method || '—').toUpperCase())}</td>
            <td>${money(row.gross_amount_idr)}</td>
            <td>${money(Number(row.mdr_amount_idr || 0) + Number(row.mdr_ppn_amount_idr || 0))}</td>
            <td>${money(Number(row.platform_gross_fee_idr || 0) + Number(row.platform_ppn_amount_idr || 0))}<small>Fee ${money(row.platform_gross_fee_idr)} + PPN ${money(row.platform_ppn_amount_idr)}</small></td>
            <td><b>${money(row.net_merchant_amount_idr)}</b></td>
            <td>− ${money(row.estimated_gas_fee_idr)}</td>
            <td><b class="profit-highlight">${money(row.platform_net_margin_idr)}</b></td>
        </tr>
    `).join('');

    const passThroughTotal = Number(totals.mdr_pass_through_idr || 0) + Number(totals.ppn_collected_idr || 0);

    app.innerHTML = `
        <div class="dashboard-layout">
            <header class="merchant-dashboard-header">
                <a class="landing-brand" href="/admin/dashboard" data-route="/admin/dashboard">
                    <span class="landing-brand-mark">${icon('shield', 20)}</span>
                    <b>PaymentKuy Admin</b>
                </a>
                <nav class="merchant-dashboard-nav">
                    <a class="active" href="/admin/dashboard" data-route="/admin/dashboard">Profitabilitas Platform</a>
                </nav>
                <div class="merchant-header-actions">
                    <span class="merchant-account-chip">${icon('lock', 15)} <span>${esc(admin.name || 'PaymentKuy Admin')}</span></span>
                    <button type="button" class="merchant-logout" data-action="logout">${icon('user', 15)} Keluar Admin</button>
                </div>
            </header>
            <main class="dashboard-content">
                <div class="merchant-dashboard-heading">
                    <div>
                        <h1>Dashboard Keuntungan Platform — PaymentKuy</h1>
                        <p>Rekap pendapatan margin transaksi (0,3% + admin Rp 500/Rp 1.000), pass-through MDR, PPN 11%, dan estimasi gas Rp ${esc(admin.gas_benchmark_per_tx_idr || 75)}/transaksi.</p>
                    </div>
                    <span class="merchant-sandbox-badge">${icon('box', 15)} Role: Admin Platform</span>
                </div>
                <div class="tamper-alert-box admin-gas-note">
                    <b>Catatan Biaya Gas &amp; Transaksi Legacy:</b>
                    <span>${esc(admin.blockchain_note || '')} ${Number(totals.legacy_transactions_count || 0) > 0 ? `(${totals.legacy_transactions_count} transaksi lama sebelum fitur fee dihitung 0 biaya / Opsi A.)` : ''}</span>
                </div>
                <section class="merchant-metrics admin-metrics">
                    <article><div>Keuntungan Bersih Platform ${icon('wallet', 20)}</div><strong class="profit-highlight">${money(totals.platform_net_margin_idr)}</strong><small>Gross ${money(totals.platform_gross_fee_idr)} − Est. gas ${money(totals.estimated_gas_fee_idr)}</small></article>
                    <article><div>Pendapatan Kotor Platform ${icon('grid', 20)}</div><strong>${money(totals.platform_gross_fee_idr)}</strong><small>Dari ${Number(totals.fee_transactions_count || 0)} transaksi ber-fee</small></article>
                    <article><div>Est. Biaya Gas L2 ${icon('box', 20)}</div><strong>${money(totals.estimated_gas_fee_idr)}</strong><small>Rp ${esc(admin.gas_benchmark_per_tx_idr || 75)}/tx (Sepolia Testnet: Rp 0)</small></article>
                    <article><div>Pass-Through MDR &amp; PPN 11% ${icon('receipt', 20)}</div><strong>${money(passThroughTotal)}</strong><small>MDR PJP ${money(totals.mdr_pass_through_idr)} + PPN ${money(totals.ppn_collected_idr)}</small></article>
                </section>
                <section class="merchant-transactions admin-section-gap">
                    <div class="merchant-transactions-heading">
                        <h2>Kontribusi Keuntungan per Merchant</h2>
                        <span>Total Hak Bersih Merchant: <b>${money(totals.merchant_net_settlement_idr)}</b> dari Bruto ${money(totals.gross_volume_idr)}</span>
                    </div>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Merchant</th><th>Transaksi Settled</th><th>Omzet Bruto</th><th>MDR &amp; PPN</th><th>Hak Bersih Merchant</th><th>Pendapatan Kotor Platform</th><th>Est. Gas L2</th><th>Untung Bersih PaymentKuy</th></tr></thead>
                            <tbody>${merchantRows || '<tr><td colspan="8"><div class="merchant-empty">Belum ada data merchant.</div></td></tr>'}</tbody>
                        </table>
                    </div>
                </section>
                <section class="merchant-transactions">
                    <div class="merchant-transactions-heading">
                        <h2>Rincian Fee &amp; Margin per Transaksi Terbaru</h2>
                        <span>Transaksi baru setelah aktivasi Fee Engine</span>
                    </div>
                    <div class="table-wrap">
                        <table>
                            <thead><tr><th>Referensi &amp; Order</th><th>Merchant</th><th>Kanal</th><th>Bruto</th><th>MDR + PPN</th><th>Fee Platform + PPN</th><th>Hak Bersih Merchant</th><th>Est. Gas</th><th>Untung Bersih</th></tr></thead>
                            <tbody>${trxRows || '<tr><td colspan="9"><div class="merchant-empty">Belum ada transaksi baru ber-fee. Lakukan simulasi checkout di Customer mode (min. Rp 10.000).</div></td></tr>'}</tbody>
                        </table>
                    </div>
                </section>
            </main>
            <div id="toast-host" aria-live="polite"></div>
        </div>
    `;
}

async function syncInitialSession() {
    if (!state.token) {
        setSession('', 'customer', 'Guest Checkout');
        return;
    }
    try {
        const status = await api('/mock-auth/status');
        if (status.authenticated && ['merchant', 'admin'].includes(status.role)) {
            setSession(state.token, status.role, status.profile?.name || status.user?.display_name || status.role);
        } else {
            setSession('', 'customer', 'Guest Checkout');
        }
    } catch {
        setSession('', 'customer', 'Guest Checkout');
    }
}

async function logoutToCustomer() {
    try { await api('/mock-auth/logout', { method: 'POST' }); } catch { /* Ignore */ }
    setSession('', 'customer', 'Guest Checkout');
    notify('Beralih ke perspektif Customer (Guest).');

    if (location.pathname.startsWith('/merchant') || location.pathname.startsWith('/admin')) {
        go('/');
    } else {
        render();
    }
}

async function render() {
    if (state.checkoutTimer && !location.pathname.startsWith('/checkout/')) {
        window.clearInterval(state.checkoutTimer);
        state.checkoutTimer = null;
    }
    try {
        const path = location.pathname;
        if (path === '/' || path === '/home') {
            const overview = await api('/sandbox/overview').catch(() => null);
            app.innerHTML = landingPage(overview);
        } else if (path === '/admin') {
            if (state.token && state.role === 'admin') {
                go('/admin/dashboard');
            } else {
                app.innerHTML = adminAuthPage();
            }
        } else if (path === '/admin/dashboard') {
            await adminDashboard();
        } else if (path === '/merchant/login') {
            app.innerHTML = authPage('login');
        } else if (path === '/merchant/register') {
            app.innerHTML = authPage('register');
        } else if (path === '/customer/login' || path === '/customer/register') {
            go('/sandbox-demo');
        } else if (path === '/customer/dashboard') {
            await customerDashboard();
        } else if (path.startsWith('/customer/audit/')) {
            await verifyPage(decodeURIComponent(path.slice('/customer/audit/'.length)));
        } else if (path === '/merchant/dashboard' || path === '/merchant-portal') {
            await merchantDashboard();
        } else if (path === '/merchant/transactions' || path === '/merchant-portal/transactions') {
            await merchantTransactions();
        } else if (path === '/merchant/products' || path === '/merchant-portal/products') {
            await merchantProducts();
        } else if (path === '/merchant/settlement' || path === '/merchant-portal/settlement') {
            await merchantSettlement();
        } else if (path === '/merchant/audit' || path === '/merchant-portal/audit') {
            await merchantAudit();
        } else if (path.startsWith('/merchant/audit/payload/')) {
            await verifyDetailPage(decodeURIComponent(path.slice('/merchant/audit/payload/'.length)), true);
        } else if (path === '/sandbox-demo' || path === '/catalog') {
            await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        } else if (path.startsWith('/checkout/')) {
            await checkoutPage(decodeURIComponent(path.split('/').pop()));
        } else if (path.startsWith('/receipt/')) {
            await confirmationPage(decodeURIComponent(path.split('/').pop()));
        } else if (path.startsWith('/verify/detail/')) {
            await verifyDetailPage(decodeURIComponent(path.slice('/verify/detail/'.length)), false);
        } else if (path === '/verify/detail') {
            await verifyDetailPage(new URLSearchParams(location.search).get('ref') || '', false);
        } else if (path === '/verify' || path.startsWith('/verify/')) {
            const query = path.startsWith('/verify/')
                ? decodeURIComponent(path.slice('/verify/'.length))
                : (new URLSearchParams(location.search).get('ref') || '');
            await verifyPage(query);
        } else {
            app.innerHTML = shell(`<section class="not-found">${emptyState('Halaman tidak ditemukan', 'Halaman yang kamu cari tidak tersedia.', '<a class="button button-primary" href="/" data-route="/">Kembali ke beranda</a>')}</section>`);
        }
    } catch (error) {
        app.innerHTML = shell(`<section class="not-found">${emptyState('Halaman belum bisa dimuat', error.message || 'Terjadi kendala saat memuat data.', '<button class="button button-primary" data-action="retry">Coba lagi</button>')}</section>`);
    }
}

document.addEventListener('click', async (event) => {
    const routeLink = event.target.closest('[data-route]');
    if (routeLink) {
        event.preventDefault();
        go(routeLink.dataset.route);
        return;
    }

    const categoryLink = event.target.closest('[data-category]');
    if (categoryLink) {
        event.preventDefault();
        history.pushState({}, '', categoryLink.getAttribute('href'));
        await catalogPage(categoryLink.dataset.category);
        return;
    }

    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;

    try {
        if (action === 'logout') {
            await logoutToCustomer();
        } else if (action === 'retry') {
            render();
        } else if (action === 'show-product-form') {
            document.querySelector('#product-form-host').innerHTML = productForm();
        } else if (action === 'hide-product-form') {
            document.querySelector('#product-form-host').innerHTML = '';
        } else if (action === 'edit-product') {
            const product = (await api('/merchant/products')).products.find((item) => item.uuid === button.dataset.id);
            document.querySelector('#product-form-host').innerHTML = productForm(product);
        } else if (action === 'add-to-order') {
            const product = state.products.find((item) => item.uuid === button.dataset.id);
            if (!product) return;
            const existing = state.cart.find((item) => item.uuid === product.uuid);
            if (existing) {
                existing.quantity += 1;
            } else {
                state.cart.push({ uuid: product.uuid, quantity: 1, product });
            }
            saveCart();
            await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        } else if (action === 'catalog-qty') {
            const delta = Number(button.dataset.delta || 0);
            const entry = state.cart.find((item) => item.uuid === button.dataset.id);
            if (entry) {
                entry.quantity += delta;
            }
            state.cart = state.cart.filter((item) => item.quantity > 0);
            saveCart();
            await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        } else if (action === 'clear-cart') {
            state.cart = [];
            saveCart();
            await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        } else if (action === 'checkout-selected') {
            if (!state.cart.length) {
                notify('Pilih minimal satu produk terlebih dahulu.', 'error');
                return;
            }
            button.disabled = true;
            try {
                const payload = {
                    items: state.cart.map((item) => ({ product_uuid: item.uuid, quantity: item.quantity })),
                };
                const result = await api('/sandbox/checkout', { method: 'POST', body: payload });
                rememberCustomerTransaction(result.transaction.reference);
                state.cart = [];
                saveCart();
                go(`/checkout/${encodeURIComponent(result.transaction.reference)}`);
            } finally {
                button.disabled = false;
            }
        } else if (action === 'invoice-preset') {
            const amountInput = document.querySelector('#invoice-amount');
            if (amountInput) {
                amountInput.value = Number(button.dataset.amount).toLocaleString('id-ID');
                updateInvoiceSummary();
            }
            document.querySelectorAll('.invoice-presets button').forEach((preset) => {
                preset.classList.toggle('active', preset === button);
            });
        } else if (action === 'copy') {
            await navigator.clipboard.writeText(button.dataset.copy || '');
            notify('Berhasil disalin ke clipboard.');
        } else if (action === 'toggle-password') {
            const input = button.parentElement.querySelector('input');
            if (input) input.type = input.type === 'password' ? 'text' : 'password';
        } else if (action === 'forgot-password') {
            event.preventDefault();
            notify('Mode sandbox mock: masukkan email apa saja lalu klik Masuk ke Dashboard.');
        } else if (action === 'select-method') {
            const method = button.dataset.method;
            document.querySelectorAll('.payment-tab').forEach((tab) => {
                const selected = tab === button;
                tab.classList.toggle('active', selected);
                tab.setAttribute('aria-pressed', String(selected));
            });
            await loadPaymentMethod(method, location.pathname.split('/').pop());
        } else if (action === 'select-channel') {
            await loadPaymentMethod(button.dataset.method, location.pathname.split('/').pop(), button.dataset.channel);
        } else if (action === 'retry-anchor') {
            const ref = button.dataset.reference;
            button.disabled = true;
            const prevHtml = button.innerHTML;
            button.innerHTML = `<span class="btn-spinner"></span> Mencatat ke Sepolia...`;
            try {
                const updated = await api(`/sandbox/transactions/${encodeURIComponent(ref)}/anchor`, { method: 'POST' });
                if (updated.blockchain?.anchored) {
                    notify('Berhasil tercatat di Ethereum Sepolia!');
                } else {
                    notify('Belum terkonfirmasi di Sepolia, coba sesaat lagi.', 'error');
                }
                await confirmationPage(ref);
            } catch (err) {
                button.disabled = false;
                button.innerHTML = prevHtml;
                notify(err.message, 'error');
            }
        } else if (action === 'rotate-api-key') {
            if (!window.confirm('Buat Sandbox Server Key baru? Key sebelumnya akan dicabut.')) return;
            await api('/merchant/api-key/rotate', { method: 'POST' });
            notify('Merchant Server Key berhasil di-rotate.');
            await merchantDashboard();
        } else if (action === 'disburse') {
            if (!window.confirm('Cairkan seluruh saldo yang tersedia ke rekening UMKM terdaftar?')) return;
            const result = await api('/merchant/settlement/disburse', { method: 'POST', body: {} });
            notify(`${money(result.settlement?.amount_idr)} berhasil dicairkan.`);
            await merchantSettlement();
        }
    } catch (error) {
        notify(error.message, 'error');
    }
});

document.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
        if (form.id === 'merchant-auth-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const isRegister = location.pathname.endsWith('/register');
            const result = await api(`/mock-auth/merchant/${isRegister ? 'register' : 'login'}`, { method: 'POST', body: values });
            setSession(result.token, 'merchant', result.profile?.name || 'Kopi & Kriya Nusantara');
            notify('Berhasil masuk sebagai role Merchant.');
            go('/merchant/dashboard');
        } else if (form.id === 'admin-auth-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const result = await api('/mock-auth/admin/login', { method: 'POST', body: values });
            setSession(result.token, 'admin', result.profile?.name || 'PaymentKuy Admin');
            notify('Berhasil masuk ke Admin Dashboard.');
            go('/admin/dashboard');
        } else if (form.id === 'merchant-audit-search') {
            const reference = new FormData(form).get('reference');
            go(`/merchant/audit?ref=${encodeURIComponent(reference)}`);
        } else if (form.id === 'product-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const uuid = values.uuid;
            delete values.uuid;
            const body = {
                ...values,
                price: Number(values.price),
                stock: Number(values.stock),
                category_label: ({ kuliner: 'Kopi & Kuliner', fashion: 'Fashion & Kriya', jasa: 'Jasa & Digital' })[values.category],
            };
            if (uuid) {
                delete body.sku;
                await api(`/merchant/products/${encodeURIComponent(uuid)}`, { method: 'PATCH', body });
            } else {
                await api('/merchant/products', { method: 'POST', body });
            }
            notify('Informasi produk berhasil disimpan.');
            await merchantProducts();
        } else if (form.id === 'webhook-form') {
            const values = new FormData(form);
            const result = await api('/merchant/webhook', {
                method: 'PUT',
                body: { webhook_url: values.get('webhook_url'), events: values.getAll('events') },
            });
            notify(result.message || 'Pengaturan webhook berhasil disimpan.');
            await merchantSettlement();
        } else if (form.id === 'payment-form') {
            const submitButton = form.querySelector('.payment-submit');
            const submitText = submitButton?.querySelector('span');
            const originalText = submitText?.textContent || '';
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.dataset.busy = '1';
                submitButton.classList.add('is-loading');
                if (submitText) submitText.textContent = 'Memproses & mencatat ke Ethereum Sepolia (~15-30 detik)...';
            }

            try {
                const values = Object.fromEntries(new FormData(form).entries());
                if (values.customer_name) localStorage.setItem('paymentkuy_customer_name', values.customer_name);
                if (values.customer_email) localStorage.setItem('paymentkuy_customer_email', values.customer_email);

                const payload = {
                    ...values,
                    payment_method: form.dataset.method,
                    payment_channel: values.payment_channel || (form.dataset.method === 'qris' ? 'QRIS' : undefined),
                };
                const requestId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                const result = await api(`/sandbox/transactions/${encodeURIComponent(form.dataset.reference)}/pay`, {
                    method: 'POST',
                    body: payload,
                    headers: { 'Idempotency-Key': requestId },
                });
                rememberCustomerTransaction(result.reference);
                go(`/receipt/${encodeURIComponent(result.reference)}`);
            } catch (err) {
                if (submitButton) {
                    delete submitButton.dataset.busy;
                    submitButton.disabled = false;
                    submitButton.classList.remove('is-loading');
                    if (submitText) submitText.textContent = originalText;
                }
                throw err;
            }
        } else if (form.id === 'invoice-form') {
            const errBox = document.querySelector('#invoice-ref-error');
            if (errBox) errBox.textContent = '';

            const values = Object.fromEntries(new FormData(form).entries());
            const numericAmount = Number(String(values.amount).replace(/\D/g, ''));
            if (!numericAmount || numericAmount < 10000) {
                notify('Minimum nominal tagihan adalah Rp 10.000.', 'error');
                return;
            }
            const payload = {
                custom_invoice: {
                    amount: numericAmount,
                    notes: values.notes,
                    invoice_number: values.invoice_number,
                },
            };
            try {
                const result = await api('/sandbox/checkout', { method: 'POST', body: payload });
                rememberCustomerTransaction(result.transaction.reference);
                go(`/checkout/${encodeURIComponent(result.transaction.reference)}`);
            } catch (err) {
                const refError = err.errors?.['custom_invoice.invoice_number']?.[0];
                if (errBox && refError) errBox.textContent = refError;
                throw err;
            }
        } else if (form.id === 'verify-form') {
            const query = String(new FormData(form).get('query') || '').trim();
            go(`/verify/${encodeURIComponent(query)}`);
        }
    } catch (error) {
        notify(error.message, 'error');
    }
});

document.addEventListener('input', (event) => {
    if (event.target.matches('#invoice-amount, #invoice-reference')) {
        if (event.target.matches('#invoice-amount')) {
            const digits = event.target.value.replace(/\D/g, '');
            const numeric = digits ? Number(digits) : 0;
            if (digits) event.target.value = numeric.toLocaleString('id-ID');
            document.querySelectorAll('.invoice-presets button').forEach((preset) => {
                preset.classList.toggle('active', Number(preset.dataset.amount) === numeric);
            });
        }
        updateInvoiceSummary();
    }
    if (event.target.id === 'transaction-filter') {
        const query = event.target.value.trim().toLowerCase();
        document.querySelectorAll('.table-wrap tbody tr').forEach((row) => {
            row.hidden = !row.textContent.toLowerCase().includes(query);
        });
    }
});

window.addEventListener('popstate', () => {
    state.route = location.pathname;
    render();
});

syncInitialSession().then(() => render());
