const API = '/api/v1';
const app = document.querySelector('#app');
const state = {
    token: localStorage.getItem('paymentkuy_token') || '',
    route: location.pathname,
    cart: JSON.parse(localStorage.getItem('paymentkuy_cart') || '[]'),
    products: [],
    selectedProduct: null,
    customerTransactions: JSON.parse(localStorage.getItem('paymentkuy_customer_transactions') || '[]'),
    merchant: null,
    notice: '',
    busy: false,
    checkout: null,
    checkoutTimer: null,
    paymentDeadline: null,
};

const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
}[character]));
const money = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
const date = (value) => value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const initials = (name = 'PaymentKuy') => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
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
        throw new Error(message);
    }
    return payload;
}

function go(path) {
    history.pushState({}, '', path);
    state.route = path;
    state.notice = '';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function notify(message, type = 'success') {
    const host = document.querySelector('#toast-host');
    if (!host) return;
    host.innerHTML = `<div class="toast toast-${type}">${esc(message)}</div>`;
    window.setTimeout(() => { if (host) host.innerHTML = ''; }, 3600);
}

function icon(name, size = 20) {
    const paths = {
        home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
        grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
        receipt: '<path d="M4 3h16v18l-3-2-3 2-3-2-3 2-4-2z"/><path d="M8 8h8M8 12h8M8 16h4"/>',
        shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
        wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 15h.01"/><path d="M6 5V3h12v2"/>',
        box: '<path d="m12 3 9 5-9 5-9-5z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
        brush: '<path d="m14 4 6 6-9.5 9.5a3.5 3.5 0 0 1-5-5L15 5"/><path d="m13 5 6 6M5 18c-1.5 0-2.5 1-2.5 2.5S3.5 23 5 23s2.5-1 2.5-2.5S6.5 18 5 18Z"/>',
        camera: '<path d="M14 5h-4L8 8H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-4z"/><circle cx="12" cy="14" r="3"/>',
        gavel: '<path d="m14 5 5 5M11 8l5-5 5 5-5 5M3 21l9-9M7 17l-3-3M12 22h10"/>',
        layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
        search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
        arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
        check: '<path d="m5 12 4 4L19 6"/>',
        lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
        menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        external: '<path d="M14 3h7v7m0-7-9 9"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
        copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
        key: '<circle cx="8" cy="15" r="4"/><path d="m10.85 12.15 8.15-8.15 3 3-2 2 2 2-3 3-2-2-3.32 3.32"/>',
        eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        webhook: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.5 6.6-4M8.7 13.5l6.6 4"/>',
    };
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
}

function brand() {
    return `<a class="brand" href="/" data-route="/"><span class="brand-mark">P</span><span>Payment<span class="brand-light">Kuy</span></span></a>`;
}

function header(active = '') {
    const links = [
        ['/', 'Beranda'], ['/catalog', 'Katalog'], ['/verify', 'Verifikasi'],
    ];
    return `<header class="topbar"><div class="topbar-inner">${brand()}<nav class="main-nav">${links.map(([url, label]) => `<a class="nav-link ${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}</nav><div class="header-actions"><a class="text-link customer-link" href="/customer/login" data-route="/customer/login">Masuk customer</a><a class="text-link merchant-link" href="/merchant/login" data-route="/merchant/login">Portal Merchant <span>${icon('arrow', 15)}</span></a><button class="icon-button mobile-menu" data-action="public-menu" aria-label="Menu">${icon('menu')}</button></div></div></header>`;
}

function footer() {
    return `<footer class="site-footer"><div class="footer-inner">${brand()}<span>© ${new Date().getFullYear()} PaymentKuy · Pembayaran digital yang aman untuk semua.</span><a href="/verify" data-route="/verify">Cek transaksi ${icon('arrow', 14)}</a></div></footer>`;
}

function shell(content, active = '') {
    return `${header(active)}<main>${content}</main>${footer()}<div id="toast-host" aria-live="polite"></div>`;
}

function customerDisplayName() {
    const savedName = localStorage.getItem('paymentkuy_customer_name');
    return localStorage.getItem('paymentkuy_customer_registered') === 'true' && savedName ? savedName : 'Zara Amalia';
}

function customerShell(content, active = '/customer/dashboard') {
    const name = customerDisplayName();
    const nav = [['/customer/dashboard', 'Dashboard Customer'], ['/catalog', 'Katalog Simulasi'], ['/customer/dashboard#transactions', 'Riwayat & Bukti Audit']];
    return `<div class="customer-app"><header class="merchant-dashboard-header customer-dashboard-header"><a class="landing-brand" href="/customer/dashboard" data-route="/customer/dashboard"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a><nav class="merchant-dashboard-nav">${nav.map(([url, label]) => `<a class="${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}</nav><div class="merchant-header-actions"><span class="merchant-account-chip">${icon('home', 16)} ${esc(name)} (Customer)</span><button class="merchant-logout" data-action="logout">${icon('external', 16)} Keluar</button></div></header>${content}<div id="toast-host" aria-live="polite"></div></div>`;
}

async function customerDashboard() {
    const name = customerDisplayName();
    const refs = state.customerTransactions.slice(-8).reverse();
    const transactions = (await Promise.all(refs.map(async (reference) => {
        try { return await api(`/sandbox/transactions/${encodeURIComponent(reference)}`); } catch { return null; }
    }))).filter(Boolean);
    const settled = transactions.filter((item) => item.status === 'settled');
    const total = settled.reduce((sum, item) => sum + Number(item.amount_idr || item.amount || 0), 0);
    const rows = transactions.map((item) => `<tr><td class="mono-text">${esc(item.reference)}</td><td>${esc(item.item_summary || item.merchant_name || 'Pesanan PaymentKuy')}</td><td>${esc(item.payment_method_label || '—')}</td><td>${money(item.amount_idr || item.amount)}</td><td>${statusBadge(item.status)}</td><td><a class="button button-soft button-small" href="/customer/audit/${encodeURIComponent(item.verify_reference || item.reference)}" data-route="/customer/audit/${encodeURIComponent(item.verify_reference || item.reference)}">Cek Bukti Audit</a></td></tr>`).join('');
    const body = `<main class="dashboard-content customer-dashboard-content"><div class="merchant-dashboard-heading"><div><h1>Dashboard ${esc(name)}</h1><p>Pantau riwayat pembelian UMKM Anda, lakukan simulasi checkout baru, dan verifikasi bukti transaksi di blockchain.</p></div><span class="merchant-sandbox-badge">${icon('shield', 16)} Akun Pembeli Terverifikasi</span></div><section class="merchant-metrics customer-metrics"><article><div>Total Transaksi Saya ${icon('receipt', 20)}</div><strong>${transactions.length} Transaksi</strong><small>Seluruh pembayaran tercatat</small></article><article><div>Total Belanja Simulasi ${icon('wallet', 20)}</div><strong>${money(total)}</strong><small>Dari transaksi berhasil</small></article><article><div>Bukti Audit On-Chain ${icon('check', 20)}</div><strong>${settled.length} Bukti</strong><small>Tercatat pada Ethereum Sepolia</small></article></section><section class="customer-catalog-cta"><span>${icon('box', 27)}</span><div><h2>Jelajahi Produk UMKM &amp; Uji Pembayaran</h2><p>Pilih produk lokal untuk mencoba pembayaran QRIS, Virtual Account, E-Wallet, maupun Kartu dengan tokenisasi.</p><a class="button button-primary" href="/catalog" data-route="/catalog">${icon('wallet', 17)} Buka Katalog Simulasi</a></div></section><section id="transactions" class="customer-history"><div class="merchant-transactions-heading"><h2>Riwayat Transaksi &amp; Bukti Pembelian Saya</h2><span>Privasi data kartu dilindungi tokenisasi UU PDP</span></div><div class="table-wrap"><table><thead><tr><th>ID Transaksi</th><th>Produk &amp; Toko UMKM</th><th>Metode Bayar</th><th>Nominal</th><th>Status</th><th>Bukti Audit</th></tr></thead><tbody>${rows || '<tr><td colspan="6"><div class="merchant-empty">Transaksi Anda akan tampil di sini setelah checkout.</div></td></tr>'}</tbody></table></div></section></main>`;
    app.innerHTML = customerShell(body);
}

async function customerAuditPage(reference) {
    const result = await api(`/verify/${encodeURIComponent(reference)}`);
    if (!result.found) { app.innerHTML = customerShell(`<main class="dashboard-content customer-audit-page">${emptyState('Bukti transaksi tidak ditemukan', 'Periksa kembali nomor transaksi yang dipilih.', '<a class="button button-primary" href="/customer/dashboard#transactions" data-route="/customer/dashboard#transactions">Kembali ke riwayat</a>')}</main>`); return; }
    const summary = result.summary || {};
    const blocks = result.audit_blocks || [];
    const detail = result.detail_payload || {};
    const blockchain = result.blockchain || {};
    const blockCards = blocks.map((block, index) => `<article class="customer-audit-block"><div><span>${icon('check', 16)}</span><strong>${esc(block.event_type || `Catatan ${index + 1}`)}</strong><small>${date(block.created_at)}</small></div><label>Hash Sebelumnya<code>${esc(block.prev_hash || 'Genesis')}</code></label><label>Hash Transaksi<code>${esc(block.current_hash || block.record_hash || '—')}</code></label></article>`).join('');
    const auditStatus = result.overall_valid ? '<span class="customer-audit-status valid">AUDIT VALID</span>' : '<span class="customer-audit-status invalid">PERLU DITINJAU</span>';
    const body = `<main class="dashboard-content customer-audit-page"><a class="customer-audit-back" href="/customer/dashboard#transactions" data-route="/customer/dashboard#transactions">← Kembali ke riwayat transaksi</a><div class="customer-audit-heading"><div><span class="eyebrow">PaymentKuy • Bukti Pembelian</span><h1>Detail Bukti Audit</h1><p>Verifikasi data pembayaran dan jejak pencatatannya.</p></div>${auditStatus}</div><section class="customer-audit-verdict ${result.overall_valid ? 'valid' : 'invalid'}"><span>${icon(result.overall_valid ? 'check' : 'shield', 22)}</span><div><h2>${esc(result.banner_title || result.verdict || 'Status Audit')}</h2><p>${result.overall_valid ? 'Rantai hash cocok dengan data transaksi yang tercatat.' : 'Sebagian data audit perlu ditinjau kembali.'}</p></div><b>${esc(result.connected_blocks || `${result.valid_blocks_count || 0}/${result.total_blocks_count || 0}`)} Blok Terhubung</b></section><section class="customer-audit-summary"><article><small>ID Transaksi</small><b class="mono-text">${esc(summary.transaction_reference || reference)}</b></article><article><small>Nomor Pesanan</small><b class="mono-text">${esc(summary.order_number || '—')}</b></article><article><small>Merchant</small><b>${esc(summary.merchant_name || 'Merchant UMKM')}</b></article><article><small>Metode Pembayaran</small><b>${esc(summary.payment_method_label || '—')}</b></article><article><small>Nominal</small><b>${money(summary.amount_idr || summary.amount)}</b></article><article><small>Status</small>${statusBadge(summary.status)}</article></section><div class="customer-audit-columns"><section class="dashboard-panel"><div class="panel-heading"><div><h2>Jejak Audit Transaksi</h2><p>${blocks.length} catatan membentuk rantai transaksi.</p></div></div>${blockCards || emptyState('Belum ada catatan audit', 'Jejak audit transaksi belum tersedia.')}</section><section class="dashboard-panel"><div class="panel-heading"><div><h2>Bukti Blockchain</h2><p>Informasi pencatatan Ethereum Sepolia.</p></div></div><div class="customer-chain-fields"><label>Jaringan<b>${esc(blockchain.network || 'Ethereum Sepolia Testnet')}</b></label><label>Nomor Blok<b>${esc(blockchain.block_number || 'Menunggu konfirmasi')}</b></label><label>Receipt Hash<code>${esc(blockchain.receipt_hash || detail.keccak256_receipt || 'Belum tersedia')}</code></label><label>Transaction Hash<code>${esc(blockchain.tx_hash || 'Belum tersedia')}</code></label></div>${blockchain.etherscan_url ? `<a class="button button-outline full-width" href="${esc(blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Buka di Etherscan ${icon('external', 15)}</a>` : ''}</section></div><details class="customer-payload-details"><summary>Lihat payload kriptografis ${icon('arrow', 15)}</summary><pre>${esc(JSON.stringify(detail, null, 2))}</pre></details><div class="compliance-note"><span>${icon('lock', 17)}</span><p>Data pribadi pembeli tidak dimuat ke blockchain. Yang dicatat adalah sidik jari kriptografis transaksi.</p></div></main>`;
    app.innerHTML = customerShell(body);
}

function statusBadge(status = 'pending') {
    const map = { settled: ['Berhasil', 'good'], confirmed: ['Terverifikasi', 'good'], pending: ['Menunggu', 'pending'], submitted: ['Diproses', 'pending'], expired: ['Kedaluwarsa', 'muted'], failed: ['Gagal', 'danger'] };
    const [label, color] = map[String(status).toLowerCase()] || [status, 'muted'];
    return `<span class="badge badge-${color}"><i></i>${esc(label)}</span>`;
}

function emptyState(title, description, action = '') {
    return `<div class="empty-state"><span class="empty-icon">${icon('receipt', 24)}</span><h3>${esc(title)}</h3><p>${esc(description)}</p>${action}</div>`;
}

function landingPage(overview = null) {
    const landingHeader = `<header class="landing-header"><div class="landing-header-inner"><a class="landing-brand" href="/" data-route="/"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a><nav><a href="/catalog" data-route="/catalog">${icon('lock', 15)} Simulasi Checkout</a><a href="/verify" data-route="/verify">${icon('lock', 15)} Portal Audit</a><a href="/merchant/login" data-route="/merchant/login">${icon('lock', 15)} Merchant API</a></nav><div class="landing-login"><a class="button landing-customer" href="/customer/login" data-route="/customer/login">Login Customer</a><a class="button landing-merchant" href="/merchant/login" data-route="/merchant/login">Login Merchant</a></div></div></header>`;
    const sectors = [
        ['coffee', 'F&B • Kedai', 'Kuliner', 'Terima pembayaran QRIS instan di meja kasir maupun pemesanan online dengan bukti settlement otomatis.'],
        ['hanger', 'Lokal • Artisan', 'Fashion & Kriya', 'Dukung transaksi kartu, e-wallet, dan Virtual Account untuk produk kreatif dan jenama lokal.'],
        ['tools', 'Agensi • Studio', 'Jasa Kreatif', 'Kirim tagihan proyek dan terima pelunasan klien dengan jejak audit digital yang terverifikasi.'],
        ['store', 'Toko • Grosir', 'Retail', 'Rekonsiliasi harian otomatis untuk toko modern dan jaringan ritel UMKM dengan webhook real-time.'],
    ];
    const sectorIcon = (name) => ({ coffee: '☕', hanger: '♧', tools: '⚒', store: '▤' })[name];
    return `${landingHeader}<main class="landing-page"><div class="locked-notice"><div><span>${icon('lock', 17)}</span>Akses Terkunci — Anda wajib Login sebagai Merchant atau Customer terlebih dahulu untuk membuka Simulasi Checkout, Portal Audit, dan Merchant API.</div><a href="/merchant/login" data-route="/merchant/login">Masuk Sekarang</a></div><section class="landing-hero"><div class="landing-hero-inner"><div class="landing-hero-copy"><span class="landing-kicker">${icon('shield', 16)} Payment Facilitator Berbasis Audit On-Chain • Ethereum Sepolia</span><h1>Terima Pembayaran Digital untuk Semua Jenis UMKM dengan Bukti Anti-Manipulasi</h1><p>Satu integrasi API untuk QRIS, Virtual Account, dan Kartu. Dilengkapi tokenisasi privasi UU PDP dan pencatatan bukti otomatis ke Ethereum Sepolia.</p><div class="landing-hero-actions"><a class="button landing-merchant" href="/merchant/login" data-route="/merchant/login">♙ &nbsp; Login Merchant</a><a class="button landing-customer" href="/customer/login" data-route="/customer/login">♙ &nbsp; Login Customer</a></div></div><article class="proof-flow"><div class="proof-flow-heading"><h2>${icon('receipt', 21)} Alur Bukti Transaksi Real-Time</h2><span class="valid-chip">● &nbsp; VALID</span></div><div class="proof-flow-row"><span class="proof-flow-icon">▦</span><div><b>1. Kanal Pembayaran Terpadu</b><small>QRIS, Virtual Account, Kartu</small></div><strong>Rp 85.000</strong></div><div class="proof-flow-row"><span class="proof-flow-icon">${icon('lock', 21)}</span><div><b>2. Tokenisasi Privasi UU PDP</b><small>Data sensitif disamarkan otomatis</small></div><strong class="proof-token">tok_53b4...</strong></div><div class="proof-flow-row proof-flow-chain"><span class="proof-flow-icon">⬡</span><div><b>3. Anchoring Ethereum Sepolia</b><small>Hash SHA-256 &amp; Keccak-256</small></div><strong>#12094415</strong></div></article></div></section><section class="sector-section"><div class="sector-heading"><h2>Dirancang untuk Berbagai Sektor UMKM Indonesia</h2><span>4 Sektor Utama Terintegrasi</span></div><div class="sector-grid">${sectors.map(([symbol, label, title, description]) => `<article class="sector-card"><div class="sector-card-top"><span>${sectorIcon(symbol)}</span><small>${label}</small></div><h3>${title}</h3><p>${description}</p></article>`).join('')}</div></section></main><footer class="landing-footer"><span>PaymentKuy © ${new Date().getFullYear()} • Infrastruktur Payment Facilitator &amp; Audit On-Chain</span><b>Kepatuhan UU PDP &amp; UU P2SK</b></footer><div id="toast-host" aria-live="polite"></div>`;
}

function authPage(mode = 'login') {
    const register = mode === 'register';
    const fields = register
        ? `<label>Nama Usaha / Toko<input name="business_name" required placeholder="Kopi &amp; Kriya Nusantara"></label><label>Kategori Usaha<select name="business_category" required><option value="Kopi & Kuliner">Kopi &amp; Kuliner</option><option value="Fashion & Kriya">Fashion &amp; Kriya</option><option value="Jasa & Digital">Jasa &amp; Digital</option></select></label><label>Email Bisnis<input type="email" name="email" required placeholder="pemilik@kopikriya.id"></label><label>Nomor Rekening Pencairan / Settlement</label><div class="merchant-bank-fields"><select name="bank_name" aria-label="Nama bank"><option>BCA</option><option>Mandiri</option><option>BNI</option><option>BRI</option></select><input name="bank_account_number" required inputmode="numeric" placeholder="5420881920" aria-label="Nomor rekening"></div><small class="merchant-form-hint">Dana hasil transaksi akan dicairkan ke rekening terverifikasi ini.</small><div class="merchant-privacy-note">${icon('shield', 19)}<span>Data usaha Anda dilindungi enkripsi sesuai UU PDP dan langsung terhubung ke mode Sandbox Ethereum Sepolia.</span></div>`
        : `<label>Email<input type="email" name="email" placeholder="pemilik@kopikriya.id"></label><label class="merchant-password-label"><span>Kata Sandi</span><a href="#forgot" data-action="forgot-password">Lupa Kata Sandi?</a></label><div class="merchant-password-field"><span>${icon('lock', 18)}</span><input type="password" name="password" placeholder="Masukkan kata sandi"><button type="button" data-action="toggle-password" aria-label="Tampilkan kata sandi">${icon('eye', 18)}</button></div>`;
    return `<main class="merchant-auth-screen"><header class="merchant-auth-header"><a class="landing-brand" href="/" data-route="/"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a><a href="/" data-route="/">← Kembali ke Beranda</a></header><section class="merchant-auth-card ${register ? 'is-register' : ''}">${register ? '<span class="privacy-pill">Aktivasi Sandbox Instan</span>' : ''}<h1>${register ? 'Daftar Akun Merchant UMKM Baru' : 'Masuk ke PaymentKuy'}</h1><p class="merchant-auth-description">${register ? 'Lengkapi profil usaha Anda untuk langsung mendapatkan API Key Sandbox dan dashboard settlement.' : 'Pilih peran akun Anda untuk mengakses dashboard dan fitur yang sesuai.'}</p>${!register ? `<div class="role-switch"><span>Masuk sebagai Merchant</span><a href="/customer/login" data-route="/customer/login">Masuk sebagai Customer</a></div>` : ''}<form id="merchant-auth-form" class="merchant-auth-form">${fields}<button class="button landing-merchant full-width" type="submit">${register ? `${icon('key', 18)} &nbsp; Buat Akun &amp; Dapatkan API Key` : 'Masuk'}</button></form>${!register ? `<div class="merchant-auth-bottom"><span>Belum punya akun UMKM?</span><a href="/merchant/register" data-route="/merchant/register">Daftar Merchant Baru</a></div>` : ''}</section>${register ? `<footer class="merchant-auth-footer">PaymentKuy © ${new Date().getFullYear()} • Onboarding Merchant UMKM</footer>` : ''}<div id="toast-host" aria-live="polite"></div></main>`;
}
function customerAuthPage(mode = 'login') {
    const register = mode === 'register';
    const fields = register ? `<label>Nama Lengkap<input name="name" required placeholder="Zara Amalia"></label><label>Email<input type="email" name="email" required placeholder="zaramalia@email.id"></label><label>Nomor HP / WhatsApp<input name="phone" required placeholder="0812-3456-7890"></label><label>Kata Sandi<input type="password" name="password" required placeholder="Masukkan kata sandi"></label>` : `<label>Email Customer<input type="email" name="email" placeholder="zaramalia@email.id"></label><label>Kata Sandi<input type="password" name="password" placeholder="Masukkan kata sandi"></label>`;
    return `<main class="customer-auth-screen"><header class="customer-auth-header"><a class="landing-brand" href="/" data-route="/"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a><a href="${register ? '/customer/login' : '/'}" data-route="${register ? '/customer/login' : '/'}">${register ? '← Sudah Punya Akun? Masuk' : '← Kembali ke Beranda'}</a></header><section class="customer-auth-card ${register ? 'is-register' : ''}">${register ? '<span class="privacy-pill">Akun Pembeli Terlindungi UU PDP</span>' : ''}<h1>${register ? 'Daftar Akun Customer Baru' : 'Masuk sebagai Customer'}</h1><p class="customer-auth-description">${register ? 'Buat akun pembeli untuk menguji checkout di katalog UMKM dan menyimpan riwayat bukti audit transaksi Anda.' : 'Masuk untuk berbelanja di katalog simulasi UMKM, menguji pembayaran, dan memeriksa bukti audit transaksi Anda.'}</p>${!register ? `<div class="role-switch"><a href="/merchant/login" data-route="/merchant/login">Masuk sebagai Merchant</a><span>Masuk sebagai Customer</span></div>` : ''}<form id="customer-auth-form" class="customer-auth-form">${fields}${register ? '<div class="privacy-note">🛡 &nbsp; Data pribadi Anda ditokenisasi sesuai UU PDP dan tidak pernah dipublikasikan ke jaringan blockchain.</div>' : ''}<button class="button landing-merchant full-width" type="submit">${register ? '♙ &nbsp; Buat Akun Customer' : 'Masuk ke Dashboard Customer'}</button></form>${!register ? `<div class="customer-auth-bottom"><span>Belum punya akun Customer?</span><a href="/customer/register" data-route="/customer/register">Daftar Customer Baru</a></div>` : ''}</section><footer class="customer-auth-footer">PaymentKuy © ${new Date().getFullYear()} • Keamanan Akses Berbasis Role &amp; Patuh UU PDP</footer><div id="toast-host" aria-live="polite"></div></main>`;
}

function sidebar(active, merchantName = 'Merchant') {
    const links = [['/merchant/dashboard', 'home', 'Ringkasan'], ['/merchant/products', 'box', 'Katalog produk'], ['/merchant/transactions', 'receipt', 'Transaksi'], ['/merchant/settlement', 'wallet', 'Pencairan dana'], ['/merchant/audit', 'shield', 'Audit trail']];
    return `<aside class="dashboard-sidebar"><div class="sidebar-brand">${brand()}</div><span class="sidebar-label">MENU UTAMA</span><nav class="sidebar-nav">${links.map(([url, ico, label]) => `<a href="${url}" data-route="${url}" class="sidebar-link ${active === url ? 'active' : ''}">${icon(ico, 18)}<span>${label}</span></a>`).join('')}</nav><div class="sidebar-bottom"><div class="sidebar-help"><span>${icon('shield', 17)}</span><b>Butuh bantuan?</b><small>Tim kami siap membantu.</small><a href="mailto:bantuan@paymentkuy.id">Hubungi kami ${icon('arrow', 13)}</a></div><button class="sidebar-user" data-action="logout"><span class="user-avatar">${esc(initials(merchantName))}</span><span><b>${esc(merchantName)}</b><small>Merchant sandbox</small></span><span class="user-menu">···</span></button></div></aside>`;
}

function dashboardShell(active, title, subtitle, body, merchantName) {
    const nav = [['/merchant/dashboard', 'Merchant API'], ['/merchant/settlement', 'Settlement & Pencairan'], ['/merchant/audit', 'Verifikasi Audit']];
    const secondaryHeading = ['/merchant/products', '/merchant/transactions'].includes(active) ? `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div></div>` : '';
    return `<div class="dashboard-layout"><header class="merchant-dashboard-header"><a class="landing-brand" href="/merchant/dashboard" data-route="/merchant/dashboard"><span class="landing-brand-mark">${icon('shield', 20)}</span><b>PaymentKuy</b></a><nav class="merchant-dashboard-nav">${nav.map(([url, label]) => `<a class="${active === url ? 'active' : ''}" href="${url}" data-route="${url}">${label}</a>`).join('')}</nav><div class="merchant-header-actions"><span class="merchant-account-chip">${icon('box', 16)} ${esc(merchantName || 'Merchant')} (Merchant)</span><button class="merchant-logout" data-action="logout">${icon('external', 16)} Keluar</button></div></header><main class="dashboard-content">${secondaryHeading}${body}</main><div id="toast-host" aria-live="polite"></div></div>`;
}
async function requireMerchant() {
    if (!state.token) { go('/merchant/login'); return null; }
    try {
        const data = await api('/merchant/profile');
        state.merchant = data;
        return data;
    } catch (error) {
        if (/unauthenticated|unauthorized|merchant/i.test(error.message)) {
            localStorage.removeItem('paymentkuy_token'); state.token = ''; go('/merchant/login'); return null;
        }
        throw error;
    }
}

function statCard(label, value, caption, type = 'blue', iconName = 'grid') {
    return `<article class="stat-card"><div class="stat-card-top"><span>${esc(label)}</span><span class="stat-icon stat-${type}">${icon(iconName, 17)}</span></div><strong>${value}</strong><small>${esc(caption)}</small></article>`;
}

function transactionsTable(rows = [], withAction = true) {
    if (!rows.length) return emptyState('Belum ada transaksi', 'Transaksi terbaru akan muncul di sini setelah customer melakukan pembayaran.');
    return `<div class="table-wrap"><table><thead><tr><th>TRANSAKSI</th><th>PEMBELI / PESANAN</th><th>METODE</th><th>NOMINAL</th><th>STATUS</th><th>TANGGAL</th>${withAction ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((row) => `<tr><td><b class="mono-text">${esc(row.reference || row.order_number || '—')}</b><small>${esc(row.order_number || '')}</small></td><td><b>${esc(row.buyer_name || row.customer?.name || 'Guest Customer')}</b><small>${esc(row.item_summary || row.order?.notes || 'Pesanan PaymentKuy')}</small></td><td>${esc(row.payment_method_label || '—')}</td><td><b>${money(row.amount_idr || row.amount)}</b></td><td>${statusBadge(row.status)}</td><td>${date(row.paid_at || row.created_at)}</td>${withAction ? `<td><a class="table-action" href="/verify/${encodeURIComponent(row.verify_reference || row.reference || '')}" data-route="/verify/${encodeURIComponent(row.verify_reference || row.reference || '')}">Detail</a></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}

async function merchantDashboard() {
    const data = await requireMerchant(); if (!data) return;
    const stats = data.stats || {};
    const merchantName = data.merchant?.name || 'Merchant';
    const credentials = data.credentials || {};
    const recent = data.recent_transactions || [];
    const rows = recent.slice(0, 3).map((row) => `<tr><td class="mono-text">${esc(row.reference || '—')}</td><td>${esc(row.buyer_name || 'Guest Customer')} • ${esc(row.item_summary || 'Pesanan PaymentKuy')}</td><td>${esc(row.payment_method_label || '—')}</td><td><b>${money(row.amount_idr || row.amount)}</b></td><td>${statusBadge(row.status)}</td><td><a class="merchant-audit-button" href="/merchant/audit?ref=${encodeURIComponent(row.reference || '')}" data-route="/merchant/audit?ref=${encodeURIComponent(row.reference || '')}">${icon('shield', 14)} Verifikasi Audit</a></td></tr>`).join('');
    const body = `<div class="merchant-dashboard-heading"><div><h1>Merchant ${esc(merchantName)}</h1><p>Kelola kunci integrasi API, pantau settlement transaksi UMKM, dan verifikasi bukti on-chain.</p></div><span class="merchant-sandbox-badge">⚗ &nbsp; Mode Sandbox Aktif</span></div><section class="merchant-metrics"><article><div>Volume Transaksi ${icon('wallet', 20)}</div><strong>${money(stats.gross_volume_idr)}</strong><small>Akumulasi bulan berjalan (Sandbox)</small></article><article><div>Transaksi Berhasil ${icon('check', 20)}</div><strong>${Number(stats.settled_count || 0)} Transaksi</strong><small>Tingkat keberhasilan settlement ${Number(stats.settlement_success_rate || 0).toLocaleString('id-ID')}%</small></article><article><div>Bukti On-Chain ${icon('box', 20)}</div><strong>${Number(stats.receipts_confirmed || 0)} Bukti</strong><small>${Number(stats.on_chain_coverage_percent || 0)}% ter-anchor ke Ethereum Sepolia</small></article></section><section class="merchant-credentials"><div class="merchant-credentials-heading"><h2>${icon('grid', 22)} Kredensial API &amp; Webhook Merchant</h2><span>Merchant ID: ${esc(credentials.merchant_id || data.merchant?.merchant_code || '—')}</span></div><div class="credential-grid"><div><span>Merchant Server Key</span><code>${esc(credentials.server_key || data.merchant?.api_key_hint || '—')}</code><button data-action="copy" data-copy="${esc(credentials.server_key || '')}" aria-label="Salin Merchant Server Key">${icon('copy', 17)}</button></div><div><span>Snap Client Key</span><code>${esc(credentials.snap_client_key || '—')}</code><button data-action="copy" data-copy="${esc(credentials.snap_client_key || '')}" aria-label="Salin Snap Client Key">${icon('copy', 17)}</button></div><div><span>URL Webhook</span><code>${esc(credentials.webhook_url || '—')}</code><button data-action="copy" data-copy="${esc(credentials.webhook_url || '')}" aria-label="Salin URL Webhook">${icon('copy', 17)}</button></div></div></section><section class="merchant-transactions"><div class="merchant-transactions-heading"><h2>Riwayat 3 Transaksi Terakhir</h2><a href="/merchant/transactions" data-route="/merchant/transactions">Lihat semua transaksi →</a></div><div class="table-wrap"><table><thead><tr><th>ID Transaksi</th><th>Pembeli &amp; Produk</th><th>Metode</th><th>Nominal</th><th>Status</th><th>Audit On-Chain</th></tr></thead><tbody>${rows || '<tr><td colspan="6"><div class="merchant-empty">Belum ada transaksi tercatat. Transaksi terbaru akan muncul di sini.</div></td></tr>'}</tbody></table></div></section>`;
    app.innerHTML = dashboardShell('/merchant/dashboard', 'Merchant API', '', body, merchantName);
}
async function merchantTransactions() {
    const data = await requireMerchant(); if (!data) return;
    const result = await api('/merchant/transactions?per_page=20');
    const body = `<section class="dashboard-panel"><div class="panel-heading"><div><h2>Semua transaksi</h2><p>Riwayat transaksi pembayaran toko.</p></div><label class="search-field">${icon('search', 16)}<input id="transaction-filter" placeholder="Cari referensi"></label></div>${transactionsTable(result.data || [], true)}</section>`;
    app.innerHTML = dashboardShell('/merchant/transactions', 'Transaksi', 'Seluruh pembayaran customer tercatat di sini.', body, data.merchant?.name);
}

function productCard(product, merchant = false) {
    const imageUrl = productImageUrl(product); const visual = imageUrl ? `<img src="${esc(imageUrl)}" alt="${esc(product.name)}" loading="lazy">` : `<div class="product-placeholder ${esc(product.category || 'kuliner')}"><span>${esc(product.icon || '✦')}</span></div>`;
    return `<article class="product-card"><div class="product-image">${visual}${merchant ? `<span class="product-stock">${Number(product.stock || 0)} stok</span>` : `<span class="product-category">${esc(product.category_label || product.category || 'Produk lokal')}</span>`}</div><div class="product-card-content"><small>${esc(product.store_label || product.merchant?.name || 'PaymentKuy UMKM')}</small><h3>${esc(product.name)}</h3><p>${esc(product.description || 'Produk pilihan dari usaha lokal Indonesia.')}</p><div class="product-card-bottom"><strong>${money(product.price_idr || product.price)}</strong>${merchant ? `<button class="button button-soft button-small" data-action="edit-product" data-id="${esc(product.uuid)}">Kelola</button>` : `<button class="button button-soft button-small" data-action="add-cart" data-id="${esc(product.uuid)}" ${Number(product.stock || 0) < 1 ? 'disabled' : ''}>${Number(product.stock || 0) < 1 ? 'Stok habis' : `Tambah ${icon('plus', 15)}`}</button>`}</div></div></article>`;
}

async function merchantProducts() {
    const data = await requireMerchant(); if (!data) return;
    const result = await api('/merchant/products');
    const cards = result.products?.length ? `<div class="product-grid merchant-product-grid">${result.products.map((product) => productCard(product, true)).join('')}</div>` : emptyState('Katalogmu masih kosong', 'Tambahkan produk pertama untuk mulai menjual.', '<button class="button button-primary" data-action="show-product-form">Tambah produk</button>');
    const body = `<section class="dashboard-panel"><div class="panel-heading"><div><h2>Produk toko</h2><p>Kelola katalog yang terlihat oleh customer.</p></div><button class="button button-primary button-small" data-action="show-product-form">${icon('plus', 15)} Tambah produk</button></div><div id="product-form-host"></div>${cards}</section>`;
    app.innerHTML = dashboardShell('/merchant/products', 'Katalog produk', 'Kelola produk dan stok yang tersedia di katalog.', body, data.merchant?.name);
}

function productForm(product = {}) {
    return `<form id="product-form" class="product-edit-form"><div class="panel-heading"><div><h3>${product.uuid ? 'Ubah informasi produk' : 'Tambah produk baru'}</h3><p>Informasi produk langsung tampil pada katalog customer.</p></div><button type="button" class="icon-button" data-action="hide-product-form">×</button></div><input type="hidden" name="uuid" value="${esc(product.uuid || '')}"><div class="form-grid"><label>Nama produk<input name="name" required value="${esc(product.name || '')}" placeholder="Contoh: Kopi Susu Gula Aren"></label><label>SKU<input name="sku" required value="${esc(product.sku || '')}" ${product.uuid ? 'disabled' : ''} placeholder="KOPI-001"></label><label>Harga (IDR)<input name="price" type="number" required min="1000" value="${esc(product.price || '')}" placeholder="35000"></label><label>Stok<input name="stock" type="number" min="0" value="${esc(product.stock ?? 20)}"></label><label>Kategori<select name="category"><option value="kuliner">Kopi &amp; Kuliner</option><option value="fashion">Fashion &amp; Kriya</option><option value="jasa">Jasa &amp; Digital</option></select></label><label>URL gambar<input name="image_url" value="${esc(product.image_url || '')}" placeholder="https://..."></label><label class="span-two">Deskripsi<textarea name="description" rows="2" placeholder="Ceritakan produkmu">${esc(product.description || '')}</textarea></label></div><div class="form-actions"><button type="button" class="button button-outline" data-action="hide-product-form">Batal</button><button class="button button-primary" type="submit">Simpan produk</button></div></form>`;
}

async function merchantSettlement() {
    const data = await requireMerchant(); if (!data) return;
    const result = await api('/merchant/settlement');
    const balance = result.balance || {};
    const bank = result.bank || {};
    const webhook = result.webhook || {};
    const body = `<div class="merchant-page-heading"><div><h1>Pencairan Dana &amp; Pengaturan Toko</h1></div><span class="merchant-sandbox-badge">⚗ &nbsp; Mode Sandbox Aktif</span></div><div class="settlement-design-grid"><section class="settlement-design-card"><div class="settlement-design-card-heading"><h2>${icon('wallet', 21)} Saldo Siap Cair (Settlement)</h2><span class="merchant-status-pill">Terverifikasi</span></div><div class="settlement-balance-box"><div><span>Total Saldo Tersedia</span><strong>${money(balance.available_balance_idr)}</strong></div><button class="button landing-merchant" data-action="disburse" ${Number(balance.available_balance_idr || 0) < 1000 ? 'disabled' : ''}>Cairkan Dana Sekarang</button></div><h3>Rekening Bank UMKM &amp; Jadwal Transfer</h3><div class="merchant-bank-summary"><div><span>Bank &amp; Nomor Rekening</span><b>${esc(bank.bank_name || '—')} &nbsp;•&nbsp; ${esc(bank.bank_account_number || 'Belum diatur')}</b></div><div><span>Nama Pemilik Rekening</span><b>${esc(bank.bank_account_holder || data.merchant?.name || '—')}</b></div><div><span>Jadwal Transfer Otomatis</span><b>${esc(bank.settlement_schedule || 'Otomatis Harian • 17:00 WIB')}</b></div></div></section><section class="settlement-design-card webhook-design-card"><div class="settlement-design-card-heading"><h2>${icon('webhook', 21)} Pengaturan Webhook Notifikasi</h2></div><form id="webhook-form" class="merchant-webhook-form"><label>Endpoint URL Webhook<input type="url" name="webhook_url" required value="${esc(webhook.webhook_url || '')}" placeholder="https://api.tokomu.id/webhooks/paymentkuy"></label><div class="merchant-webhook-events"><span class="merchant-field-label">Event Notifikasi Aktif</span>${(webhook.supported_events || []).map((event) => `<label class="merchant-webhook-event"><input type="checkbox" name="events" value="${esc(event.key)}" ${(webhook.events || []).includes(event.key) ? 'checked' : ''}><span><b>${esc(event.key)}</b><small>${esc(event.description)}</small></span><i>${icon('check', 13)}</i></label>`).join('')}</div><button class="button landing-merchant full-width" type="submit">Simpan Pengaturan Webhook</button></form></section></div>`;
    app.innerHTML = dashboardShell('/merchant/settlement', 'Settlement & Pencairan', '', body, data.merchant?.name);
}
async function merchantAudit() {
    const profile = await requireMerchant(); if (!profile) return;
    const rows = profile.recent_transactions || [];
    const requestedReference = new URLSearchParams(location.search).get('ref') || rows[0]?.reference || '';
    let audit = null;
    let auditError = '';
    if (requestedReference) {
        try { audit = await api(`/verify/${encodeURIComponent(requestedReference)}`); }
        catch (error) { auditError = error.message; }
    }
    const blocks = (audit?.audit_blocks || []).map((block) => `<article class="hash-audit-card"><div class="hash-audit-title"><code>${esc(block.event_type)}</code><span class="${block.is_valid ? 'audit-valid' : 'audit-pending'}">${esc(block.status_badge || 'PENDING')}</span></div><div class="hash-audit-detail"><span>Waktu Pencatatan</span><code>${date(block.recorded_at)}</code></div><div class="hash-audit-detail hash-detail-stack"><span>${esc(block.prev_hash_label || 'Previous Hash')}</span><code>${esc(block.prev_hash || '—')}</code></div><div class="hash-audit-detail hash-detail-stack"><span>Current SHA-256 Hash</span><code>${esc(block.current_hash || '—')}</code></div></article>`).join('');
    const chain = audit?.blockchain;
    const body = `<div class="merchant-page-heading"><div><h1>Verifikasi Audit Transaksi Toko</h1><p>Periksa integritas rantai hash SHA-256 dan bukti pencatatan Smart Contract Ethereum Sepolia untuk seluruh transaksi masuk toko Anda.</p></div><span class="merchant-sandbox-badge">⚗ &nbsp; Mode Sandbox Aktif</span></div><form class="merchant-audit-search" id="merchant-audit-search"><span>${icon('search', 22)}</span><input name="reference" value="${esc(requestedReference)}" placeholder="Masukkan ID Transaksi (TRX-...)" aria-label="ID transaksi untuk diverifikasi"><button class="button landing-merchant" type="submit">${icon('shield', 16)} Verifikasi Transaksi</button></form>${audit ? `<section class="audit-integrity-banner ${audit.overall_valid ? 'valid' : 'invalid'}"><span>${icon(audit.overall_valid ? 'check' : 'shield', 24)}</span><div><b>${esc(audit.banner_title || 'Status Verifikasi Audit')}</b><p>${audit.overall_valid ? 'Seluruh rantai hash SHA-256 cocok dengan receipt yang tercatat permanen pada blockchain.' : 'Audit memerlukan pemeriksaan lebih lanjut. Periksa status transaksi dan hash yang ditampilkan.'}</p></div><code>${esc(audit.connected_blocks || `${audit.valid_blocks_count}/${audit.total_blocks_count}`)} Blok Terhubung</code></section><section class="merchant-hash-section"><h2>Rantai Hash SHA-256 (Audit Trail)</h2><div class="hash-chain-grid">${blocks || '<div class="merchant-empty">Belum ada catatan audit untuk transaksi ini.</div>'}</div></section><section class="merchant-chain-card"><div class="merchant-chain-heading"><span>${icon('box', 24)}</span><div><h2>Smart Contract Ethereum Sepolia</h2><p>Bukti kriptografi permanen yang tidak dapat diubah oleh pihak mana pun</p></div><a class="button landing-customer" href="/merchant/audit/payload/${encodeURIComponent(requestedReference)}" data-route="/merchant/audit/payload/${encodeURIComponent(requestedReference)}">Inspeksi Payload JSON ${icon('external', 15)}</a></div><div class="merchant-chain-meta"><div><span>Alamat Kontrak</span><code>${esc(chain?.contract_address || '—')}</code></div><div><span>Keccak-256 Receipt Hash</span><code>${esc(chain?.receipt_hash || 'Menunggu receipt blockchain')}</code></div><div><span>Nomor Blok</span><code>${esc(chain?.block_number ? `#${chain.block_number}` : '—')}</code></div></div></section>` : `<div class="merchant-audit-feedback ${auditError ? 'error' : ''}">${esc(auditError || 'Masukkan ID transaksi untuk memeriksa bukti audit.')}</div>`}`;
    app.innerHTML = dashboardShell('/merchant/audit', 'Verifikasi Audit', '', body, profile.merchant?.name);
}
async function merchantPayloadDetail(reference) {
    const profile = await requireMerchant(); if (!profile) return;
    const result = await api(`/verify/${encodeURIComponent(reference)}`);
    const payload = result.detail_payload || {};
    const blockchain = result.blockchain || {};
    const payloadJson = JSON.stringify(payload, null, 2);
    const body = `<main class="merchant-payload-screen"><a class="payload-back-link" href="/merchant/audit?ref=${encodeURIComponent(reference)}" data-route="/merchant/audit?ref=${encodeURIComponent(reference)}">${icon('arrow', 18)} Kembali ke Verifikasi Audit Merchant</a><header class="payload-page-heading"><div><h1>Inspeksi Payload Kriptografi &amp; Sepolia Etherscan</h1></div><span class="payload-confirmed ${result.overall_valid ? '' : 'is-warning'}">${icon(result.overall_valid ? 'check' : 'shield', 17)} ${result.overall_valid ? 'CONFIRMED • Finalized on Sepolia' : 'AUDIT PERLU DITINJAU'}</span></header><div class="payload-inspection-grid"><section class="payload-json-card"><div class="payload-json-heading"><h2>{ } &nbsp; Payload Kriptografis Terverifikasi (JSON)</h2><button data-action="copy" data-copy="${esc(payloadJson)}">${icon('copy', 16)} Salin JSON</button></div><pre>${esc(payloadJson)}</pre></section><section class="payload-chain-detail"><h2>Rincian Transaksi Ethereum Sepolia</h2><div class="payload-chain-info"><div><span>Jaringan</span><b>${esc(blockchain.network || 'Ethereum Sepolia Testnet')}</b></div><div><span>Nomor Blok</span><b>${esc(blockchain.block_number || payload.sepolia_block || '—')}</b></div><div><span>Gas Used</span><b>${esc(blockchain.gas_used || '—')} units</b></div><div><span>Gas Fee</span><b>${esc(blockchain.gas_fee || '—')} SepoliaETH</b></div><div class="payload-tx-hash"><span>Transaction Hash (Sepolia)</span><code>${esc(blockchain.tx_hash || 'Belum tersedia')}</code></div></div>${blockchain.etherscan_url ? `<a class="button landing-merchant" href="${esc(blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Buka di Sepolia Etherscan ${icon('external', 16)}</a>` : ''}</section></div></main><div id="toast-host" aria-live="polite"></div>`;
    app.innerHTML = body;
}
function cartTotal() { return state.cart.reduce((total, item) => total + Number(item.product.price_idr || item.product.price) * item.quantity, 0); }
function saveCart() { localStorage.setItem('paymentkuy_cart', JSON.stringify(state.cart)); }
function rememberCustomerTransaction(reference) {
    state.customerTransactions = [...new Set([...state.customerTransactions, reference])].slice(-12);
    localStorage.setItem('paymentkuy_customer_transactions', JSON.stringify(state.customerTransactions));
}

function updateInvoiceSummary() {
    const amount = document.querySelector('#invoice-amount');
    const reference = document.querySelector('#invoice-reference');
    const amountLabel = document.querySelector('#invoice-summary-amount');
    const referenceLabel = document.querySelector('#invoice-summary-reference');
    if (amountLabel && amount) { amountLabel.textContent = money(Number(String(amount.value).replace(/\D/g, ''))); }
    if (referenceLabel && reference) { referenceLabel.textContent = reference.value || 'Custom Invoice'; }
}

async function catalogPage(category = '') {
    const query = category && category !== 'invoice' ? `?category=${encodeURIComponent(category)}` : '';
    const data = await api(`/products${query}`);
    state.products = data.products || [];
    const categories = [['kuliner', 'Kopi & Kuliner'], ['fashion', 'Fashion & Kriya'], ['jasa', 'Jasa & Digital'], ['invoice', 'Input Nominal Bebas']];
    const tabs = categories.map(([key, label]) => `<a class="${category === key ? 'active' : ''}" href="/catalog?category=${key}" data-category="${key}">${label}</a>`).join('');
    if (category === 'invoice') {
        const customerName = customerDisplayName();
        const invoiceRef = `INV-UMKM-${new Date().toISOString().slice(0,10).replaceAll('-', '')}`;
        const body = `<main class="dashboard-content customer-dashboard-content"><div class="page-heading"><div><h1>Katalog Simulasi Produk UMKM</h1><p>Input Nominal Bebas / Custom Invoice dan buat tagihan cepat tanpa katalog.</p></div></div><nav class="customer-category-tabs">${tabs}</nav><div class="invoice-workspace"><section class="dashboard-panel"><h2>${icon('receipt', 22)} Kasir Instan &amp; Custom Invoice</h2><form id="invoice-form" class="customer-invoice-form"><label>Nominal Tagihan (Rupiah)<div class="invoice-amount-field"><span>Rp</span><input id="invoice-amount" name="amount" type="text" inputmode="numeric" required value="150.000"></div></label><div class="invoice-presets">Nominal Cepat: ${[50000,100000,150000,500000].map((amount) => `<button type="button" class="${amount === 150000 ? 'active' : ''}" data-action="invoice-preset" data-amount="${amount}">${money(amount)}</button>`).join('')}</div><label>Catatan Pembayaran<input id="invoice-notes" name="notes" value="Pembayaran Pesanan Kustom — ${esc(customerName)}"></label><label>Nomor Referensi / Invoice (Opsional)<input id="invoice-reference" name="invoice_number" value="${invoiceRef}"></label><button class="button button-primary full-width" type="submit">Buat Tagihan &amp; Lanjut Bayar ${icon('arrow',16)}</button></form></section><aside class="dashboard-panel"><h2>Ringkasan Tagihan Instan</h2><div class="invoice-summary-box"><span>Merchant</span><b>PaymentKuy UMKM</b><span>Referensi</span><b id="invoice-summary-reference">${invoiceRef}</b><div class="invoice-summary-total"><span>Total Tagihan</span><strong id="invoice-summary-amount">${money(150000)}</strong></div></div><p>Pembeli dapat membayar menggunakan Kartu Kredit/Debit, QRIS Instan, Virtual Account, maupun E-Wallet tanpa registrasi akun.</p></aside></div></main>`;
        app.innerHTML = customerShell(body, '/catalog');
        document.querySelectorAll('.invoice-presets button').forEach((preset) => {
            preset.addEventListener('click', () => {
                const amount = document.querySelector('#invoice-amount');
                if (!amount) { return; }
                amount.value = Number(preset.dataset.amount).toLocaleString('id-ID');
                updateInvoiceSummary();
                document.querySelectorAll('.invoice-presets button').forEach((option) => {
                    const isSelected = option === preset;
                    option.classList.toggle('active', isSelected);
                    option.setAttribute('aria-pressed', String(isSelected));
                });
            });
        });
        document.querySelector('#invoice-amount')?.addEventListener('input', (event) => {
            const digits = event.target.value.replace(/\D/g, '');
            if (digits) { event.target.value = Number(digits).toLocaleString('id-ID'); }
            updateInvoiceSummary();
        });
        document.querySelector('#invoice-reference')?.addEventListener('input', updateInvoiceSummary);
        return;
    }
    const cards = state.products.map((product) => {
        const chosen = state.selectedProduct?.uuid === product.uuid;
        if (product.category === 'jasa') {
            const serviceIcons = {
                'Jasa Desain Logo UMKM': 'brush',
                'Paket Foto Produk Katalog': 'camera',
                'Konsultasi Pajak & Legalitas': 'gavel',
                'Pembuatan Website Toko': 'layout',
            };
            const serviceIcon = serviceIcons[product.name] || 'grid';
            return `<article class="customer-product-card customer-service-card ${chosen ? 'is-selected' : ''}"><div class="service-product-top"><span class="service-product-icon">${icon(serviceIcon, 30)}</span>${chosen ? '<span class="service-selected-pill">✓ Dipilih</span>' : ''}</div><small>${esc(product.store_label || product.merchant?.name || 'UMKM Lokal')}</small><h2>${esc(product.name)}</h2><p>${esc(product.description || 'Layanan profesional untuk mendukung usaha lokal.')}</p><strong>${money(product.price_idr || product.price)}</strong><button class="button button-primary full-width" data-action="select-product" data-id="${esc(product.uuid)}">${chosen ? 'Dipilih' : 'Beli Sekarang'}</button></article>`;
        }
        const imageUrl = productImageUrl(product); const visual = imageUrl ? `<img src="${esc(imageUrl)}" alt="${esc(product.name)}" loading="lazy">` : `<div class="customer-product-placeholder">${icon(product.category === 'jasa' ? 'grid' : 'box', 36)}</div>`;
        return `<article class="customer-product-card ${chosen ? 'is-selected' : ''}"><div class="customer-product-image">${visual}${chosen ? '<span class="selected-pill">✓ Dipilih</span>' : ''}</div><small>${esc(product.store_label || product.merchant?.name || 'UMKM Lokal')}</small><h2>${esc(product.name)}</h2><strong>${money(product.price_idr || product.price)}</strong><button class="button button-primary full-width" data-action="select-product" data-id="${esc(product.uuid)}">${chosen ? 'Dipilih' : 'Beli Sekarang'}</button></article>`;
    }).join('');
    const body = `<div class="customer-catalog-notice">${icon('wallet', 20)} Katalog Simulasi Pembeli — Pilih salah satu produk UMKM di bawah untuk menguji pembayaran dan cek bukti auditnya.</div><main class="dashboard-content customer-dashboard-content"><div class="customer-catalog-heading"><h1>Katalog Simulasi Produk UMKM</h1><p>Klik Beli Sekarang untuk membuka pop-up pembayaran, lalu verifikasi bukti transaksi Anda di menu Audit.</p></div><nav class="customer-category-tabs">${tabs}</nav><section class="customer-product-grid">${cards || emptyState('Produk belum tersedia', 'Coba kategori lainnya.')}</section></main>${state.selectedProduct ? `<div class="customer-payment-bar"><div>${icon('wallet', 23)} <b>1 Produk dipilih • Total: ${money(state.selectedProduct.price_idr || state.selectedProduct.price)}</b></div><button class="button button-primary" data-action="checkout-selected">Lanjut ke Pembayaran ${icon('arrow', 17)}</button></div>` : ''}`;
    app.innerHTML = customerShell(body, '/catalog');
}async function refreshCartProducts() {
    try {
        const ids = new Set(state.cart.map((item) => item.uuid));
        const products = state.products.length ? state.products : (await api('/products')).products || [];
        for (const product of products) {
            if (ids.has(product.uuid)) {
                const item = state.cart.find((entry) => entry.uuid === product.uuid);
                if (item) item.product = product;
            }
        }
        saveCart();
    } catch { /* Keep the cart available while the catalog API reconnects. */ }
}

function cartDialog() {
    const items = state.cart.map((item) => `<div class="cart-line"><div class="cart-product-icon">${esc(item.product.icon || '✦')}</div><div class="cart-product-meta"><b>${esc(item.product.name)}</b><small>${money(item.product.price_idr || item.product.price)}</small><div class="quantity-control"><button data-action="quantity" data-id="${esc(item.uuid)}" data-delta="-1" aria-label="Kurangi">−</button><span>${item.quantity}</span><button data-action="quantity" data-id="${esc(item.uuid)}" data-delta="1" aria-label="Tambah">+</button></div></div><b>${money(Number(item.product.price_idr || item.product.price) * item.quantity)}</b></div>`).join('');
    return `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cart-title"><button class="modal-close" data-action="close-modal">×</button><span class="eyebrow">Keranjang belanja</span><h2 id="cart-title">Pesananmu</h2>${state.cart.length ? `<div class="cart-lines">${items}</div><div class="cart-total"><span>Total pembayaran</span><b>${money(cartTotal())}</b></div><button class="button button-primary full-width" data-action="checkout">Lanjutkan pembayaran ${icon('arrow', 16)}</button>` : emptyState('Keranjang masih kosong', 'Pilih produk favoritmu untuk memulai.')}</section></div>`;
}

function invoiceDialog() {
    return `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card invoice-modal" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-modal">×</button><span class="eyebrow">Pembayaran tagihan</span><h2>Bayar invoice merchant</h2><p class="modal-intro">Masukkan detail tagihan yang diberikan oleh merchant.</p><form id="invoice-form" class="form-stack"><label>Nomor invoice (opsional)<input name="invoice_number" maxlength="50" placeholder="INV-2026-0001"></label><label>Nominal tagihan<input name="amount" type="number" min="1000" max="1000000000" required placeholder="Contoh: 150000"></label><label>Catatan pembayaran<input name="notes" maxlength="255" placeholder="Pembayaran pesanan"></label><label>Nama lengkap<input name="customer_name" maxlength="150" placeholder="Nama pembeli"></label><label>Email<input name="customer_email" type="email" placeholder="nama@email.com"></label><button type="submit" class="button button-primary full-width">Lanjutkan pembayaran ${icon('arrow', 16)}</button></form></section></div>`;
}

function checkoutPage(reference) {
    return api(`/sandbox/transactions/${encodeURIComponent(reference)}`).then(async (transaction) => {
        const methods = [['card', 'Kartu Kredit/Debit'], ['qris', 'QRIS Instan'], ['va', 'Virtual Account'], ['ewallet', 'E-Wallet']];
        state.checkout = transaction;
        const deadlineKey = `paymentkuy_deadline_${reference}`;
        state.paymentDeadline = Number(sessionStorage.getItem(deadlineKey));
        if (!state.paymentDeadline) {
            state.paymentDeadline = Date.now() + (15 * 60 * 1000);
            sessionStorage.setItem(deadlineKey, String(state.paymentDeadline));
        }
        const body = `<section class="payment-modal"><header class="payment-order-header"><div><span>Order ID</span><b class="mono-text">${esc(transaction.order_number || reference)}</b></div><div class="payment-order-total"><div class="payment-countdown-wrap"><span id="payment-countdown">15:00</span></div><div><span>Total Pembayaran</span><b>${money(transaction.amount_idr || transaction.amount)}</b></div></div></header><main class="payment-content"><div id="payment-profile"></div><label class="payment-method-label">Metode Pembayaran</label><div class="payment-method-tabs">${methods.map(([key, label]) => `<button type="button" class="payment-tab ${key === 'card' ? 'active' : ''}" data-action="select-method" data-method="${key}" aria-pressed="${key === 'card'}">${label}</button>`).join('')}</div><div id="payment-detail" aria-live="polite"></div></main></section>`;
        const customerName = customerDisplayName();
        app.innerHTML = `<div class="customer-checkout-overlay"><div class="customer-checkout-brand"><a class="checkout-brand-name" href="/customer/dashboard" data-route="/customer/dashboard">${icon('shield', 20)} PaymentKuy</a><span>${esc(customerName)} (Customer)</span><button data-route="/catalog" class="icon-button" aria-label="Kembali ke katalog">×</button></div>${body}<div id="toast-host" aria-live="polite"></div></div>`;
        startPaymentCountdown(state.paymentDeadline);
        await loadPaymentMethod('card', reference);
    });
}

function startPaymentCountdown(deadline) {
    if (state.checkoutTimer) { window.clearInterval(state.checkoutTimer); }
    const countdown = document.querySelector('#payment-countdown');
    if (!countdown || !deadline) { return; }
    const update = () => {
        const deadlineTime = typeof deadline === 'number' ? deadline : new Date(deadline).getTime();
        const secondsLeft = Math.max(0, Math.floor((deadlineTime - Date.now()) / 1000));
        countdown.textContent = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;
        countdown.classList.toggle('expired', secondsLeft === 0);
        document.querySelectorAll('.payment-submit').forEach((button) => { button.disabled = secondsLeft === 0; });
    };
    update();
    state.checkoutTimer = window.setInterval(update, 1000);
}

async function loadPaymentMethod(method, reference, channel = null) {
    const detail = document.querySelector('#payment-detail');
    if (!detail) { return; }
    const profile = document.querySelector('#payment-profile');
    if (profile) {
        profile.innerHTML = method === 'card' ? paymentProfileFields() : '';
    }
    detail.innerHTML = '<div class="payment-loading">Menyiapkan metode pembayaran…</div>';
    try {
        const paymentChannel = channel || ({ qris: 'QRIS', va: 'BCA', ewallet: 'GoPay', card: 'Visa' })[method];
        const prepared = await api(`/sandbox/transactions/${encodeURIComponent(reference)}/prepare`, { method: 'POST', body: { payment_method: method, payment_channel: paymentChannel } });
        detail.innerHTML = paymentDetails(method, reference, prepared, state.checkout);
        startPaymentCountdown(state.paymentDeadline);
    } catch (error) {
        detail.innerHTML = `<div class="payment-error">${esc(error.message)}</div>`;
    }
}

function paymentProfileFields() {
    const customerName = customerDisplayName();
    const customerEmail = localStorage.getItem('paymentkuy_customer_email') || 'zaramalia@email.com';
    return `<div class="payment-profile-fields"><label>Nama Lengkap<input form="payment-form" name="customer_name" value="${esc(customerName)}" required></label><label>Email Bukti Transaksi<div class="email-input-wrap"><span>✉</span><input form="payment-form" name="customer_email" type="email" value="${esc(customerEmail)}" required></div></label></div>`;
}

function paymentDetails(method, reference, prepared, transaction = {}) {
    const banks = ['BCA', 'Mandiri', 'BNI', 'BRI'];
    const wallets = ['GoPay', 'OVO', 'DANA', 'ShopeePay'];
    const channel = prepared?.payment_channel || ({ qris: 'QRIS', va: 'BCA', ewallet: 'GoPay', card: 'Visa' })[method];
    const preview = prepared?.preview || {};
    const customerName = customerDisplayName();
    const customerEmail = localStorage.getItem('paymentkuy_customer_email') || 'zaramalia@email.com';
    const orderNumber = transaction.order_number || reference;
    const amount = money(transaction.amount_idr || transaction.amount);
    const merchantName = preview.merchant_name || transaction.merchant_name || 'Kopi & Kriya Nusantara';
    let methodFields = '';

    if (method === 'qris') {
        const qrUrl = preview.qr_payload ? `https://api.qrserver.com/v1/create-qr-code/?size=400x400&format=svg&margin=8&data=${encodeURIComponent(preview.qr_payload)}` : '';
        methodFields = `<section class="qris-payment-panel"><div class="qris-labels"><span>QRIS</span><span>GPN</span><code>♙ Sesi: ${esc(preview.session_token_preview || 'Menyiapkan…')}</code></div>${qrUrl ? `<img class="customer-live-qr" src="${esc(qrUrl)}" alt="QRIS simulasi untuk ${esc(orderNumber)}">` : '<div class="fake-qr"></div>'}<h2>${esc(merchantName)}</h2><p>Pindai menggunakan BCA Mobile, GoPay, OVO, DANA, atau aplikasi QRIS lainnya.</p><small>QR simulasi dapat dipindai untuk membaca payload. Pembayaran dikonfirmasi melalui alur sandbox PaymentKuy.</small></section>`;
    }
    if (method === 'va') {
        methodFields = `<div class="channel-selector bank-selector"><label>Pilih Bank Virtual Account</label><div>${banks.map((bank) => `<button type="button" class="channel-choice ${bank === channel ? 'active' : ''}" data-action="select-channel" data-method="va" data-channel="${bank}">${bank}</button>`).join('')}</div></div><section class="va-payment-panel"><div class="va-panel-heading"><span>Nomor ${esc(channel)} Virtual Account</span><b>Otomatis Terverifikasi</b></div><div class="va-number"><strong class="mono-text">${esc(preview.va_number_formatted || '—')}</strong><button type="button" class="button button-outline" data-action="copy" data-copy="${esc(preview.va_number || '')}">${icon('copy', 17)} Salin Nomor VA</button></div></section><section class="payment-instructions"><h3>Panduan Pembayaran ${esc(channel)} Mobile</h3><ol><li>Buka aplikasi ${esc(channel)} lalu pilih menu transfer Virtual Account.</li><li>Masukkan nomor VA <b>${esc(preview.va_number_formatted || '—')}</b> dan pastikan nominal ${amount}.</li><li>Selesaikan pembayaran di aplikasi bank.</li></ol></section>`;
    }
    if (method === 'ewallet') {
        methodFields = `<div class="channel-selector wallet-selector"><label>Pilih Dompet Digital</label><div>${wallets.map((wallet) => `<button type="button" class="channel-choice ${wallet === channel ? 'active' : ''}" data-action="select-channel" data-method="ewallet" data-channel="${wallet}">${wallet}<span>${wallet === channel ? '✓' : '▣'}</span></button>`).join('')}</div></div><section class="wallet-payment-panel"><label>Nomor HP Akun ${esc(channel)}<span class="session-token">♙ Token: ${esc(preview.session_token_preview || 'Menyiapkan…')}</span></label><input name="phone_number" inputmode="tel" autocomplete="tel" value="0812-3456-7890" required><p>Nomor HP disamarkan otomatis sesuai UU PDP sebelum pencatatan bukti on-chain.</p></section>`;
    }
    if (method === 'card') {
        methodFields = `<section class="card-payment-panel"><div class="card-panel-heading"><label for="card-number">Nomor Kartu</label><span class="session-token">♙ Tokenisasi Siap: ${esc(preview.session_token_preview || 'Menyiapkan…')}</span></div><input id="card-number" name="card_number" inputmode="numeric" autocomplete="cc-number" placeholder="4111 1111 1111 4242" required><div class="card-expiry-row"><label>Masa Berlaku<input name="card_expiry" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/YY" required></label><label>CVV<input name="cvv" inputmode="numeric" autocomplete="cc-csc" type="password" placeholder="123" required></label></div></section><div class="card-privacy-note">${icon('shield', 20)} <span>Data kartu dienkripsi dan ditokenisasi. Nomor kartu asli tidak disimpan di server merchant.</span></div>`;
    }

    const payLabel = method === 'qris' ? 'Saya Sudah Bayar via QRIS' : method === 'va' ? 'Cek Status Pembayaran VA' : method === 'ewallet' ? `Lanjut Bayar via ${channel}` : `Bayar ${amount} Sekarang`;
    const customerFields = method === 'card' ? '' : `<input type="hidden" name="customer_name" value="${esc(customerName)}"><input type="hidden" name="customer_email" value="${esc(customerEmail)}">`;
    const channelField = `<input type="hidden" name="payment_channel" value="${esc(channel)}">`;
    return `<form id="payment-form" data-reference="${esc(reference)}" data-method="${esc(method)}" class="payment-detail-card payment-detail-${method}">${customerFields}${channelField}${methodFields}<button class="button button-primary full-width payment-submit" type="submit">${icon(method === 'qris' ? 'grid' : method === 'va' ? 'receipt' : method === 'ewallet' ? 'wallet' : 'lock', 19)} ${payLabel}</button></form>`;
}

async function confirmationPage(reference) {
    const data = await api(`/sandbox/transactions/${encodeURIComponent(reference)}`);
    const blockchain = data.blockchain || {};
    const customerName = customerDisplayName() || data.customer_name;
    const customerEmail = localStorage.getItem('paymentkuy_customer_email') || data.customer_email || 'zaramalia@email.com';
    const receiptReference = data.verify_reference || data.reference;
    const proofTitle = blockchain.anchored ? 'Bukti Tercatat di Ethereum Sepolia' : 'Bukti Blockchain Sedang Diproses';
    const proofInfo = blockchain.block_number ? `Blok #${esc(blockchain.block_number)} • Keccak-256 Terverifikasi` : 'Bukti transaksi akan tampil setelah proses konfirmasi selesai.';
    const body = `<section class="receipt-page payment-success-page"><div class="receipt-card payment-success-card"><div class="receipt-status-icon">${icon('check', 30)}</div><h1>Pembayaran Berhasil Dikonfirmasi!</h1><p>Tanda terima digital telah dikirim ke email pembeli.</p><div class="success-detail-card"><div><span>Nama Pembeli</span><b>${esc(customerName)}</b></div><div><span>Email Bukti</span><b>${esc(customerEmail)}</b></div><div class="success-divider"></div><div><span>No. Transaksi</span><b class="mono-text">${esc(data.reference)}</b></div><div><span>Metode Bayar</span><b>${esc(data.payment_method_label || '—')}</b></div><div class="success-divider"></div><div><span>Status Transaksi</span><b class="settled-pill">● SETTLED / BERHASIL</b></div></div><div class="success-blockchain-proof"><span>${icon('box', 23)}</span><div><b>${proofTitle}</b><small>${proofInfo}</small></div>${icon('check', 23)}</div>${blockchain.etherscan_url ? `<a class="success-explorer-link" href="${esc(blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Lihat transaksi di Etherscan ${icon('external', 14)}</a>` : ''}<a href="/customer/audit/${encodeURIComponent(receiptReference)}" data-route="/customer/audit/${encodeURIComponent(receiptReference)}" class="button button-primary full-width">${icon('shield', 19)} Lihat Bukti Audit Blockchain</a><a href="/catalog" data-route="/catalog" class="button button-outline full-width success-back-button">Kembali ke Simulasi</a></div></section>`;
    app.innerHTML = `<div class="customer-receipt-screen payment-success-screen">${body}<div id="toast-host" aria-live="polite"></div></div>`;
}
async function verifyPage(query = '') {
    let result = null; let error = '';
    if (query) {
        try { result = await api(`/verify/${encodeURIComponent(query)}`); }
        catch (exception) { error = exception.message; }
    }
    let resultMarkup = '';
    if (result?.found) {
        const summary = result.summary || {};
        const blocks = result.audit_blocks || [];
        const checks = Object.entries(result.checks || {});
        const detail = result.detail_payload || {};
        resultMarkup = `<section class="verify-result"><div class="verify-result-head ${result.overall_valid ? 'valid' : 'invalid'}"><span>${icon(result.overall_valid ? 'check' : 'shield', 22)}</span><div><b>${esc(result.banner_title || result.verdict)}</b><small>${result.connected_blocks ? 'Jejak audit tersambung dan terverifikasi.' : 'Status jejak audit transaksi.'}</small></div>${statusBadge(result.overall_valid ? 'confirmed' : summary.status)}</div><div class="verify-summary-grid"><div><small>Nomor transaksi</small><b class="mono-text">${esc(summary.transaction_reference)}</b></div><div><small>Nomor pesanan</small><b class="mono-text">${esc(summary.order_number)}</b></div><div><small>Merchant</small><b>${esc(summary.merchant_name || 'Merchant')}</b></div><div><small>Nominal</small><b>${money(summary.amount_idr || summary.amount)}</b></div><div><small>Metode pembayaran</small><b>${esc(summary.payment_method_label || '—')}</b></div><div><small>Status</small>${statusBadge(summary.status)}</div></div><div class="verify-columns"><div class="dashboard-panel"><div class="panel-heading"><div><h2>Jejak audit transaksi</h2><p>${esc(result.valid_blocks_count || 0)} dari ${esc(result.total_blocks_count || 0)} blok audit valid</p></div></div>${blocks.length ? `<div class="audit-chain">${blocks.map((block, index) => `<article class="audit-block"><span class="chain-node">${icon('check', 14)}</span><div class="audit-block-head"><b>${esc(block.event_type || `Peristiwa ${index + 1}`)}</b><small>${date(block.created_at)}</small></div><div class="hash-row"><small>Hash sebelumnya</small><code>${esc(block.prev_hash || 'Genesis')}</code></div><div class="hash-row"><small>Hash transaksi</small><code>${esc(block.current_hash || block.record_hash || '—')}</code></div></article>`).join('')}</div>` : emptyState('Belum ada blok audit', 'Catatan transaksi belum tersedia.')}</div><div class="dashboard-panel blockchain-panel"><div class="panel-heading"><div><h2>Bukti blockchain</h2><p>Data pencatatan publik Ethereum Sepolia.</p></div></div><div class="proof-details"><div><small>Jaringan</small><b>${esc(result.blockchain?.network || 'Ethereum Sepolia Testnet')}</b></div><div><small>Nomor blok</small><b>${esc(result.blockchain?.block_number || 'Menunggu konfirmasi')}</b></div><div><small>Receipt hash</small><code>${esc(result.blockchain?.receipt_hash || detail.keccak256_receipt || 'Belum tersedia')}</code></div><div><small>Transaction hash</small><code>${esc(result.blockchain?.tx_hash || 'Belum tersedia')}</code></div>${result.blockchain?.etherscan_url ? `<a class="external-link" href="${esc(result.blockchain.etherscan_url)}" target="_blank" rel="noreferrer">Buka di Etherscan ${icon('external', 14)}</a>` : ''}</div></div></div><details class="payload-disclosure"><summary>Periksa payload kriptografis ${icon('arrow', 14)}</summary><pre>${esc(JSON.stringify(detail, null, 2))}</pre></details><div class="compliance-note"><span>${icon('lock', 17)}</span><p>Informasi pribadi pembeli tidak dipublikasikan ke blockchain. PaymentKuy hanya menyimpan sidik jari kriptografis untuk menjaga privasi.</p></div></section>`;
    } else if (error) {
        resultMarkup = `<div class="verify-error"><span>${icon('search', 21)}</span><div><b>Transaksi belum ditemukan</b><p>${esc(error)}</p></div></div>`;
    }
    const body = `<section class="verify-hero"><span class="eyebrow"><span class="eyebrow-dot"></span> Transparan dan dapat ditelusuri</span><h1>Portal verifikasi<br><span>transaksi.</span></h1><p>Periksa status pembayaran dan bukti pencatatannya dengan nomor transaksi atau nomor pesanan.</p><form id="verify-form" class="verify-search"><span>${icon('search', 20)}</span><input name="query" value="${esc(query)}" placeholder="Contoh: TRX-... atau ORD-..." required><button class="button button-primary" type="submit">Verifikasi ${icon('arrow', 15)}</button></form><div class="verify-trust">${icon('lock', 14)} Data pribadi pembeli tetap terlindungi</div></section>${resultMarkup ? `<section class="verify-result-section">${resultMarkup}</section>` : ''}<section class="verify-explainer"><div><span class="eyebrow">Cara kerja</span><h2>Bukti pembayaran<br>yang bisa dipercaya.</h2><p>Setiap transaksi yang berhasil menghasilkan rangkaian catatan audit yang saling terhubung dan dapat diverifikasi.</p></div><div class="explain-steps"><article><span>01</span><div><b>Masukkan referensi</b><small>Gunakan nomor transaksi atau nomor pesanan dari bukti pembayaran.</small></div></article><article><span>02</span><div><b>Periksa integritas</b><small>Sistem memeriksa rantai audit dan kecocokan data pembayaran.</small></div></article><article><span>03</span><div><b>Lihat bukti blockchain</b><small>Hash transaksi tercatat pada jaringan publik Ethereum Sepolia.</small></div></article></div></section>`;
    app.innerHTML = shell(body, '/verify');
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
        } else if (path === '/merchant/login') app.innerHTML = authPage('login');
        else if (path === '/merchant/register') app.innerHTML = authPage('register');
        else if (path === '/customer/login') app.innerHTML = customerAuthPage('login');
        else if (path === '/customer/register') app.innerHTML = customerAuthPage('register');
        else if (path === '/customer/dashboard') await customerDashboard();
        else if (path.startsWith('/customer/audit/')) await customerAuditPage(decodeURIComponent(path.slice('/customer/audit/'.length)));
        else if (path === '/merchant/dashboard') await merchantDashboard();
        else if (path === '/merchant/transactions') await merchantTransactions();
        else if (path === '/merchant/products') await merchantProducts();
        else if (path === '/merchant/settlement') await merchantSettlement();
        else if (path === '/merchant/audit') await merchantAudit();
        else if (path.startsWith('/merchant/audit/payload/')) await merchantPayloadDetail(decodeURIComponent(path.slice('/merchant/audit/payload/'.length)));
        else if (path === '/catalog') await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        else if (path.startsWith('/checkout/')) await checkoutPage(decodeURIComponent(path.split('/').pop()));
        else if (path.startsWith('/receipt/')) await confirmationPage(decodeURIComponent(path.split('/').pop()));
        else if (path === '/verify' || path.startsWith('/verify/')) await verifyPage(path.startsWith('/verify/') ? decodeURIComponent(path.slice('/verify/'.length)) : new URLSearchParams(location.search).get('ref') || '');
        else { app.innerHTML = shell(`<section class="not-found">${emptyState('Halaman tidak ditemukan', 'Halaman yang kamu cari tidak tersedia.', '<a class="button button-primary" href="/" data-route="/">Kembali ke beranda</a>')}</section>`); }
    } catch (error) {
        app.innerHTML = shell(`<section class="not-found">${emptyState('Halaman belum bisa dimuat', error.message || 'Terjadi kendala saat memuat data.', '<button class="button button-primary" data-action="retry">Coba lagi</button>')}</section>`);
    }
}

document.addEventListener('click', async (event) => {
    const routeLink = event.target.closest('[data-route]');
    if (routeLink) { event.preventDefault(); go(routeLink.dataset.route); if (routeLink.dataset.route.includes('#')) { window.setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: 'smooth' }), 500); } return; }
    const categoryLink = event.target.closest('[data-category]');
    if (categoryLink) { event.preventDefault(); history.pushState({}, '', categoryLink.getAttribute('href')); await catalogPage(categoryLink.dataset.category); return; }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
        if (action === 'logout') {
            try { await api('/mock-auth/logout', { method: 'POST' }); } catch { /* Expired tokens can be cleared locally. */ }
            localStorage.removeItem('paymentkuy_token'); state.token = ''; go('/');
        } else if (action === 'retry') render();
        else if (action === 'show-product-form') document.querySelector('#product-form-host').innerHTML = productForm();
        else if (action === 'hide-product-form') document.querySelector('#product-form-host').innerHTML = '';
        else if (action === 'edit-product') {
            const product = (await api('/merchant/products')).products.find((item) => item.uuid === button.dataset.id);
            document.querySelector('#product-form-host').innerHTML = productForm(product);
        } else if (action === 'add-cart') {
            const product = state.products.find((item) => item.uuid === button.dataset.id);
            const existing = state.cart.find((item) => item.uuid === product.uuid);
            if (existing) existing.quantity += 1; else state.cart.push({ uuid: product.uuid, quantity: 1, product });
            saveCart(); notify(`${product.name} ditambahkan ke keranjang.`); await catalogPage(new URLSearchParams(location.search).get('category') || '');
        } else if (action === 'select-product') {
            state.selectedProduct = state.products.find((product) => product.uuid === button.dataset.id) || null;
            await catalogPage(new URLSearchParams(location.search).get('category') || 'kuliner');
        } else if (action === 'checkout-selected') {
            const product = state.selectedProduct;
            if (!product) { notify('Pilih produk terlebih dahulu.', 'error'); return; }
            const result = await api('/sandbox/checkout', { method: 'POST', body: { items: [{ product_uuid: product.uuid, quantity: 1 }] } });
            rememberCustomerTransaction(result.transaction.reference);
            state.selectedProduct = null;
            go(`/checkout/${encodeURIComponent(result.transaction.reference)}`);
        } else if (action === 'invoice-preset') {
            const amount = document.querySelector('#invoice-form [name="amount"]');
            if (amount) { amount.value = button.dataset.amount; amount.dispatchEvent(new Event('input', { bubbles: true })); }
            document.querySelectorAll('.invoice-presets button').forEach((preset) => preset.classList.toggle('active', preset === button));
        } else if (action === 'open-cart') {
            document.body.insertAdjacentHTML('beforeend', cartDialog());
        } else if (action === 'open-invoice') {
            document.body.insertAdjacentHTML('beforeend', invoiceDialog());
        } else if (action === 'public-menu') {
            const nav = document.querySelector('.main-nav');
            if (nav) nav.classList.toggle('mobile-open');
        } else if (action === 'sidebar-toggle') {
            document.querySelector('.dashboard-sidebar')?.classList.toggle('open');
        } else if (action === 'copy') {
            await navigator.clipboard.writeText(button.dataset.copy || '');
            notify('Berhasil disalin ke clipboard.');
        } else if (action === 'toggle-password') {
            const input = button.parentElement.querySelector('input');
            if (input) { input.type = input.type === 'password' ? 'text' : 'password'; }
        } else if (action === 'forgot-password') {
            event.preventDefault();
            notify('Pemulihan kata sandi belum tersedia pada mode sandbox.', 'error');
        } else if (action === 'close-modal' && (event.target === button || button.classList.contains('modal-close'))) {
            document.querySelector('.modal-backdrop')?.remove();
        } else if (action === 'quantity') {
            const item = state.cart.find((entry) => entry.uuid === button.dataset.id);
            if (item) item.quantity += Number(button.dataset.delta);
            state.cart = state.cart.filter((item) => item.quantity > 0); saveCart();
            document.querySelector('.modal-backdrop')?.remove(); document.body.insertAdjacentHTML('beforeend', cartDialog());
        } else if (action === 'checkout') {
            if (!state.cart.length) { notify('Pilih produk terlebih dahulu.', 'error'); return; }
            button.disabled = true;
            const payload = { items: state.cart.map((item) => ({ product_uuid: item.uuid, quantity: item.quantity })) };
            const result = await api('/sandbox/checkout', { method: 'POST', body: payload });
            rememberCustomerTransaction(result.transaction.reference);
            localStorage.removeItem('paymentkuy_cart'); state.cart = [];
            document.querySelector('.modal-backdrop')?.remove(); go(`/checkout/${encodeURIComponent(result.transaction.reference)}`);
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
        } else if (action === 'disburse') {
            if (!window.confirm('Cairkan seluruh saldo yang tersedia ke rekening terdaftar?')) return;
            const result = await api('/merchant/settlement/disburse', { method: 'POST', body: {} });
            notify(`${money(result.settlement?.amount_idr)} berhasil dicairkan.`); await merchantSettlement();
        }
    } catch (error) { notify(error.message, 'error'); }
});

