
"use strict";


// ==========================================
// INITIALIZE POS ELEMENTS
// ==========================================

const $ = id => document.getElementById(id);

const productCards = Array.from(
    document.querySelectorAll(".pos-product-card")
);

const productSearch = $("productSearch");
const cartItems = $("cartItems");
const amountPaid = $("amountPaid");
const checkoutButton = $("checkoutButton");
const posMessage = $("posMessage");

const loyaltySection = $("loyaltySection");
const customerIdentifier = $("customerIdentifier");
const customerLookupButton = $("customerLookupButton");
const customerLookupMessage = $("customerLookupMessage");
const selectedCustomerCard = $("selectedCustomerCard");
const redeemPoints = $("redeemPoints");


// ==========================================
// LOYALTY CONFIGURATION
// ==========================================

// Keep false until return integration and
// database integration testing are completed.

const LOYALTY_CHECKOUT_ENABLED = true;

const loyaltyRules = {

    pointsPerDollar:
        Number(loyaltySection.dataset.pointsPerDollar),

    redemptionPoints:
        Number(loyaltySection.dataset.redemptionPoints),

    redemptionValueCents:
        Math.round(
            Number(loyaltySection.dataset.redemptionValue) * 100
        )

};


// ==========================================
// APPLICATION STATE
// ==========================================

const cart = new Map();

let processing = false;
let checkoutUncertain = false;

let selectedCustomer = null;
let customerLookupPending = false;
let lookupVersion = 0;


// ==========================================
// MONEY HELPERS
// ==========================================

function toCents(amount) {

    return Math.round(Number(amount) * 100);

}

function formatMoney(cents) {

    return new Intl.NumberFormat("en-CA", {

        style: "currency",

        currency: "CAD"

    }).format(cents / 100);

}

function formatPoints(points) {

    return `${Number(points).toLocaleString("en-CA")} pts`;

}


// ==========================================
// DISPLAY POS MESSAGES
// ==========================================

function showMessage(message, type = "error") {

    posMessage.textContent = message;

    posMessage.className = `pos-message ${type}`;

    posMessage.hidden = false;

}

function hideMessage() {

    posMessage.hidden = true;

}


// ==========================================
// CUSTOMER LOOKUP MESSAGES
// ==========================================

function showCustomerMessage(message, type = "error") {

    customerLookupMessage.textContent = message;

    customerLookupMessage.className =
        `pos-customer-message ${type}`;

    customerLookupMessage.hidden = false;

}

function hideCustomerMessage() {

    customerLookupMessage.hidden = true;

}


// ==========================================
// SAFE DOM ELEMENT HELPERS
// ==========================================

function createElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {

        element.className = className;

    }

    if (text !== undefined) {

        element.textContent = text;

    }

    return element;

}

function createButton(text, action, className) {

    const button = createElement(
        "button",
        className,
        text
    );

    button.type = "button";

    button.disabled = processing || checkoutUncertain;

    button.addEventListener("click", action);

    return button;

}


// ==========================================
// PRODUCT SEARCH
// ==========================================

function searchProducts() {

    const search = productSearch.value
        .trim()
        .toLowerCase();

    let visibleProducts = 0;

    productCards.forEach(card => {

        const searchableText = [

            card.dataset.name,

            card.dataset.sku,

            card.dataset.barcode

        ].join(" ").toLowerCase();

        const matches = searchableText.includes(search);

        card.hidden = !matches;

        if (matches) {

            visibleProducts++;

        }

    });

    $("noProducts").hidden = visibleProducts !== 0;

}

productSearch.addEventListener(
    "input",
    searchProducts
);


// ==========================================
// ADD PRODUCT TO CART
// ==========================================

function addProduct(card) {

    if (processing || checkoutUncertain) return;

    hideMessage();

    const id = card.dataset.id;

    const existing = cart.get(id);

    const stock = Number(card.dataset.stock);

    if (
        stock <= 0 ||
        (existing && existing.quantity >= stock)
    ) {

        showMessage("Available stock limit reached.");

        return;

    }

    if (existing) {

        existing.quantity++;

    } else {

        cart.set(id, {

            id,

            name: card.dataset.name,

            sku: card.dataset.sku,

            image: card.dataset.image || "",

            priceCents: toCents(card.dataset.price),

            taxRate: Number(card.dataset.tax),

            stock,

            quantity: 1

        });

    }

    renderCart();

}

