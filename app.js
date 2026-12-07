/* ============================================================
   LOGICA DE LA TIENDA DE ILUMINACION
   ============================================================ */

const navbar = document.getElementById('navbar');
const productSearch = document.getElementById('productSearch');
const searchClear = document.getElementById('searchClear');
const searchResultsInfo = document.getElementById('searchResultsInfo');
const searchResultsText = document.getElementById('searchResultsText');
const noResults = document.getElementById('noResults');
const brandFilter = document.getElementById('brandFilter');
const PRODUCTS_GRID = document.getElementById('productsGrid');
const pagination = document.getElementById('pagination');
const modal = document.getElementById('imageModal');
const modalImage = document.getElementById('modalImage');
const modalDots = document.getElementById('modalDots');
const modalClose = document.getElementById('modalClose');
const modalPrev = document.getElementById('modalPrev');
const modalNext = document.getElementById('modalNext');
const cartToggle = document.getElementById('cartToggle');
const cartCount = document.getElementById('cartCount');
const cartOverlay = document.getElementById('cartOverlay');
const cartDrawer = document.getElementById('cartDrawer');
const cartClose = document.getElementById('cartClose');
const cartItemsContainer = document.getElementById('cartItems');
const cartSubtitle = document.getElementById('cartSubtitle');
const cartTotal = document.getElementById('cartTotal');
const cartTotalBs = document.getElementById('cartTotalBs');
const cartCheckoutBtn = document.getElementById('checkoutBtn');
const clearCartBtn = document.getElementById('clearCartBtn');
const checkoutModal = document.getElementById('checkoutModal');
const checkoutClose = document.getElementById('checkoutClose');
const checkoutTotal = document.getElementById('checkoutTotal');
const checkoutTotalBs = document.getElementById('checkoutTotalBs');
const invoiceForm = document.getElementById('invoiceForm');
const formError = document.getElementById('formError');
const toast = document.getElementById('toast');
const rateBanner = document.getElementById('rateBanner');
const bcvRateValue = document.getElementById('bcvRateValue');
const bcvRateDate = document.getElementById('bcvRateDate');
const CARD_SIZES = '(max-width: 768px) 46vw, (max-width: 1024px) 30vw, (max-width: 1199px) 23vw, 18vw';
const PLACEHOLDER_IMAGE = 'img/opt/og-image.jpg';
const CART_STORAGE_KEY = 'tg_carrito';
const BCV_API_URL = 'https://ve.dolarapi.com/v1/dolares/oficial';
const BCV_CACHE_KEY = 'tg_bcv_rate';
const BCV_CACHE_TTL = 60 * 60 * 1000;

let currentSearchTerm = '';
let currentSearchRaw = '';
let currentBrandFilter = 'all';
let brands = [];
let currentPage = 1;
let bcvRate = null;
const MOBILE_QUERY = window.matchMedia('(max-width: 768px)');

function getPerPage() {
    return MOBILE_QUERY.matches ? 10 : 15;
}

/* ============================================================
   UTILIDADES
   ============================================================ */
function debounce(callback, delay = 160) {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => callback(...args), delay);
    };
}

function normalizeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function slugify(value) {
    return normalizeText(value)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function parsePrice(value) {
    let text = String(value || '').replace(/[^\d.,]/g, '');
    if (!text) return 0;

    const lastComma = text.lastIndexOf(',');
    const lastDot = text.lastIndexOf('.');

    if (lastComma !== -1 && lastDot !== -1) {
        text =
            lastComma > lastDot
                ? text.replace(/\./g, '').replace(',', '.')
                : text.replace(/,/g, '');
    } else if (lastComma !== -1) {
        text = /,\d{3}$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.');
    }

    const number = parseFloat(text);
    return Number.isFinite(number) ? number : 0;
}

function formatCurrency(amount) {
    return `$${Number(amount || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

/* ============================================================
   TASA OFICIAL BCV (BANCO CENTRAL DE VENEZUELA)
   ============================================================ */
function formatBcvDate(value) {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('es-VE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

function renderBcvRate(rate, dateValue) {
    if (!rateBanner || !Number.isFinite(rate) || rate <= 0) return;
    const rateChanged = bcvRate !== rate;
    bcvRate = rate;
    if (bcvRateValue) {
        bcvRateValue.textContent = Number(rate).toLocaleString('es-VE', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    }
    const dateText = formatBcvDate(dateValue);
    if (bcvRateDate) bcvRateDate.textContent = dateText ? `Actualizada ${dateText}` : '';
    rateBanner.hidden = false;
    refreshBolivarAmounts();
    if (rateChanged) renderCart();
}

function formatBolivar(usdAmount) {
    const usd = Number(usdAmount) || 0;
    if (!bcvRate || usd <= 0) return '';
    return `Bs ${(usd * bcvRate).toLocaleString('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function refreshBolivarAmounts() {
    document.querySelectorAll('[data-usd]').forEach((el) => {
        const text = formatBolivar(el.dataset.usd);
        el.textContent = text;
        el.hidden = !text;
    });
}

function readBcvCache() {
    try {
        const cached = JSON.parse(localStorage.getItem(BCV_CACHE_KEY) || 'null');
        if (
            cached &&
            Number.isFinite(cached.rate) &&
            cached.rate > 0 &&
            Date.now() - Number(cached.timestamp) < BCV_CACHE_TTL
        ) {
            return cached;
        }
    } catch (error) {}
    return null;
}

async function loadBcvRate() {
    const cached = readBcvCache();
    if (cached) renderBcvRate(cached.rate, cached.date);

    let timer;
    try {
        const controller = new AbortController();
        timer = setTimeout(() => controller.abort(), 7000);
        const response = await fetch(BCV_API_URL, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error('Respuesta inválida');
        const data = await response.json();
        const rate = Number(data && (data.promedio ?? data.venta ?? data.compra));
        if (!Number.isFinite(rate) || rate <= 0) throw new Error('Tasa inválida');
        const dateValue = data.fechaActualizacion || new Date().toISOString();
        renderBcvRate(rate, dateValue);
        try {
            localStorage.setItem(
                BCV_CACHE_KEY,
                JSON.stringify({ rate, date: dateValue, timestamp: Date.now() })
            );
        } catch (error) {}
    } catch (error) {
        if (!cached) {
            const fallback =
                typeof BCV_FALLBACK_RATE === 'number' ? BCV_FALLBACK_RATE : 0;
            if (fallback > 0) renderBcvRate(fallback, null);
        }
    } finally {
        clearTimeout(timer);
    }
}

function imageSources(source) {
    if (!source) return { src: PLACEHOLDER_IMAGE, srcset: '' };
    if (!/\.webp$/i.test(source)) return { src: source, srcset: '' };
    const thumb = source.replace(/\.webp$/i, '-640.webp');
    return { src: thumb, srcset: `${thumb} 640w, ${source} 1280w` };
}

function badgeClass(badge) {
    const map = { hot: 'badge-hot', new: 'badge-new', sale: 'badge-sale' };
    return map[badge] || '';
}

function badgeLabel(product) {
    if (product.badgeText) return product.badgeText;
    const map = { hot: 'Popular', new: 'Nuevo', sale: 'Oferta' };
    return map[product.badge] || product.badge || '';
}

function brandOf(product, family) {
    const brandSpec = (product.specs || []).find(
        (spec) => spec.label.toLowerCase() === 'marca'
    );
    return brandSpec ? brandSpec.value : family.title;
}

/* ============================================================
   1. MENU (NAVBAR) - HORIZONTAL STICKY CON BUSCADOR
   ============================================================ */
if (navbar) {
    let ticking = false;
    window.addEventListener(
        'scroll',
        () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                navbar.classList.toggle('scrolled', window.scrollY > 50);
                ticking = false;
            });
        },
        { passive: true }
    );
}

/* ============================================================
   2. DATOS PRECALCULADOS
   ============================================================ */
const slugCounts = new Map();
const ALL_PRODUCTS = productFamilies
    .flatMap((family) =>
        family.variants.map((product) => {
            const baseSlug = slugify(product.title);
            const count = (slugCounts.get(baseSlug) || 0) + 1;
            slugCounts.set(baseSlug, count);

            const searchParts = [
                product.title,
                family.title,
                brandOf(product, family),
                ...(product.specs || []).map((spec) => `${spec.label} ${spec.value}`),
            ];

            return {
                product,
                family,
                slug: count > 1 ? `${baseSlug}-${count}` : baseSlug,
                searchText: normalizeText(searchParts.join(' ')),
            };
        })
    )
    .sort((a, b) => a.product.title.localeCompare(b.product.title, 'es', { sensitivity: 'base' }));

/* ============================================================
   CARRITO DE COMPRAS
   ============================================================ */
let cart = [];
let lastFocusedBeforeCart = null;
let lastFocusedBeforeCheckout = null;
let toastTimer;

function loadCart() {
    try {
        const stored = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
        if (!Array.isArray(stored)) return [];
        return stored
            .filter((item) => item && item.slug && item.title)
            .map((item) => ({
                slug: String(item.slug),
                title: String(item.title),
                price: String(item.price || ''),
                image: String(item.image || ''),
                quantity: Math.min(99, Math.max(1, parseInt(item.quantity, 10) || 1)),
            }));
    } catch (error) {
        return [];
    }
}

function saveCart() {
    try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (error) {}
}

function getCartCount() {
    return cart.reduce((total, item) => total + item.quantity, 0);
}

function getCartSubtotal() {
    return cart.reduce((total, item) => total + parsePrice(item.price) * item.quantity, 0);
}

function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2400);
}

function updateOverlayState() {
    const cartOpen = !!(cartDrawer && cartDrawer.classList.contains('open'));
    const checkoutOpen = !!(checkoutModal && checkoutModal.classList.contains('open'));
    const active = cartOpen || checkoutOpen;
    document.body.classList.toggle('overlay-open', active);
    document.body.style.overflow = active ? 'hidden' : '';
}