document.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    try {
        if (form.id === 'merchant-auth-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const isRegister = location.pathname.endsWith('/register');
            const result = await api(`/mock-auth/merchant/${isRegister ? 'register' : 'login'}`, { method: 'POST', body: values });
            state.token = result.token; localStorage.setItem('paymentkuy_token', result.token);
            notify('Berhasil masuk ke portal merchant.'); go('/merchant/dashboard');
        } else if (form.id === 'merchant-audit-search') {
            const reference = new FormData(form).get('reference');
            go(`/merchant/audit?ref=${encodeURIComponent(reference)}`);
        } else if (form.id === 'customer-auth-form') {
            const customerValues = Object.fromEntries(new FormData(form).entries());
            const result = await api('/mock-auth/switch', { method: 'POST', body: { role: 'customer', device_name: 'paymentkuy-customer-web' } });
            state.token = result.token; localStorage.setItem('paymentkuy_token', result.token);
            const isRegister = location.pathname.endsWith('/register');
            const name = isRegister ? customerValues.name : 'Zara Amalia';
            localStorage.setItem('paymentkuy_customer_name', name);
            localStorage.setItem('paymentkuy_customer_registered', String(isRegister));
            if (customerValues.email) { localStorage.setItem('paymentkuy_customer_email', customerValues.email); }
            notify('Mode customer sandbox aktif.'); go('/customer/dashboard');
        } else if (form.id === 'product-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const uuid = values.uuid; delete values.uuid;
            const body = { ...values, price: Number(values.price), stock: Number(values.stock), category_label: ({ kuliner: 'Kopi & Kuliner', fashion: 'Fashion & Kriya', jasa: 'Jasa & Digital' })[values.category] };
            if (uuid) { delete body.sku; await api(`/merchant/products/${encodeURIComponent(uuid)}`, { method: 'PATCH', body }); }
            else await api('/merchant/products', { method: 'POST', body });
            notify('Informasi produk berhasil disimpan.'); await merchantProducts();
        } else if (form.id === 'webhook-form') {
            const values = new FormData(form);
            const result = await api('/merchant/webhook', { method: 'PUT', body: { webhook_url: values.get('webhook_url'), events: values.getAll('events') } });
            notify(result.message || 'Pengaturan webhook berhasil disimpan.');
        } else if (form.id === 'payment-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            if (values.customer_name) { localStorage.setItem('paymentkuy_customer_name', values.customer_name); }
            if (values.customer_email) { localStorage.setItem('paymentkuy_customer_email', values.customer_email); }
            const payload = { ...values, payment_method: form.dataset.method, payment_channel: values.payment_channel || (form.dataset.method === 'qris' ? 'QRIS' : undefined) };
            const requestId = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const result = await api(`/sandbox/transactions/${encodeURIComponent(form.dataset.reference)}/pay`, { method: 'POST', body: payload, headers: { 'Idempotency-Key': requestId } });
            sessionStorage.removeItem(`paymentkuy_deadline_${form.dataset.reference}`);
            rememberCustomerTransaction(result.reference);
            go(`/receipt/${encodeURIComponent(result.reference)}`);
        } else if (form.id === 'invoice-form') {
            const values = Object.fromEntries(new FormData(form).entries());
            const payload = { custom_invoice: { amount: Number(String(values.amount).replace(/\D/g, '')), notes: values.notes, invoice_number: values.invoice_number }, customer_name: values.customer_name || customerDisplayName(), customer_email: values.customer_email || localStorage.getItem('paymentkuy_customer_email') || undefined };
            const result = await api('/sandbox/checkout', { method: 'POST', body: payload });
            rememberCustomerTransaction(result.transaction.reference);
            document.querySelector('.modal-backdrop')?.remove(); go(`/checkout/${encodeURIComponent(result.transaction.reference)}`);
        } else if (form.id === 'verify-form') {
            const query = new FormData(form).get('query'); go(`/verify/${encodeURIComponent(query)}`);
        }
    } catch (error) { notify(error.message, 'error'); }
});

document.addEventListener('input', (event) => {
    if (event.target.matches('#invoice-amount, #invoice-reference')) {
        updateInvoiceSummary();
        if (event.target.matches('#invoice-amount')) {
            const digits = event.target.value.replace(/\D/g, '');
            if (digits) { event.target.value = Number(digits).toLocaleString('id-ID'); }
            document.querySelectorAll('.invoice-presets button').forEach((preset) => preset.classList.toggle('active', Number(preset.dataset.amount) === Number(event.target.value)));
        }
    }
    if (event.target.id === 'transaction-filter') {
        const query = event.target.value.trim().toLowerCase();
        document.querySelectorAll('.table-wrap tbody tr').forEach((row) => {
            row.hidden = !row.textContent.toLowerCase().includes(query);
        });
    }
});

window.addEventListener('popstate', () => { state.route = location.pathname; render(); });
render();