productCards.forEach(card => {

    card.querySelector(".pos-add-btn")
        .addEventListener("click", () => {

            addProduct(card);

        });

});


// ==========================================
// BARCODE SCANNER OR EXACT SKU SEARCH
// ==========================================

productSearch.addEventListener("keydown", event => {

    if (event.key !== "Enter") return;

    event.preventDefault();

    if (processing || checkoutUncertain) return;

    const value = productSearch.value
        .trim()
        .toLowerCase();

    if (!value) return;

    const product = productCards.find(card =>

        card.dataset.sku.toLowerCase() === value ||

        (
            card.dataset.barcode &&
            card.dataset.barcode.toLowerCase() === value
        )

    );

    if (product) {

        addProduct(product);

        productSearch.value = "";

        searchProducts();

    }

});


// ==========================================
// UPDATE CART QUANTITY
// ==========================================

function updateQuantity(id, change) {

    if (processing || checkoutUncertain) return;

    const item = cart.get(id);

    if (!item) return;

    const newQuantity = item.quantity + change;

    if (newQuantity > item.stock) {

        showMessage("Insufficient available stock.");

        return;

    }

    if (newQuantity <= 0) {

        cart.delete(id);

    } else {

        item.quantity = newQuantity;

    }

    hideMessage();

    renderCart();

}


// ==========================================
// REMOVE PRODUCT
// ==========================================

function removeProduct(id) {

    if (processing || checkoutUncertain) return;

    cart.delete(id);

    hideMessage();

    renderCart();

}


// ==========================================
// CLEAR SHOPPING CART
// ==========================================

$("clearCart").addEventListener("click", () => {

    if (processing || checkoutUncertain) return;

    if (cart.size === 0) return;

    if (!window.confirm("Clear the shopping cart?")) {

        return;

    }

    cart.clear();

    amountPaid.value = "";

    redeemPoints.value = "0";

    hideMessage();

    renderCart();

});


// ==========================================
// GET CUSTOMER TYPE
// ==========================================

function getCustomerType() {

    return document.querySelector(

        'input[name="customerType"]:checked'

    ).value;

}


// ==========================================
// RESET SELECTED CUSTOMER
// ==========================================

function resetCustomer() {

    // Invalidate any outstanding lookup request.

    lookupVersion++;

    customerLookupPending = false;

    selectedCustomer = null;

    selectedCustomerCard.hidden = true;

    $("customerDebtMessage").hidden = true;

    $("loyaltyPurchaseSummary").hidden = true;

    $("loyaltyDiscountRow").hidden = true;

    redeemPoints.replaceChildren(

        new Option("Do not redeem points", "0")

    );

    redeemPoints.disabled = true;

    customerLookupButton.textContent = "Search";

    hideCustomerMessage();

}


// ==========================================
// CUSTOMER TYPE SELECTION
// ==========================================

document.querySelectorAll(
    'input[name="customerType"]'
).forEach(input => {

    input.addEventListener("change", () => {

        if (processing || checkoutUncertain) return;

        resetCustomer();

        customerIdentifier.value = "";

        const isMember =
            getCustomerType() === "member";

        $("guestCustomerInfo").hidden = isMember;

        $("memberCustomerSection").hidden = !isMember;

        hideMessage();

        updateTotals();

        if (isMember) {

            customerIdentifier.focus();

        }

    });

});


// ==========================================
// SEARCH CUSTOMER FROM DATABASE
// ==========================================