function renderCart() {
    if (!cartItemsContainer) return;

    const count = getCartCount();
    const subtotal = getCartSubtotal();

    if (cartCount) {
        cartCount.textContent = String(count);
        cartCount.hidden = count === 0;
    }
    if (cartTotal) cartTotal.textContent = formatCurrency(subtotal);
    if (checkoutTotal) checkoutTotal.textContent = formatCurrency(subtotal);
    const subtotalBs = formatBolivar(subtotal);
    if (cartTotalBs) {
        cartTotalBs.textContent = subtotalBs;
        cartTotalBs.hidden = !subtotalBs;
    }
    if (checkoutTotalBs) {
        checkoutTotalBs.textContent = subtotalBs;
        checkoutTotalBs.hidden = !subtotalBs;
    }
    if (cartCheckoutBtn) cartCheckoutBtn.disabled = cart.length === 0;
    if (cartSubtitle) {
        cartSubtitle.textContent = cart.length
            ? `${count} producto${count !== 1 ? 's' : ''} en tu pedido`
            : 'Revisa tus productos antes de generar el presupuesto';
    }

    if (!cart.length) {
        cartItemsContainer.innerHTML = `
            <div class="cart-empty">
                <i class="fas fa-cart-shopping" aria-hidden="true"></i>
                <h3>Tu carrito está vacío</h3>
                <p>Agrega productos desde el catálogo para armar tu presupuesto.</p>
            </div>
        `;
        return;
    }

    const fragment = document.createDocumentFragment();
    cart.forEach((item) => {
        const row = document.createElement('div');
        row.className = 'cart-item';
        const safeSlug = escapeHtml(item.slug);
        const safeTitle = escapeHtml(item.title);
        const lineTotal = parsePrice(item.price) * item.quantity;
        const lineBs = formatBolivar(lineTotal);
        row.innerHTML = `
            <img class="cart-item-image" src="${escapeHtml(item.image || PLACEHOLDER_IMAGE)}" alt="" />
            <div class="cart-item-info">
                <div class="cart-item-title">${safeTitle}</div>
                <div class="cart-item-bottom">
                    <div class="qty-controls">
                        <button type="button" class="qty-btn" data-action="decrease" data-slug="${safeSlug}" aria-label="Quitar una unidad de ${safeTitle}">
                            <i class="fas fa-minus" aria-hidden="true"></i>
                        </button>
                        <span class="qty-value">${item.quantity}</span>
                        <button type="button" class="qty-btn" data-action="increase" data-slug="${safeSlug}" aria-label="Agregar una unidad de ${safeTitle}">
                            <i class="fas fa-plus" aria-hidden="true"></i>
                        </button>
                    </div>
                    <span class="cart-item-prices">
                        <span class="cart-item-price">${formatCurrency(lineTotal)}</span>
                        <span class="cart-item-price-bs" data-usd="${lineTotal}"${lineBs ? '' : ' hidden'}>${lineBs}</span>
                    </span>
                </div>
            </div>
            <button type="button" class="cart-item-remove" data-action="remove" data-slug="${safeSlug}" aria-label="Eliminar ${safeTitle} del carrito">
                <i class="fas fa-trash-can" aria-hidden="true"></i>
            </button>
        `;
        fragment.appendChild(row);
    });
    cartItemsContainer.replaceChildren(fragment);
}

function addToCart(item) {
    const existing = cart.find((entry) => entry.slug === item.slug);
    if (existing) {
        existing.quantity = Math.min(99, existing.quantity + 1);
    } else {
        cart.push({ ...item, quantity: 1 });
    }
    saveCart();
    renderCart();
    showToast(`${item.title} agregado al carrito`);
}

function changeQuantity(slug, delta) {
    const item = cart.find((entry) => entry.slug === slug);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
        cart = cart.filter((entry) => entry.slug !== slug);
    } else if (item.quantity > 99) {
        item.quantity = 99;
    }
    saveCart();
    renderCart();
}

function removeFromCart(slug) {
    cart = cart.filter((entry) => entry.slug !== slug);
    saveCart();
    renderCart();
}

function openCart() {
    if (!cartDrawer) return;
    lastFocusedBeforeCart = document.activeElement;
    if (cartOverlay) {
        cartOverlay.hidden = false;
        requestAnimationFrame(() => cartOverlay.classList.add('visible'));
    }
    cartDrawer.classList.add('open');
    cartDrawer.setAttribute('aria-hidden', 'false');
    if (cartToggle) cartToggle.setAttribute('aria-expanded', 'true');
    updateOverlayState();
    if (cartClose) cartClose.focus({ preventScroll: true });
}

function closeCart() {
    if (!cartDrawer) return;
    cartDrawer.classList.remove('open');
    cartDrawer.setAttribute('aria-hidden', 'true');
    if (cartToggle) cartToggle.setAttribute('aria-expanded', 'false');
    if (cartOverlay) {
        cartOverlay.classList.remove('visible');
        setTimeout(() => {
            if (!cartDrawer.classList.contains('open')) cartOverlay.hidden = true;
        }, 300);
    }
    updateOverlayState();
    if (lastFocusedBeforeCart && typeof lastFocusedBeforeCart.focus === 'function') {
        lastFocusedBeforeCart.focus({ preventScroll: true });
    }
}

function openCheckout() {
    if (!cart.length) {
        showToast('Agrega productos al carrito primero');
        return;
    }
    if (!checkoutModal) return;
    lastFocusedBeforeCheckout = document.activeElement;
    closeCart();
    checkoutModal.classList.add('open');
    checkoutModal.setAttribute('aria-hidden', 'false');
    updateOverlayState();
    if (formError) formError.hidden = true;
    const nameInput = invoiceForm && invoiceForm.elements.nombre;
    if (nameInput) setTimeout(() => nameInput.focus({ preventScroll: true }), 60);
}