async function lookupCustomer() {

    if (
        processing ||
        checkoutUncertain ||
        customerLookupPending ||
        getCustomerType() !== "member"
    ) {

        return;

    }

    const identifier = customerIdentifier.value.trim();

    resetCustomer();

    if (!identifier) {

        showCustomerMessage(

            "Enter a phone number or membership ID."

        );

        updateTotals();

        return;

    }

    const requestVersion = ++lookupVersion;

    customerLookupPending = true;

    customerLookupButton.textContent = "Searching...";

    updateTotals();

    try {

        const response = await fetch(

            `/customers/lookup?identifier=${encodeURIComponent(identifier)}`,

            {

                method: "GET",

                headers: {

                    "Accept": "application/json"

                },

                cache: "no-store"

            }

        );

        const result = await response.json();

        // Ignore outdated lookup responses.

        if (
            requestVersion !== lookupVersion ||
            getCustomerType() !== "member"
        ) {

            return;

        }

        if (!response.ok || !result.success) {

            showCustomerMessage(

                result.message || "Customer was not found."

            );

            return;

        }

        const customer = result.customer;

        if (
            !customer ||
            !customer._id ||
            customer.status !== "active" ||
            !Number.isSafeInteger(customer.loyaltyPoints)
        ) {

            throw new Error("Invalid customer information.");

        }

        selectedCustomer = customer;

        displaySelectedCustomer();

        showCustomerMessage(

            "Customer selected successfully.",

            "success"

        );

    } catch (error) {

        if (requestVersion === lookupVersion) {

            showCustomerMessage(

                "Unable to retrieve customer information. Please try again."

            );

        }

    } finally {

        if (requestVersion === lookupVersion) {

            customerLookupPending = false;

            customerLookupButton.textContent = "Search";

            updateTotals();

        }

    }

}

customerLookupButton.addEventListener(
    "click",
    lookupCustomer
);

customerIdentifier.addEventListener(
    "keydown",
    event => {

        if (event.key === "Enter") {

            event.preventDefault();

            lookupCustomer();

        }

    }
);


// Clear selected customer if search text changes.

customerIdentifier.addEventListener("input", () => {

    if (processing || checkoutUncertain) return;

    resetCustomer();

    updateTotals();

});


// ==========================================
// DISPLAY SELECTED CUSTOMER
// ==========================================

function displaySelectedCustomer() {

    if (!selectedCustomer) return;

    const balance = selectedCustomer.loyaltyPoints;

    const availablePoints = Math.max(0, balance);

    const rewardValue =

        Math.floor(

            availablePoints /
            loyaltyRules.redemptionPoints

        ) * loyaltyRules.redemptionValueCents;

    $("selectedCustomerInitial").textContent =

        selectedCustomer.name.charAt(0).toUpperCase();

    $("selectedCustomerName").textContent =

        selectedCustomer.name;

    $("selectedCustomerPhone").textContent =

        selectedCustomer.phone;

    $("selectedCustomerMembership").textContent =

        selectedCustomer.customerId;

    $("customerAvailablePoints").textContent =

        formatPoints(availablePoints);

    $("customerRewardValue").textContent =

        formatMoney(rewardValue);

    const debtMessage = $("customerDebtMessage");

    if (balance < 0) {

        debtMessage.textContent =

            `Outstanding loyalty balance: ${formatPoints(balance)}. ` +

            "Future earned points will reduce this balance before rewards become available.";

        debtMessage.hidden = false;

    } else {

        debtMessage.hidden = true;

    }

    selectedCustomerCard.hidden = false;

}


// ==========================================
// REMOVE SELECTED CUSTOMER
// ==========================================

$("removeCustomerButton").addEventListener(
    "click",
    () => {

        if (processing || checkoutUncertain) return;

        resetCustomer();

        customerIdentifier.value = "";

        hideMessage();

        updateTotals();

        customerIdentifier.focus();

    }
);


// ==========================================
// CALCULATE ORIGINAL SUBTOTAL
// ==========================================

function getCartSubtotal() {

    let subtotal = 0;

    for (const item of cart.values()) {

        subtotal += item.priceCents * item.quantity;

    }

    return subtotal;

}


// ==========================================
// MAXIMUM REDEEMABLE POINTS
// ==========================================