function closeCheckout() {
    if (!checkoutModal) return;
    checkoutModal.classList.remove('open');
    checkoutModal.setAttribute('aria-hidden', 'true');
    updateOverlayState();
    if (lastFocusedBeforeCheckout && typeof lastFocusedBeforeCheckout.focus === 'function') {
        lastFocusedBeforeCheckout.focus({ preventScroll: true });
    }
}

function validateInvoiceForm() {
    if (!invoiceForm) return false;
    let firstInvalid = null;

    ['nombre', 'rif', 'telefono'].forEach((name) => {
        const input = invoiceForm.elements[name];
        if (!input) return;
        const valid = input.value.trim().length > 0;
        input.classList.toggle('invalid', !valid);
        if (!valid && !firstInvalid) firstInvalid = input;
    });

    const email = invoiceForm.elements.email;
    if (email && email.value.trim()) {
        const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim());
        email.classList.toggle('invalid', !valid);
        if (!valid && !firstInvalid) firstInvalid = email;
    }

    if (firstInvalid) {
        if (formError) {
            formError.textContent = 'Completa los campos obligatorios correctamente.';
            formError.hidden = false;
        }
        firstInvalid.focus({ preventScroll: true });
        return false;
    }

    if (formError) formError.hidden = true;
    return true;
}

cart = loadCart();

/* ============================================================
   3. FILTRO POR MARCA Y BUSCADOR
   ============================================================ */
function initBrandFilter() {
    if (!brandFilter) return;

    const brandSet = new Set(productFamilies.map((family) => family.title));
    brands = Array.from(brandSet).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

    const fragment = document.createDocumentFragment();
    brands.forEach((brand) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'brand-filter-btn';
        button.dataset.brand = brand;
        button.textContent = brand;
        fragment.appendChild(button);
    });
    brandFilter.appendChild(fragment);

    brandFilter.addEventListener('click', (event) => {
        const button = event.target.closest('.brand-filter-btn');
        if (!button) return;

        brandFilter.querySelectorAll('.brand-filter-btn').forEach((item) => {
            item.classList.toggle('active', item === button);
        });

        currentBrandFilter = button.dataset.brand || 'all';
        currentPage = 1;
        renderProducts();
    });
}

if (productSearch) {
    const runSearch = debounce(() => {
        currentSearchRaw = productSearch.value;
        currentSearchTerm = normalizeText(currentSearchRaw);
        currentPage = 1;
        renderProducts();
    });

    productSearch.addEventListener('input', () => {
        if (searchClear) {
            searchClear.style.display = productSearch.value ? 'flex' : 'none';
        }
        runSearch();
    });
}

if (searchClear) {
    searchClear.addEventListener('click', () => {
        if (productSearch) {
            productSearch.value = '';
            productSearch.focus();
        }
        currentSearchRaw = '';
        currentSearchTerm = '';
        searchClear.style.display = 'none';
        currentPage = 1;
        renderProducts();
    });
    searchClear.style.display = 'none';
}

/* ============================================================
   4. TARJETAS FLIP
   ============================================================ */
function attachTouchGestures(el, { onSwipeLeft, onSwipeRight, threshold = 45 }) {
    let tracking = false;
    let x0 = 0;
    let y0 = 0;
    let scroll0 = 0;
    let scrolled = false;

    el.addEventListener(
        'touchstart',
        (event) => {
            if (event.touches.length !== 1) return;
            tracking = true;
            scrolled = false;
            x0 = event.touches[0].clientX;
            y0 = event.touches[0].clientY;
            scroll0 = window.scrollY;
        },
        { passive: true }
    );

    el.addEventListener(
        'touchmove',
        () => {
            if (tracking && window.scrollY !== scroll0) scrolled = true;
        },
        { passive: true }
    );

    el.addEventListener(
        'touchend',
        (event) => {
            if (!tracking) return;
            tracking = false;
            if (scrolled || window.scrollY !== scroll0) return;

            const touch = event.changedTouches[0];
            const dx = touch.clientX - x0;
            const dy = touch.clientY - y0;
            if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy)) return;

            if (dx < 0 && onSwipeLeft) {
                event.preventDefault();
                onSwipeLeft();
            } else if (dx > 0 && onSwipeRight) {
                event.preventDefault();
                onSwipeRight();
            }
        },
        { passive: false }
    );

    el.addEventListener('touchcancel', () => {
        tracking = false;
    });
}

function createProductCard(product, family, slug) {
    const card = document.createElement('article');
    card.className = 'flip-card product-flip-card';
    card.id = `producto-${slug}`;
    card.tabIndex = 0;
    card.setAttribute('aria-label', `${product.title}. Presiona Enter para ver detalles.`);

    const inner = document.createElement('div');
    inner.className = 'flip-card-inner';

    const sources = imageSources(product.images && product.images[0]);
    const safeTitle = escapeHtml(product.title);
    const safeFamily = escapeHtml(family.title);
    const safePrice = escapeHtml(product.price);
    const usdPrice = parsePrice(product.price);
    const priceBs = formatBolivar(usdPrice);
    const priceBsMarkup = `<span class="price-bs" data-usd="${usdPrice}"${priceBs ? '' : ' hidden'}>${priceBs}</span>`;
    const badgeMarkup = product.badge
        ? `<span class="card-badge ${badgeClass(product.badge)}">${escapeHtml(badgeLabel(product))}</span>`
        : '';

    /* Cara frontal */
    const front = document.createElement('div');
    front.className = 'flip-card-face flip-card-front product-front';
    front.innerHTML = `
        <div class="cover-decor"></div>
        <div class="product-front-image">
            <img
                src="${sources.src}"
                ${sources.srcset ? `srcset="${sources.srcset}" sizes="${CARD_SIZES}"` : ''}
                width="640"
                height="640"
                alt="${safeTitle} - ${safeFamily}"
                loading="lazy"
                decoding="async"
            >
            ${badgeMarkup}
            <button type="button" class="quick-add-btn" data-add-to-cart title="Agregar al carrito" aria-label="Agregar ${safeTitle} al carrito">
                <i class="fas fa-cart-plus" aria-hidden="true"></i>
            </button>
        </div>
        <div class="product-front-info">
            <div class="product-category">${safeFamily}</div>
            <h3 class="product-front-title">${safeTitle}</h3>
            <div class="product-front-price">
                <span class="price-current">${safePrice}</span>
                ${product.oldPrice ? `<span class="price-old">${escapeHtml(product.oldPrice)}</span>` : ''}
                ${priceBsMarkup}
            </div>
            <span class="cover-hint"><i class="fas fa-hand-pointer" aria-hidden="true"></i> Click para ver detalles / Pedir</span>
        </div>
    `;

    const addCurrentProduct = (event) => {
        event.stopPropagation();
        addToCart({
            slug,
            title: product.title,
            price: product.price,
            image: sources.src,
        });
    };
    front.querySelector('.quick-add-btn').addEventListener('click', addCurrentProduct);

    /* Cara trasera (se construye solo al abrir por primera vez) */
    const back = document.createElement('div');
    back.className = 'flip-card-face flip-card-back product-back';

    const flipInner = document.createElement('div');
    flipInner.className = 'card-flip-inner order-flip';
    back.appendChild(flipInner);

    let backBuilt = false;

    function buildBack() {
        if (backBuilt) return;
        backBuilt = true;

        const photoCount =
            product.images && product.images.length > 1
                ? `<span class="card-image-count"><i class="fas fa-images" aria-hidden="true"></i> ${product.images.length} fotos</span>`
                : '';

        const codeMarkup = product.code
            ? `<div class="spec-item"><span class="spec-label">Código:</span> <span class="spec-value">${escapeHtml(product.code)}</span></div>`
            : '';

        const specs = (product.specs || [])
            .slice(0, 3)
            .map(
                (spec) =>
                    `<div class="spec-item"><span class="spec-label">${escapeHtml(spec.label)}:</span> <span class="spec-value">${escapeHtml(spec.value)}</span></div>`
            )
            .join('');

        const allSpecs = codeMarkup + specs;

        flipInner.innerHTML = `
            <div class="card-image-container">
                <img
                    class="card-image"
                    src="${sources.src}"
                    ${sources.srcset ? `srcset="${sources.srcset}" sizes="${CARD_SIZES}"` : ''}
                    width="640"
                    height="640"
                    alt="${safeTitle} - ${safeFamily}"
                    loading="lazy"
                    decoding="async"
                >
                ${badgeMarkup}
                ${photoCount}
                <button class="gallery-btn" type="button" title="Ver todas las fotos" aria-label="Ver todas las fotos de ${safeTitle}">
                    <i class="fas fa-expand" aria-hidden="true"></i>
                </button>
            </div>
            <div class="card-body">
            <div class="card-category">${safeFamily}</div>
            <h3 class="card-title">${safeTitle}</h3>
            <div class="product-specs">${allSpecs}</div>
            <div class="card-price">
                    <span class="price-current">${safePrice}</span>
                    ${product.oldPrice ? `<span class="price-old">${escapeHtml(product.oldPrice)}</span>` : ''}
                    ${priceBsMarkup}
                </div>
                <div class="order-section">
                     <a class="order-whatsapp-btn"
                        href="https://wa.me/584226382165?text=${encodeURIComponent(
                            `Hola, me gustaría pedir: ${product.title} - Precio: ${product.price}`
                        )}"
                        target="_blank" rel="noopener noreferrer"
                        title="Pedir por WhatsApp: ${safeTitle}"
                        aria-label="Pedir por WhatsApp: ${safeTitle}">
                         <i class="fab fa-whatsapp" aria-hidden="true"></i> Pedir
                     </a>
                    <button type="button" class="add-to-cart-btn" data-add-to-cart
                        title="Agregar al carrito: ${safeTitle}"
                        aria-label="Agregar ${safeTitle} al carrito">
                        <i class="fas fa-cart-plus" aria-hidden="true"></i> Agregar
                    </button>
                </div>
                <span class="flip-back-hint"><i class="fas fa-undo" aria-hidden="true"></i> Toca para volver</span>
            </div>
        `;

        const openGallery = (event) => {
            event.stopPropagation();
            openModal(product);
        };
        flipInner.querySelector('.gallery-btn').addEventListener('click', openGallery);
        flipInner.querySelector('.card-image-container').addEventListener('click', openGallery);
        flipInner.querySelector('.add-to-cart-btn').addEventListener('click', addCurrentProduct);
    }

    function showDetails() {
        buildBack();
        card.classList.add('flipped');
    }

    function hideDetails() {
        card.classList.remove('flipped');
    }

    card.showDetails = showDetails;

    front.addEventListener('click', (event) => {
        if (event.target.closest('.gallery-btn, a, .quick-add-btn')) return;
        showDetails();
    });

    back.addEventListener('click', (event) => {
        if (
            event.target.closest(
                '.gallery-btn, .card-image-container img, .order-whatsapp-btn, .add-to-cart-btn'
            )
        ) {
            return;
        }
        hideDetails();
    });

    card.addEventListener('keydown', (event) => {
        if (event.target !== card) return;
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (card.classList.contains('flipped')) {
                hideDetails();
            } else {
                showDetails();
            }
        } else if (event.key === 'Escape') {
            hideDetails();
        }
    });

    attachTouchGestures(front, {
        onSwipeLeft: showDetails,
        onSwipeRight: showDetails,
    });

    attachTouchGestures(back, {
        onSwipeRight: hideDetails,
        onSwipeLeft: hideDetails,
    });

    inner.append(front, back);
    card.appendChild(inner);
    return card;
}