function getMaximumRedeemablePoints(subtotal) {

    if (
        !selectedCustomer ||
        getCustomerType() !== "member"
    ) {

        return 0;

    }

    const availablePoints = Math.max(

        0,

        selectedCustomer.loyaltyPoints

    );

    const blocksFromBalance = Math.floor(

        availablePoints /
        loyaltyRules.redemptionPoints

    );

    const blocksFromSubtotal = Math.floor(

        subtotal /
        loyaltyRules.redemptionValueCents

    );

    return Math.min(

        blocksFromBalance,

        blocksFromSubtotal

    ) * loyaltyRules.redemptionPoints;

}


// ==========================================
// UPDATE REDEMPTION OPTIONS
// ==========================================

function updateRedemptionOptions() {

    const previousSelection = Number(
        redeemPoints.value || 0
    );

    const subtotal = getCartSubtotal();

    const maximumPoints =
        getMaximumRedeemablePoints(subtotal);

    redeemPoints.replaceChildren(

        new Option("Do not redeem points", "0")

    );

    // Avoid generating an excessively large dropdown.
    // For the demo, show the first 100 reward blocks
    // and the maximum available option.

    const blockSize = loyaltyRules.redemptionPoints;

    const maximumBlocks = maximumPoints / blockSize;

    const visibleBlocks = Math.min(maximumBlocks, 100);

    for (let block = 1; block <= visibleBlocks; block++) {

        const points = block * blockSize;

        const discount =

            block * loyaltyRules.redemptionValueCents;

        redeemPoints.appendChild(

            new Option(

                `${points} points — ${formatMoney(discount)} discount`,

                String(points)

            )

        );

    }

    if (maximumBlocks > visibleBlocks) {

        redeemPoints.appendChild(

            new Option(

                `${maximumPoints} points — ${formatMoney(
                    maximumBlocks * loyaltyRules.redemptionValueCents
                )} discount (maximum)`,

                String(maximumPoints)

            )

        );

    }

    // Preserve the previous selection if still valid.

    const selectionExists = Array.from(
        redeemPoints.options
    ).some(option =>

        Number(option.value) === previousSelection

    );

    redeemPoints.value = selectionExists

        ? String(previousSelection)

        : "0";

    redeemPoints.disabled =

        !selectedCustomer ||

        maximumPoints === 0 ||

        processing ||

        checkoutUncertain;

}


// ==========================================
// GET SELECTED REDEMPTION POINTS
// ==========================================

function getRedeemedPoints() {

    if (
        !selectedCustomer ||
        getCustomerType() !== "member"
    ) {

        return 0;

    }

    const points = Number(redeemPoints.value || 0);

    const maximumPoints = getMaximumRedeemablePoints(

        getCartSubtotal()

    );

    if (
        !Number.isSafeInteger(points) ||
        points < 0 ||
        points % loyaltyRules.redemptionPoints !== 0 ||
        points > maximumPoints
    ) {

        return 0;

    }

    return points;

}


// ==========================================
// CALCULATE TRANSACTION TOTALS
// ==========================================

function calculateTotals() {

    const items = Array.from(cart.values());

    let subtotal = 0;

    let tax = 0;

    let quantity = 0;

    for (const item of items) {

        subtotal += item.priceCents * item.quantity;

        quantity += item.quantity;

    }

    const pointsRedeemed = getRedeemedPoints();

    const discount =

        (
            pointsRedeemed /
            loyaltyRules.redemptionPoints
        ) * loyaltyRules.redemptionValueCents;


    // ======================================
    // PROPORTIONAL DISCOUNT ALLOCATION
    // ======================================

    // Match the backend cumulative integer
    // discount allocation algorithm.

    let cumulativeSubtotal = 0;

    let allocatedDiscount = 0;

    for (const item of items) {

        const lineTotal =

            item.priceCents * item.quantity;

        cumulativeSubtotal += lineTotal;

        let itemDiscount = 0;

        if (discount > 0 && subtotal > 0) {

            const cumulativeDiscount = Number(

                (
                    BigInt(discount) *
                    BigInt(cumulativeSubtotal)
                ) / BigInt(subtotal)

            );

            itemDiscount =

                cumulativeDiscount - allocatedDiscount;

            allocatedDiscount = cumulativeDiscount;

        }

        const netLineTotal =

            lineTotal - itemDiscount;

        tax += Math.round(

            netLineTotal * item.taxRate

        );

    }


    // ======================================
    // CALCULATE LOYALTY POINTS
    // ======================================

    const isMember =

        getCustomerType() === "member" &&

        Boolean(selectedCustomer);

    const eligibleSubtotal = subtotal - discount;

    const pointsEarned = isMember

        ? Math.floor(

            eligibleSubtotal *
            loyaltyRules.pointsPerDollar / 100

        )

        : 0;

    const balanceBefore = isMember

        ? selectedCustomer.loyaltyPoints

        : 0;

    const balanceAfter =

        balanceBefore -

        pointsRedeemed +

        pointsEarned;

    return {

        subtotal,

        discount,

        tax,

        total: subtotal - discount + tax,

        quantity,

        pointsRedeemed,

        pointsEarned,

        balanceBefore,

        balanceAfter

    };

}


// ==========================================
// DISPLAY SHOPPING CART
// ==========================================

function renderCart() {

    cartItems.replaceChildren();

    if (cart.size === 0) {

        cartItems.appendChild(

            createElement(

                "p",

                "pos-empty-cart",

                "Your shopping cart is empty."

            )

        );

    }

    for (const item of cart.values()) {

        const row = createElement(

            "div",

            "pos-cart-item"

        );

        const information = createElement(

            "div",

            "pos-cart-information"

        );

        information.appendChild(

            createElement(

                "strong",

                "",

                item.name

            )

        );

        information.appendChild(

            createElement(

                "small",

                "",

                `${formatMoney(item.priceCents)} each`

            )

        );

        const controls = createElement(

            "div",

            "pos-quantity-controls"

        );

        controls.appendChild(

            createButton(

                "−",

                () => updateQuantity(item.id, -1)

            )

        );

        controls.appendChild(

            createElement(

                "span",

                "",

                String(item.quantity)

            )

        );

        controls.appendChild(

            createButton(

                "+",

                () => updateQuantity(item.id, 1)

            )

        );

        controls.appendChild(

            createButton(

                "Remove",

                () => removeProduct(item.id),

                "pos-remove-btn"

            )

        );

        information.appendChild(controls);

        row.appendChild(information);

        row.appendChild(

            createElement(

                "strong",

                "pos-line-total",

                formatMoney(

                    item.priceCents * item.quantity

                )

            )

        );

        cartItems.appendChild(row);

    }


    // Update available stock on product cards.

    productCards.forEach(card => {

        const item = cart.get(card.dataset.id);

        const remaining = Number(card.dataset.stock) -

            (item ? item.quantity : 0);

        card.querySelector(".available-stock")

            .textContent = remaining;

        card.querySelector(".pos-add-btn").disabled =

            remaining <= 0 ||

            processing ||

            checkoutUncertain;

    });

    updateTotals();

}


// ==========================================
// GET PAYMENT METHOD
// ==========================================

function getPaymentMethod() {

    return document.querySelector(

        'input[name="paymentMethod"]:checked'

    ).value;

}


// ==========================================
// UPDATE PAYMENT AND LOYALTY TOTALS
// ==========================================