function renderPagination(totalPages) {
    if (!pagination) return;

    if (totalPages <= 1) {
        pagination.hidden = true;
        pagination.replaceChildren();
        return;
    }

    pagination.hidden = false;
    const fragment = document.createDocumentFragment();

    const makeButton = (label, page, { disabled = false, active = false, ariaLabel = '' } = {}) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'page-btn' + (active ? ' active' : '');
        button.textContent = label;
        button.disabled = disabled;
        if (active) button.setAttribute('aria-current', 'page');
        if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
        if (!disabled && !active) {
            button.addEventListener('click', () => {
                currentPage = page;
                renderProducts();
                scrollToProducts();
            });
        }
        return button;
    };

    fragment.appendChild(
        makeButton('‹', currentPage - 1, {
            disabled: currentPage === 1,
            ariaLabel: 'Página anterior',
        })
    );

    getPageNumbers(currentPage, totalPages).forEach((page) => {
        if (page === '...') {
            const span = document.createElement('span');
            span.className = 'page-ellipsis';
            span.textContent = '…';
            fragment.appendChild(span);
        } else {
            fragment.appendChild(
                makeButton(String(page), page, {
                    active: page === currentPage,
                    ariaLabel: `Página ${page}`,
                })
            );
        }
    });

    fragment.appendChild(
        makeButton('›', currentPage + 1, {
            disabled: currentPage === totalPages,
            ariaLabel: 'Página siguiente',
        })
    );

    pagination.replaceChildren(fragment);
}

function getPageNumbers(current, total) {
    if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
    }

    const pages = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < total - 1) pages.push('...');
    pages.push(total);
    return pages;
}

function scrollToProducts() {
    if (!PRODUCTS_GRID) return;
    const top = PRODUCTS_GRID.getBoundingClientRect().top + window.scrollY - 140;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function renderProducts() {
    if (!PRODUCTS_GRID) return;

    const filtered = ALL_PRODUCTS.filter((item) => {
        const matchesBrand = currentBrandFilter === 'all' || item.family.title === currentBrandFilter;
        const matchesSearch = !currentSearchTerm || item.searchText.includes(currentSearchTerm);
        return matchesBrand && matchesSearch;
    });

    if (searchResultsInfo && searchResultsText) {
        if (currentSearchTerm) {
            searchResultsInfo.style.display = 'block';
            let filterText = `para "${currentSearchRaw}"`;
            if (currentBrandFilter !== 'all') filterText += ` en ${currentBrandFilter}`;
            searchResultsText.textContent = `Se encontraron ${filtered.length} producto${
                filtered.length !== 1 ? 's' : ''
            } ${filterText}`;
        } else if (currentBrandFilter !== 'all') {
            searchResultsInfo.style.display = 'block';
            searchResultsText.textContent = `Mostrando productos de ${currentBrandFilter} (${filtered.length})`;
        } else {
            searchResultsInfo.style.display = 'none';
        }
    }

    if (noResults) {
        noResults.style.display =
            (currentSearchTerm || currentBrandFilter !== 'all') && filtered.length === 0
                ? 'flex'
                : 'none';
    }

    const perPage = getPerPage();
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    currentPage = Math.min(Math.max(1, currentPage), totalPages);

    const start = (currentPage - 1) * perPage;
    const pageItems = filtered.slice(start, start + perPage);

    const fragment = document.createDocumentFragment();
    pageItems.forEach((item) => {
        fragment.appendChild(createProductCard(item.product, item.family, item.slug));
    });
    PRODUCTS_GRID.replaceChildren(fragment);
    renderPagination(totalPages);
}

function focusLinkedProduct() {
    if (!location.hash.startsWith('#producto-')) return;

    const id = location.hash.slice(1);
    const index = ALL_PRODUCTS.findIndex((item) => `producto-${item.slug}` === id);
    if (index !== -1) {
        const targetPage = Math.floor(index / getPerPage()) + 1;
        if (targetPage !== currentPage) {
            currentPage = targetPage;
            renderProducts();
        }
    }

    const card = document.getElementById(id);
    if (!card) return;

    setTimeout(() => {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.focus({ preventScroll: true });
        if (typeof card.showDetails === 'function') card.showDetails();
    }, 0);
}

/* ============================================================
   5. MODAL DE GALERIA DE FOTOS
   ============================================================ */
let modalImages = [];
let modalIndex = 0;
let modalTitle = '';
let lastFocusedElement = null;

function preloadAdjacentImages() {
    if (modalImages.length < 2) return;
    const next = modalImages[(modalIndex + 1) % modalImages.length];
    const previous = modalImages[(modalIndex - 1 + modalImages.length) % modalImages.length];
    [next, previous].forEach((src) => {
        if (src) new Image().src = src;
    });
}

function openModal(product, startIndex = 0) {
    if (!modal) return;

    modalImages = product.images || [];
    modalIndex = startIndex;
    modalTitle = product.title;
    lastFocusedElement = document.activeElement;

    showModalImage();
    renderModalDots();

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';

    const showNav = modalImages.length > 1;
    if (modalPrev) modalPrev.style.display = showNav ? 'flex' : 'none';
    if (modalNext) modalNext.style.display = showNav ? 'flex' : 'none';

    if (modalClose) modalClose.focus({ preventScroll: true });
}

function closeModal() {
    if (!modal) return;
    modal.classList.remove('active');
    document.body.style.overflow = '';
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
        lastFocusedElement.focus({ preventScroll: true });
    }
}