function updateTotals() {

    updateRedemptionOptions();

    const totals = calculateTotals();

    $("totalItems").textContent = totals.quantity;

    $("subtotal").textContent =

        formatMoney(totals.subtotal);

    $("tax").textContent =

        formatMoney(totals.tax);

    $("total").textContent =

        formatMoney(totals.total);


    // ======================================
    // DISPLAY LOYALTY DISCOUNT
    // ======================================

    const isMember =

        getCustomerType() === "member";

    const hasCustomer =

        isMember && Boolean(selectedCustomer);

    $("loyaltyDiscountRow").hidden = !hasCustomer;

    $("loyaltyDiscount").textContent =

        `-${formatMoney(totals.discount)}`;


    // ======================================
    // DISPLAY LOYALTY PURCHASE SUMMARY
    // ======================================

    $("loyaltyPurchaseSummary").hidden = !hasCustomer;

    $("loyaltyBalanceBefore").textContent =

        formatPoints(totals.balanceBefore);

    $("loyaltyPointsRedeemed").textContent =

        `-${formatPoints(totals.pointsRedeemed)}`;

    $("loyaltyPointsEarned").textContent =

        `+${formatPoints(totals.pointsEarned)}`;

    $("loyaltyBalanceAfter").textContent =

        formatPoints(totals.balanceAfter);


    // ======================================
    // CASH PAYMENT VALIDATION
    // ======================================

    const isCash = getPaymentMethod() === "cash";

    const paid = toCents(amountPaid.value || 0);

    const validCash =

        amountPaid.value.trim() !== "" &&

        Number.isSafeInteger(paid) &&

        paid >= 0;

    const difference = validCash

        ? paid - totals.total

        : -totals.total;

    $("changeLabel").textContent =

        difference >= 0

            ? "Change"

            : "Remaining Payment";

    $("change").textContent =

        formatMoney(Math.abs(difference));


    // ======================================
    // LOCK CONTROLS DURING CHECKOUT
    // ======================================

    const locked = processing || checkoutUncertain;

    customerIdentifier.disabled =

        locked || customerLookupPending;

    customerLookupButton.disabled =

        locked || customerLookupPending;

    $("removeCustomerButton").disabled = locked;

    $("clearCart").disabled = locked;

    amountPaid.disabled = locked;

    $("exactCash").disabled = locked;

    document.querySelectorAll(

        'input[name="customerType"], ' +

        'input[name="paymentMethod"], ' +

        '[data-cash]'

    ).forEach(control => {

        control.disabled = locked;

    });


    // ======================================
    // CHECKOUT BUTTON VALIDATION
    // ======================================

    checkoutButton.disabled =

        cart.size === 0 ||

        locked ||

        customerLookupPending ||

        (isMember && !selectedCustomer) ||

        (isMember && !LOYALTY_CHECKOUT_ENABLED) ||

        (isCash && (!validCash || difference < 0));

    if (
        !locked &&
        isMember &&
        !LOYALTY_CHECKOUT_ENABLED
    ) {

        checkoutButton.textContent =

            "Loyalty Checkout — Testing Mode";

        checkoutButton.title =

            "Registered customer checkout will be enabled after integration testing.";

    } else if (!locked) {

        checkoutButton.textContent = "Complete Sale";

        checkoutButton.title = "";

    }

}


// ==========================================
// REDEMPTION SELECTION
// ==========================================

redeemPoints.addEventListener("change", () => {

    if (processing || checkoutUncertain) return;

    hideMessage();

    updateTotals();

});


// ==========================================
// PAYMENT METHOD SELECTION
// ==========================================

document.querySelectorAll(

    'input[name="paymentMethod"]'

).forEach(input => {

    input.addEventListener("change", () => {

        if (processing || checkoutUncertain) return;

        const isCash = getPaymentMethod() === "cash";

        $("cashPayment").hidden = !isCash;

        $("cardPayment").hidden = isCash;

        updateTotals();

    });

});

amountPaid.addEventListener(

    "input",

    updateTotals

);


// ==========================================
// QUICK CASH BUTTONS
// ==========================================

document.querySelectorAll("[data-cash]")

    .forEach(button => {

        button.addEventListener("click", () => {

            if (processing || checkoutUncertain) return;

            amountPaid.value = button.dataset.cash;

            updateTotals();

        });

    });

$("exactCash").addEventListener("click", () => {

    if (processing || checkoutUncertain) return;

    amountPaid.value = (

        calculateTotals().total / 100

    ).toFixed(2);

    updateTotals();

});


// ==========================================
// COMPLETE SALE
// ==========================================