function showModalImage() {
    if (!modalImage || !modalImages.length) return;
    modalImage.src = modalImages[modalIndex];
    modalImage.alt = `${modalTitle} - foto ${modalIndex + 1} de ${modalImages.length}`;
    updateModalDots();
    preloadAdjacentImages();
}

function renderModalDots() {
    if (!modalDots) return;
    const fragment = document.createDocumentFragment();
    modalImages.forEach((_, index) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'modal-dot';
        dot.setAttribute('aria-label', `Ver foto ${index + 1}`);
        dot.addEventListener('click', () => {
            modalIndex = index;
            showModalImage();
        });
        fragment.appendChild(dot);
    });
    modalDots.replaceChildren(fragment);
    updateModalDots();
}

function updateModalDots() {
    if (!modalDots) return;
    modalDots.querySelectorAll('.modal-dot').forEach((dot, index) => {
        dot.classList.toggle('active', index === modalIndex);
    });
}

function nextImage() {
    if (modalImages.length < 2) return;
    modalIndex = (modalIndex + 1) % modalImages.length;
    showModalImage();
}

function prevImage() {
    if (modalImages.length < 2) return;
    modalIndex = (modalIndex - 1 + modalImages.length) % modalImages.length;
    showModalImage();
}

if (modalClose) modalClose.addEventListener('click', closeModal);
if (modalNext) modalNext.addEventListener('click', nextImage);
if (modalPrev) modalPrev.addEventListener('click', prevImage);

document.addEventListener('keydown', (event) => {
    if (!modal || !modal.classList.contains('active')) return;
    if (event.key === 'Escape') closeModal();
    if (event.key === 'ArrowRight') nextImage();
    if (event.key === 'ArrowLeft') prevImage();
});

if (modal) {
    modal.addEventListener('click', (event) => {
        if (event.target === modal) closeModal();
    });

    attachTouchGestures(modal, {
        onSwipeLeft: nextImage,
        onSwipeRight: prevImage,
        threshold: 50,
    });
}

/* ============================================================
   PRESUPUESTO EN PDF
   ============================================================ */
function generateBudgetPdf() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 16;
    const colQty = pageWidth - margin - 55;
    const colPrice = pageWidth - margin - 30;
    const colTotal = pageWidth - margin - 3;
    const now = new Date();
    const budgetNumber = `TG-${now.getFullYear()}-${String(Date.now()).slice(-5)}`;
    const dateText = now.toLocaleDateString('es-VE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });

    const data = invoiceForm
        ? {
              nombre: invoiceForm.elements.nombre.value.trim(),
              rif: invoiceForm.elements.rif.value.trim(),
              telefono: invoiceForm.elements.telefono.value.trim(),
              email: invoiceForm.elements.email.value.trim(),
              direccion: invoiceForm.elements.direccion.value.trim(),
              factura: invoiceForm.elements.requiereFactura.checked ? 'SÍ' : 'NO',
          }
        : {};
    const subtotal = getCartSubtotal();

    function drawTableHeader() {
        doc.setFillColor(207, 95, 140);
        doc.rect(margin, y, pageWidth - margin * 2, 9, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text('DESCRIPCIÓN', margin + 3, y + 6);
        doc.text('CANT.', colQty, y + 6);
        doc.text('P. UNIT.', colPrice, y + 6, { align: 'right' });
        doc.text('SUBTOTAL', colTotal, y + 6, { align: 'right' });
        y += 9;
    }

    doc.setFillColor(53, 17, 58);
    doc.rect(0, 0, pageWidth, 42, 'F');
    doc.setFillColor(207, 95, 140);
    doc.rect(0, 40, pageWidth, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(21);
    doc.text('Technology Group', margin, 19);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Iluminación LED, electricidad y seguridad', margin, 27);
    doc.text('Venezuela  |  +58 422-638-2165', margin, 33);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('PRESUPUESTO', pageWidth - margin, 19, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Nro. ${budgetNumber}`, pageWidth - margin, 27, { align: 'right' });
    doc.text(`Fecha: ${dateText}`, pageWidth - margin, 33, { align: 'right' });

    let y = 54;
    doc.setTextColor(53, 17, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('DATOS DEL CLIENTE', margin, y);
    y += 3;
    doc.setDrawColor(207, 95, 140);
    doc.setLineWidth(0.6);
    doc.line(margin, y, pageWidth - margin, y);
    y += 8;

    const clientRows = [
        ['Nombre / Razón social:', data.nombre],
        ['RIF / CIF:', data.rif],
        ['Teléfono:', data.telefono],
        ['Correo:', data.email || '-'],
        ['Dirección fiscal:', data.direccion || '-'],
        ['Requiere factura:', data.factura],
    ];
    clientRows.forEach(([label, value]) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(53, 17, 58);
        doc.text(label, margin, y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(40, 30, 50);
        const wrapped = doc.splitTextToSize(String(value || '-'), 110);
        doc.text(wrapped, margin + 42, y);
        y += Math.max(6, wrapped.length * 5);
    });

    y += 7;
    drawTableHeader();

    doc.setTextColor(40, 30, 50);
    cart.forEach((item) => {
        const unit = parsePrice(item.price);
        const lineTotal = unit * item.quantity;
        const titleLines = doc.splitTextToSize(item.title, pageWidth - margin * 2 - 72);
        const rowHeight = Math.max(10, titleLines.length * 5 + 4);

        if (y + rowHeight > pageHeight - 32) {
            doc.addPage();
            y = 18;
            drawTableHeader();
            doc.setTextColor(40, 30, 50);
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(titleLines, margin + 3, y + 5);
        doc.text(String(item.quantity), colQty, y + 5);
        doc.text(formatCurrency(unit), colPrice, y + 5, { align: 'right' });
        doc.text(formatCurrency(lineTotal), colTotal, y + 5, { align: 'right' });
        y += rowHeight;
        doc.setDrawColor(232, 224, 232);
        doc.setLineWidth(0.2);
        doc.line(margin, y, pageWidth - margin, y);
    });

    if (y > pageHeight - 48) {
        doc.addPage();
        y = 22;
    }

    y += 10;
    doc.setFillColor(245, 238, 241);
    doc.rect(pageWidth - margin - 72, y, 72, 18, 'F');
    doc.setTextColor(53, 17, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('TOTAL', pageWidth - margin - 66, y + 7);
    doc.setFontSize(14);
    doc.text(formatCurrency(subtotal), pageWidth - margin - 6, y + 13, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 105, 120);
    const note = doc.splitTextToSize(
        'Este presupuesto es una estimación y no constituye una factura. Precios sujetos a disponibilidad.',
        100
    );
    doc.text(note, margin, y + 8);

    doc.setDrawColor(207, 95, 140);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
    doc.setFontSize(8);
    doc.setTextColor(120, 105, 120);
    doc.text('Technology Group  |  Gracias por confiar en nosotros', margin, pageHeight - 10);
    doc.text(`Página ${doc.internal.getNumberOfPages()}`, pageWidth - margin, pageHeight - 10, {
        align: 'right',
    });

    doc.save(`presupuesto-technology-group-${now.toISOString().slice(0, 10)}.pdf`);
}

/* ============================================================
    EVENTOS DEL CARRITO Y FACTURA
   ============================================================ */
if (cartToggle) cartToggle.addEventListener('click', openCart);
if (cartClose) cartClose.addEventListener('click', closeCart);
if (cartOverlay) cartOverlay.addEventListener('click', closeCart);
if (cartCheckoutBtn) cartCheckoutBtn.addEventListener('click', openCheckout);
if (checkoutClose) checkoutClose.addEventListener('click', closeCheckout);
if (checkoutModal) {
    checkoutModal.addEventListener('click', (event) => {
        if (event.target === checkoutModal) closeCheckout();
    });
}

if (cartItemsContainer) {
    cartItemsContainer.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        if (button.dataset.action === 'increase') changeQuantity(button.dataset.slug, 1);
        if (button.dataset.action === 'decrease') changeQuantity(button.dataset.slug, -1);
        if (button.dataset.action === 'remove') removeFromCart(button.dataset.slug);
    });
}

if (clearCartBtn) {
    clearCartBtn.addEventListener('click', () => {
        if (!cart.length) return;
        cart = [];
        saveCart();
        renderCart();
        showToast('Carrito vaciado');
    });
}

if (invoiceForm) {
    invoiceForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!validateInvoiceForm()) return;
        generateBudgetPdf();
        closeCheckout();
        showToast('Presupuesto descargado en PDF');
    });
    invoiceForm.addEventListener('input', (event) => {
        if (event.target.classList.contains('invalid')) {
            event.target.classList.remove('invalid');
        }
        if (formError) formError.hidden = true;
    });
}

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (modal && modal.classList.contains('active')) return;
    if (checkoutModal && checkoutModal.classList.contains('open')) closeCheckout();
    else if (cartDrawer && cartDrawer.classList.contains('open')) closeCart();
});

window.addEventListener('hashchange', focusLinkedProduct);

/* ============================================================
   6. INICIO DE LA PAGINA
   ============================================================ */
const onPerPageChange = () => {
    currentPage = 1;
    renderProducts();
};

if (typeof MOBILE_QUERY.addEventListener === 'function') {
    MOBILE_QUERY.addEventListener('change', onPerPageChange);
} else if (typeof MOBILE_QUERY.addListener === 'function') {
    MOBILE_QUERY.addListener(onPerPageChange);
}

initBrandFilter();
renderProducts();
renderCart();
loadBcvRate();
setInterval(loadBcvRate, BCV_CACHE_TTL);
focusLinkedProduct();