checkoutButton.addEventListener("click", async () => {

    if (
        processing ||
        checkoutUncertain ||
        customerLookupPending ||
        !cart.size ||
        checkoutButton.disabled
    ) {

        return;

    }

    const isMember = getCustomerType() === "member";

    if (isMember && !selectedCustomer) {

        showMessage(

            "Select a registered customer first."

        );

        return;

    }

    if (isMember && !LOYALTY_CHECKOUT_ENABLED) {

        showMessage(

            "Customer loyalty checkout is currently in testing mode."

        );

        return;

    }

    const totals = calculateTotals();

    const paymentMethod = getPaymentMethod();

    if (paymentMethod === "cash") {

        const paid = toCents(amountPaid.value);

        if (
            amountPaid.value.trim() === "" ||
            !Number.isSafeInteger(paid) ||
            paid < totals.total
        ) {

            showMessage(

                "Insufficient payment amount."

            );

            return;

        }

    }


    // ======================================
    // CONFIRM SALE
    // ======================================

    const confirmation = [

        `Complete sale for ${formatMoney(totals.total)}?`

    ];

    if (isMember) {

        confirmation.push(

            `Customer: ${selectedCustomer.name}`,

            `Discount: ${formatMoney(totals.discount)}`,

            `Points redeemed: ${totals.pointsRedeemed}`,

            `Estimated points earned: ${totals.pointsEarned}`

        );

    }

    if (!window.confirm(confirmation.join("\n"))) {

        return;

    }


    // ======================================
    // PREPARE CHECKOUT REQUEST
    // ======================================

    const checkoutData = {

        items: Array.from(cart.values()).map(item => ({

            productId: item.id,

            quantity: item.quantity

        })),

        paymentMethod,

        amountPaid: paymentMethod === "cash"

            ? Number(amountPaid.value)

            : totals.total / 100,

        customerId: isMember

            ? selectedCustomer._id

            : null,

        redeemPoints: isMember

            ? totals.pointsRedeemed

            : 0

    };


    // ======================================
    // SEND CHECKOUT REQUEST
    // ======================================

    processing = true;

    checkoutButton.textContent = "Processing...";

    hideMessage();

    renderCart();

    try {

        const response = await fetch("/sales/checkout", {

            method: "POST",

            headers: {

                "Content-Type": "application/json",

                "Accept": "application/json"

            },

            body: JSON.stringify(checkoutData)

        });

        const result = await response.json();


        // Expected validation errors.

        if (
            response.status === 400 ||
            response.status === 409
        ) {

            showMessage(

                result.message || "Checkout rejected."

            );

            // Refresh customer selection after a
            // rejected member checkout.

            if (isMember) {

                resetCustomer();

                showCustomerMessage(

                    "Search for the customer again to refresh the loyalty balance."

                );

            }

            return;

        }


        // Unexpected checkout response.

        if (
            !response.ok ||
            !result.success ||
            !result.receiptUrl
        ) {

            throw new Error(

                "Checkout status uncertain."

            );

        }


        // ==================================
        // SUCCESSFUL SALE
        // ==================================

        cart.clear();

        showMessage(

            "Sale completed successfully.",

            "success"

        );

        // Prevent further checkout while navigating.

        checkoutUncertain = true;

        window.location.assign(result.receiptUrl);

    } catch (error) {

        checkoutUncertain = true;

        showMessage(

            "Checkout status could not be confirmed. " +

            "Check Sales History before attempting another sale."

        );

    } finally {

        processing = false;

        checkoutButton.textContent = checkoutUncertain

            ? "Checkout Locked"

            : "Complete Sale";

        renderCart();

    }

});


// ==========================================
// INITIALIZE CUSTOMER LOYALTY INTERFACE
// ==========================================

loyaltySection.hidden = false;

$("guestCustomerInfo").hidden = false;

$("memberCustomerSection").hidden = true;

if (!LOYALTY_CHECKOUT_ENABLED) {

    const testingNotice = createElement(

        "p",

        "pos-loyalty-warning",

        "Loyalty preview mode: customer lookup and reward calculations are available, but member checkout is temporarily disabled."

    );

    loyaltySection.prepend(testingNotice);

}


// ==========================================
// INITIALIZE POS INTERFACE
// ==========================================

renderCart();
