(function () {

    "use strict";

    // ==========================================
    // INITIAL DATA
    // ==========================================

    const $ = id => document.getElementById(id);

    const initialData = JSON.parse(
        $("offlineInitialData").textContent
    );

    const employeeId = String(initialData.employeeId);

    const STORAGE_KEY =
        `smallmart.offline.v1.${employeeId}`;

    let products = initialData.products || [];

    let cart = [];

    let pendingTransactions = [];

    let serverOnline = false;

    let storageAvailable = true;

    let sessionMismatch = false;

    let checkingConnection = false;

    let synchronizing = false;

    let activeTransaction = null;

    let activePreview = null;


    // ==========================================
    // MONEY AND DATE UTILITIES
    // ==========================================

    function toCents(value) {

        return Math.round(Number(value) * 100);

    }

    function money(cents) {

        return new Intl.NumberFormat("en-CA", {

            style: "currency",

            currency: "CAD"

        }).format(cents / 100);

    }

    function formatDate(value) {

        return new Date(value).toLocaleString("en-CA", {

            timeZone: "America/Toronto"

        });

    }

    function setText(id, value) {

        $(id).textContent = String(value);

    }


    // ==========================================
    // NOTIFICATION MESSAGES
    // ==========================================

    function showMessage(message, type = "info",
                         target = "offlineMessage") {

        const element = $(target);

        element.textContent = message;

        element.className = `offline-message ${type}`;

        element.hidden = false;

    }

    function hideMessage(target = "offlineMessage") {

        $(target).hidden = true;

    }


    // ==========================================
    // SAFE TABLE UTILITIES
    // ==========================================

    function createCell(row, value, className = "") {

        const cell = document.createElement("td");

        cell.textContent = String(value);

        if (className) {

            cell.className = className;

        }

        row.appendChild(cell);

        return cell;

    }

    function emptyTable(body, columns, message) {

        body.replaceChildren();

        const row = document.createElement("tr");

        const cell = createCell(
            row, message, "offline-empty"
        );

        cell.colSpan = columns;

        body.appendChild(row);

    }

    function createButton(label, className, handler) {

        const button = document.createElement("button");

        button.type = "button";

        button.textContent = label;

        button.className = `offline-btn ${className}`;

        button.addEventListener("click", handler);

        return button;

    }


    // ==========================================
    // API REQUEST HELPER
    // ==========================================

    async function apiRequest(url, options = {}) {

        const controller = new AbortController();

        const timeout = setTimeout(
            () => controller.abort(),
            12000
        );

        try {

            const response = await fetch(url, {

                ...options,

                credentials: "same-origin",

                cache: "no-store",

                redirect: "error",

                signal: controller.signal,

                headers: {

                    Accept: "application/json",

                    ...(options.headers || {})

                }

            });

            const contentType =
                response.headers.get("content-type") || "";

            if (!contentType.includes("application/json")) {

                throw new Error(
                    "Unexpected server response. Check your login session."
                );

            }

            const data = await response.json();

            if (
                data.employeeId &&
                String(data.employeeId) !== employeeId
            ) {

                sessionMismatch = true;

                throw new Error(
                    "Cashier session changed. Sign in using the original cashier account."
                );

            }

            if (!response.ok || data.success !== true) {

                const error = new Error(

                    data.message || "Server request failed."

                );

                error.status = response.status;

                error.requiresReview =
                    data.requiresReview === true;

                throw error;

            }

            return data;

        } finally {

            clearTimeout(timeout);

        }

    }


    // ==========================================
    // LOCAL STORAGE MANAGEMENT
    // ==========================================

    function loadPendingTransactions() {

        try {

            const saved = localStorage.getItem(STORAGE_KEY);

            const parsed = saved ? JSON.parse(saved) : [];

            if (
                !Array.isArray(parsed) ||
                parsed.some(item =>
                    !item ||
                    item.employeeId !== employeeId ||
                    typeof item.offlineTransactionId !== "string" ||
                    !Array.isArray(item.items) ||
                    !Number.isSafeInteger(item.estimatedTotalCents) ||
                    (item.status !== "pending" && !item.payload)
                )
            ) {

                throw new Error("Invalid pending transaction storage.");

            }

            pendingTransactions = parsed;

            storageAvailable = true;

            return true;

        } catch (error) {

            storageAvailable = false;

            showMessage(

                "Unable to read pending transactions. Do not clear browser storage. Contact the manager.",

                "error"

            );

            return false;

        }

    }

    function persistTransactions(transactions) {

        if (!storageAvailable) {

            throw new Error("Local storage is unavailable.");

        }

        try {

            localStorage.setItem(

                STORAGE_KEY,

                JSON.stringify(transactions)

            );

            pendingTransactions = transactions;

        } catch (error) {

            storageAvailable = false;

            throw new Error(

                "Unable to save pending transactions. Browser storage may be full or unavailable."

            );

        }

    }

    function updateTransaction(id, changes) {

        if (!loadPendingTransactions()) {

            throw new Error("Cannot access pending transactions.");

        }

        if (!pendingTransactions.some(
            item => item.offlineTransactionId === id
        )) {

            throw new Error("Pending transaction no longer exists.");

        }

        persistTransactions(

            pendingTransactions.map(transaction =>

                transaction.offlineTransactionId === id

                    ? { ...transaction, ...changes }

                    : transaction

            )

        );

    }

    function removeTransaction(id) {

        if (!loadPendingTransactions()) {

            throw new Error("Cannot access pending transactions.");

        }

        persistTransactions(

            pendingTransactions.filter(transaction =>

                transaction.offlineTransactionId !== id

            )

        );

    }


    // ==========================================
    // CONNECTION STATUS
    // ==========================================

    function updateConnectionUI(online, message) {

        serverOnline = online;

        $("connectionIndicator").className =

            `connection-indicator ${online ? "online" : "offline"}`;

        setText(

            "connectionTitle",

            online ? "Server Connected" : "Connection Unavailable"

        );

        setText("connectionMessage", message);

        setText(

            "lastConnectionCheck",

            `Last checked: ${formatDate(new Date())}`

        );

        renderPendingTransactions();

        updateSyncButton();

    }

    async function checkConnection() {

        if (checkingConnection) {

            return false;

        }

        checkingConnection = true;

        $("checkConnectionBtn").disabled = true;

        try {

            const data = await apiRequest("/offline/status");

            if (
                data.online !== true ||
                String(data.employeeId) !== employeeId
            ) {

                throw new Error(
                    "Unable to verify the current cashier session."
                );

            }

            sessionMismatch = false;

            updateConnectionUI(

                true,

                "Server and MongoDB are connected. Pending sales can be reviewed."

            );

            return true;

        } catch (error) {

            updateConnectionUI(

                false,

                "Server, database or login session is unavailable. Pending drafts remain on this browser."

            );

            return false;

        } finally {

            checkingConnection = false;

            $("checkConnectionBtn").disabled = false;

        }

    }


    // ==========================================
    // PRODUCT SEARCH AND SELECTION
    // ==========================================

    function getProduct(productId) {

        return products.find(product =>

            String(product._id) === String(productId)

        );

    }

    function renderProductOptions() {

        const select = $("offlineProductSelect");

        const previousValue = select.value;

        const search = $("offlineProductSearch")
            .value.trim().toLowerCase();

        select.replaceChildren();

        const placeholder = document.createElement("option");

        placeholder.value = "";

        placeholder.textContent = "Choose a product";

        select.appendChild(placeholder);

        products.filter(product => {

            const searchable = [

                product.name,

                product.sku,

                product.barcode

            ].join(" ").toLowerCase();

            return searchable.includes(search);

        }).forEach(product => {

            const option = document.createElement("option");

            option.value = String(product._id);

            option.textContent =

                `${product.name} — ${money(toCents(product.price))} ` +

                `(Stock: ${product.quantity})`;

            select.appendChild(option);

        });

        select.value = previousValue;

        updateSelectedProduct();

    }

    function updateSelectedProduct() {

        const product = getProduct(

            $("offlineProductSelect").value

        );

        $("selectedProductInfo").hidden = !product;

        $("addOfflineProductBtn").disabled = !product;

        if (!product) return;

        setText("selectedProductSku", product.sku);

        setText(

            "selectedProductPrice",

            money(toCents(product.price))

        );

        setText("selectedProductStock", product.quantity);

        setText(

            "selectedProductTax",

            `${Number(product.taxRate) * 100}%`

        );

        $("offlineQuantity").max = product.quantity;

    }

    async function refreshProducts(notify = true) {

        const data = await apiRequest("/offline/products");

        if (
            String(data.employeeId) !== employeeId ||
            !Array.isArray(data.products)
        ) {

            throw new Error("Invalid product response.");

        }

        products = data.products;

        renderProductOptions();

        setText(

            "productCacheTime",

            `Product information updated: ${formatDate(data.updatedAt)}`

        );

        if (notify) {

            showMessage(

                "Product information refreshed successfully.",

                "success"

            );

        }

        return products;

    }


    // ==========================================
    // CART CALCULATIONS
    // ==========================================

    function calculateTotals(items) {

        let subtotalCents = 0;

        let taxCents = 0;

        items.forEach(item => {

            const lineTotal =

                item.unitPriceCents * item.quantity;

            const lineTax = Math.round(

                lineTotal * item.taxRate

            );

            subtotalCents += lineTotal;

            taxCents += lineTax;

        });

        const totalCents = subtotalCents + taxCents;

        if (
            !Number.isSafeInteger(totalCents) ||
            totalCents < 0
        ) {

            throw new Error("Invalid sale total.");

        }

        return {

            subtotalCents,

            taxCents,

            totalCents

        };

    }

    function addProductToCart() {

        hideMessage();

        const product = getProduct(

            $("offlineProductSelect").value

        );

        const quantity = Number(

            $("offlineQuantity").value

        );

        if (!product) {

            return showMessage(
                "Please select a product.", "error"
            );

        }

        if (!Number.isSafeInteger(quantity) || quantity < 1) {

            return showMessage(
                "Enter a valid positive quantity.", "error"
            );

        }

        const productId = String(product._id);

        const existing = cart.find(item =>

            item.productId === productId

        );

        const requestedQuantity =

            quantity + (existing ? existing.quantity : 0);

        if (requestedQuantity > Number(product.quantity)) {

            return showMessage(

                "Requested quantity exceeds the last known available stock.",

                "error"

            );

        }

        const unitPriceCents = toCents(product.price);

        const taxRate = Number(product.taxRate);

        if (
            !Number.isSafeInteger(unitPriceCents) ||
            unitPriceCents < 0 ||
            !Number.isFinite(taxRate) ||
            taxRate < 0 ||
            taxRate > 1
        ) {

            return showMessage(
                "Invalid product price or tax rate.", "error"
            );

        }

        if (existing) {

            existing.quantity = requestedQuantity;

            existing.unitPriceCents = unitPriceCents;

            existing.taxRate = taxRate;

        } else {

            cart.push({

                productId,

                name: product.name,

                sku: product.sku,

                quantity,

                unitPriceCents,

                taxRate

            });

        }

        $("offlineQuantity").value = 1;

        renderCart();

    }

    function renderCart() {

        const body = $("offlineCartBody");

        body.replaceChildren();

        if (cart.length === 0) {

            emptyTable(body, 5, "Your cart is empty.");

        } else {

            cart.forEach(item => {

                const row = document.createElement("tr");

                createCell(row, item.name);

                createCell(row, item.quantity);

                createCell(row, money(item.unitPriceCents));

                createCell(

                    row,

                    money(item.unitPriceCents * item.quantity)

                );

                const actions = createCell(row, "");

                actions.appendChild(

                    createButton(

                        "Remove",

                        "offline-btn-danger-outline",

                        () => {

                            cart = cart.filter(product =>

                                product.productId !== item.productId

                            );

                            renderCart();

                        }

                    )

                );

                body.appendChild(row);

            });

        }

        try {

            const totals = calculateTotals(cart);

            setText("offlineSubtotal", money(totals.subtotalCents));

            setText("offlineTax", money(totals.taxCents));

            setText("offlineTotal", money(totals.totalCents));

            $("savePendingSaleBtn").disabled =

                cart.length === 0 ||

                !storageAvailable ||

                sessionMismatch;

        } catch (error) {

            $("savePendingSaleBtn").disabled = true;

            showMessage(error.message, "error");

        }

    }


    // ==========================================
    // SAVE PENDING TRANSACTION
    // ==========================================

    function savePendingSale() {

        if (cart.length === 0 || sessionMismatch) return;

        try {

            if (!loadPendingTransactions()) return;

            const totals = calculateTotals(cart);

            const transaction = {

                offlineTransactionId: crypto.randomUUID(),

                employeeId,

                createdAt: new Date().toISOString(),

                status: "pending",

                items: cart.map(item => ({ ...item })),

                estimatedSubtotalCents: totals.subtotalCents,

                estimatedTaxCents: totals.taxCents,

                estimatedTotalCents: totals.totalCents,

                paymentMethod: "cash",

                payload: null,

                lastError: ""

            };

            persistTransactions([

                ...pendingTransactions,

                transaction

            ]);

            cart = [];

            renderCart();

            renderPendingTransactions();

            showMessage(

                "Pending sale saved on this browser. No payment or inventory update has been recorded.",

                "success"

            );

        } catch (error) {

            showMessage(error.message, "error");

            renderCart();

        }

    }


    // ==========================================
    // PENDING TRANSACTION TABLE
    // ==========================================

    function renderPendingTransactions() {

        const body = $("pendingTransactionsBody");

        body.replaceChildren();

        setText(

            "pendingCount",

            storageAvailable ? pendingTransactions.length : "—"

        );

        setText(

            "reviewCount",

            storageAvailable

                ? pendingTransactions.filter(item =>

                    item.status === "review" ||

                    item.status === "unconfirmed"

                ).length

                : "—"

        );

        if (!storageAvailable) {

            emptyTable(body, 6, "Pending storage is unavailable.");

            return;

        }

        if (pendingTransactions.length === 0) {

            emptyTable(body, 6, "No pending transactions.");

            return;

        }

        pendingTransactions.forEach(transaction => {

            const row = document.createElement("tr");

            createCell(

                row,

                transaction.offlineTransactionId,

                "offline-id-cell"

            );

            createCell(row, formatDate(transaction.createdAt));

            createCell(

                row,

                transaction.items.map(item =>

                    `${item.name} × ${item.quantity}`

                ).join(", ")

            );

            createCell(

                row,

                money(transaction.estimatedTotalCents)

            );

            const statusCell = createCell(row, "");

            const status = document.createElement("span");

            status.className =

                `offline-status ${transaction.status}`;

            const labels = {

                pending: "Pending",

                review: "Needs Review",

                unconfirmed: "Unconfirmed"

            };

            status.textContent =

                labels[transaction.status] || "Needs Review";

            statusCell.appendChild(status);

            if (transaction.lastError) {

                const note = document.createElement("small");

                note.textContent = transaction.lastError;

                statusCell.appendChild(note);

            }

            const actions = createCell(row, "");

            const syncButton = createButton(

                transaction.payload

                    ? "Retry Same Transaction"

                    : "Review & Sync",

                "offline-btn-primary",

                () => openSyncReview(transaction.offlineTransactionId)

            );

            syncButton.disabled =

                !serverOnline ||

                synchronizing ||

                sessionMismatch;

            actions.appendChild(syncButton);

            // Only unsent drafts may be deleted.

            if (!transaction.payload) {

                const deleteButton = createButton(

                    "Delete",

                    "offline-btn-danger-outline",

                    () => deletePendingSale(

                        transaction.offlineTransactionId

                    )

                );

                deleteButton.disabled = synchronizing;

                actions.appendChild(deleteButton);

            }

            body.appendChild(row);

        });

    }

    function deletePendingSale(id) {

        try {

            if (!loadPendingTransactions()) return;

            const transaction = pendingTransactions.find(item =>

                item.offlineTransactionId === id

            );

            if (!transaction || transaction.payload) {

                return showMessage(

                    "Submitted transactions cannot be deleted. Resolve the transaction first.",

                    "error"

                );

            }

            if (!window.confirm("Delete this unsent pending sale?")) {

                return;

            }

            removeTransaction(id);

            renderPendingTransactions();

            showMessage("Pending draft deleted.", "success");

        } catch (error) {

            showMessage(error.message, "error");

        }

    }


    // ==========================================
    // REVIEW CURRENT PRICES AND STOCK
    // ==========================================

    async function openSyncReview(id) {

        if (synchronizing || !serverOnline) return;

        hideMessage();

        if (!loadPendingTransactions()) return;

        const transaction = pendingTransactions.find(item =>

            item.offlineTransactionId === id

        );

        if (!transaction) return;

        // Previously submitted requests must retain
        // their exact transaction ID and payment data.

        if (transaction.payload) {

            const confirmed = window.confirm(

                "Retry the exact previously submitted transaction? " +

                "Do not collect payment again. " +

                "If the sale was already recorded, the existing sale will be returned."

            );

            if (confirmed) {

                await submitTransaction(transaction);

            }

            return;

        }

        try {

            await refreshProducts(false);

            const reviewedItems = transaction.items.map(item => {

                const product = getProduct(item.productId);

                if (!product) {

                    throw new Error(

                        `${item.name} is no longer available.`

                    );

                }

                if (Number(product.quantity) < item.quantity) {

                    throw new Error(

                        `Insufficient stock for ${item.name}.`

                    );

                }

                const unitPriceCents = toCents(product.price);

                const taxRate = Number(product.taxRate);

                if (
                    !Number.isSafeInteger(unitPriceCents) ||
                    unitPriceCents < 0 ||
                    !Number.isFinite(taxRate) ||
                    taxRate < 0 ||
                    taxRate > 1
                ) {

                    throw new Error("Invalid current product information.");

                }

                return {

                    ...item,

                    name: product.name,

                    unitPriceCents,

                    taxRate

                };

            });

            activeTransaction = transaction;

            activePreview = {

                items: reviewedItems,

                ...calculateTotals(reviewedItems)

            };

            renderSyncReview();

            $("syncModal").showModal();

        } catch (error) {

            showMessage(error.message, "error");

        }

    }


    // ==========================================
    // SYNCHRONIZATION DIALOG
    // ==========================================

    function renderSyncReview() {

        hideMessage("syncModalMessage");

        const body = $("syncReviewItems");

        body.replaceChildren();

        activePreview.items.forEach(item => {

            const row = document.createElement("tr");

            createCell(row, item.name);

            createCell(row, item.quantity);

            createCell(row, money(item.unitPriceCents));

            createCell(

                row,

                money(item.unitPriceCents * item.quantity)

            );

            body.appendChild(row);

        });

        setText(

            "syncOriginalTotal",

            money(activeTransaction.estimatedTotalCents)

        );

        setText(

            "syncCurrentSubtotal",

            money(activePreview.subtotalCents)

        );

        setText(

            "syncCurrentTax",

            money(activePreview.taxCents)

        );

        setText(

            "syncCurrentTotal",

            money(activePreview.totalCents)

        );

        $("syncAmountPaid").value = "";

        $("confirmSyncCheckbox").checked = false;

        setText("syncChange", money(0));

        if (
            activeTransaction.estimatedTotalCents !==
            activePreview.totalCents
        ) {

            showMessage(

                "The total has changed. Confirm the updated price with the customer.",

                "warning",

                "syncModalMessage"

            );

        }

        updateSyncButton();

    }

    function updateSyncButton() {

        const raw = $("syncAmountPaid").value;

        const paidCents = toCents(raw);

        const validPayment =

            raw !== "" &&

            Number.isSafeInteger(paidCents) &&

            activePreview &&

            paidCents >= activePreview.totalCents;

        setText(

            "syncChange",

            validPayment

                ? money(paidCents - activePreview.totalCents)

                : money(0)

        );

        $("confirmSyncBtn").disabled =

            !validPayment ||

            !$("confirmSyncCheckbox").checked ||

            !serverOnline ||

            !storageAvailable ||

            sessionMismatch ||

            synchronizing;

    }

    function closeSyncReview() {

        if (synchronizing) return;

        $("syncModal").close();

        activeTransaction = null;

        activePreview = null;

    }


    // ==========================================
    // PREPARE IMMUTABLE CHECKOUT REQUEST
    // ==========================================

    async function confirmSynchronization() {

        if (
            !activeTransaction ||
            !activePreview ||
            synchronizing ||
            $("confirmSyncBtn").disabled
        ) return;

        try {

            if (!loadPendingTransactions()) return;

            const latest = pendingTransactions.find(item =>

                item.offlineTransactionId ===

                activeTransaction.offlineTransactionId

            );

            if (!latest || latest.payload) {

                throw new Error(

                    "Transaction changed. Close this dialog and refresh the queue."

                );

            }

            const amountPaidCents = toCents(

                $("syncAmountPaid").value

            );

            if (
                !Number.isSafeInteger(amountPaidCents) ||
                amountPaidCents < activePreview.totalCents
            ) {

                throw new Error("Insufficient cash payment.");

            }

            const payload = {

                employeeId,

                offlineTransactionId:

                    latest.offlineTransactionId,

                items: activePreview.items.map(item => ({

                    productId: item.productId,

                    quantity: item.quantity

                })),

                expectedTotalCents: activePreview.totalCents,

                amountPaid: amountPaidCents / 100,

                paymentMethod: "cash",

                customerId: null,

                redeemPoints: 0

            };

            // Save the exact request before sending it.
            // This allows safe retry after a network failure.

            updateTransaction(

                latest.offlineTransactionId,

                {

                    payload,

                    status: "unconfirmed",

                    lastError: "Awaiting server confirmation."

                }

            );

            const transaction = pendingTransactions.find(item =>

                item.offlineTransactionId ===

                latest.offlineTransactionId

            );

            await submitTransaction(transaction);

        } catch (error) {

            showMessage(

                error.message,

                "error",

                "syncModalMessage"

            );

        }

    }


    // ==========================================
    // SUBMIT TRANSACTION TO SERVER
    // ==========================================

    async function submitTransaction(transaction) {

        if (synchronizing || !transaction.payload) return;

        synchronizing = true;

        renderPendingTransactions();

        updateSyncButton();

        let confirmedSale = null;

        try {

            const connected = await checkConnection();

            if (!connected) {

                throw new Error(

                    "Connection could not be verified. Keep the same transaction for retry."

                );

            }

            const data = await apiRequest("/offline/sync", {

                method: "POST",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify(transaction.payload)

            });

            if (
                !data.sale ||
                data.sale.offlineTransactionId !==
                    transaction.offlineTransactionId
            ) {

                throw new Error(

                    "Server confirmation could not be verified."

                );

            }

            confirmedSale = data.sale;

            removeTransaction(transaction.offlineTransactionId);

            showMessage(

                `Sale ${confirmedSale.saleId} synchronized successfully. ` +

                `Total: ${money(toCents(confirmedSale.total))}. ` +

                `Change: ${money(toCents(confirmedSale.change))}.`,

                "success"

            );

            if ($("syncModal").open) {

                $("syncModal").close();

            }

            activeTransaction = null;

            activePreview = null;

        } catch (error) {

            if (confirmedSale) {

                showMessage(

                    `Sale ${confirmedSale.saleId} was recorded, but the local queue could not be updated. Do not collect payment again.`,

                    "warning"

                );

            } else {

                const requiresReview =

                    error.requiresReview ||

                    error.status === 400 ||

                    error.status === 409;

                try {

                    updateTransaction(

                        transaction.offlineTransactionId,

                        {

                            status: requiresReview

                                ? "review"

                                : "unconfirmed",

                            lastError: error.message

                        }

                    );

                } catch (storageError) {

                    showMessage(storageError.message, "error");

                }

                const message = requiresReview

                    ? `${error.message} Contact the manager before changing or replacing this transaction.`

                    : `${error.message} Retry using the same transaction ID. Do not collect payment again.`;

                showMessage(message, "error");

                if ($("syncModal").open) {

                    $("syncModal").close();

                }

                activeTransaction = null;

                activePreview = null;

            }

        } finally {

            synchronizing = false;

            renderPendingTransactions();

            updateSyncButton();

            renderCart();

        }

        // Refreshing history is separate from checkout.
        // A history failure does not mean the sale failed.

        if (confirmedSale) {

            try {

                await refreshHistory(false);

                await refreshProducts(false);

            } catch (error) {

                showMessage(

                    `Sale ${confirmedSale.saleId} is confirmed. Refresh the history and products manually.`,

                    "warning"

                );

            }

        }

    }


    // ==========================================
    // SYNCHRONIZED SALES HISTORY
    // ==========================================

    function renderHistory(sales, stats) {

        setText(

            "synchronizedCount",

            stats.totalSynchronized || 0

        );

        setText(

            "synchronizedAmount",

            money(toCents(stats.totalSalesAmount || 0))

        );

        const body = $("synchronizedHistoryBody");

        body.replaceChildren();

        if (sales.length === 0) {

            emptyTable(

                body, 7,

                "No synchronized transactions yet."

            );

            return;

        }

        sales.forEach(sale => {

            const row = document.createElement("tr");

            createCell(row, sale.saleId, "offline-id-cell");

            createCell(

                row,

                sale.offlineTransactionId,

                "offline-id-cell"

            );

            createCell(row, formatDate(sale.createdAt));

            const totalItems = (sale.items || []).reduce(

                (sum, item) => sum + Number(item.quantity),

                0

            );

            createCell(row, totalItems);

            createCell(row, money(toCents(sale.total)));

            const statusCell = createCell(row, "");

            const status = document.createElement("span");

            status.className = "offline-status synchronized";

            status.textContent = "Synchronized";

            statusCell.appendChild(status);

            const receiptCell = createCell(row, "");

            if (/^[a-f0-9]{24}$/i.test(String(sale._id))) {

                const receipt = document.createElement("a");

                receipt.href = `/sales/${sale._id}/receipt`;

                receipt.className =

                    "offline-btn offline-btn-secondary";

                receipt.textContent = "Receipt";

                receiptCell.appendChild(receipt);

            }

            body.appendChild(row);

        });

    }

    async function refreshHistory(notify = true) {

        const data = await apiRequest("/offline/history");

        if (
            String(data.employeeId) !== employeeId ||
            !Array.isArray(data.synchronizedSales) ||
            !data.stats
        ) {

            throw new Error("Invalid synchronization history response.");

        }

        renderHistory(data.synchronizedSales, data.stats);

        if (notify) {

            showMessage(

                "Synchronization history refreshed.",

                "success"

            );

        }

    }


    // ==========================================
    // EVENT LISTENERS
    // ==========================================

    $("offlineProductSearch").addEventListener(

        "input", renderProductOptions

    );

    $("offlineProductSelect").addEventListener(

        "change", updateSelectedProduct

    );

    $("addOfflineProductBtn").addEventListener(

        "click", addProductToCart

    );

    $("clearOfflineCartBtn").addEventListener("click", () => {

        cart = [];

        renderCart();

    });

    $("savePendingSaleBtn").addEventListener(

        "click", savePendingSale

    );

    $("checkConnectionBtn").addEventListener(

        "click", checkConnection

    );

    $("refreshProductsBtn").addEventListener("click", async () => {

        try {

            await refreshProducts();

        } catch (error) {

            showMessage(error.message, "error");

        }

    });

    $("refreshPendingBtn").addEventListener("click", () => {

        if (loadPendingTransactions()) {

            renderPendingTransactions();

            showMessage("Pending queue refreshed.", "success");

        }

    });

    $("refreshHistoryBtn").addEventListener("click", async () => {

        try {

            await refreshHistory();

        } catch (error) {

            showMessage(error.message, "error");

        }

    });

    $("syncAmountPaid").addEventListener(

        "input", updateSyncButton

    );

    $("confirmSyncCheckbox").addEventListener(

        "change", updateSyncButton

    );

    $("confirmSyncBtn").addEventListener(

        "click", confirmSynchronization

    );

    $("closeSyncModalBtn").addEventListener(

        "click", closeSyncReview

    );

    $("cancelSyncBtn").addEventListener(

        "click", closeSyncReview

    );

    $("syncModal").addEventListener("cancel", event => {

        event.preventDefault();

        closeSyncReview();

    });

    window.addEventListener("online", checkConnection);

    window.addEventListener("offline", () => {

        updateConnectionUI(

            false,

            "Network connection unavailable. Pending drafts can still be saved."

        );

    });

    window.addEventListener("storage", event => {

        if (event.key === STORAGE_KEY || event.key === null) {

            loadPendingTransactions();

            renderPendingTransactions();

            renderCart();

        }

    });


    // ==========================================
    // INITIALIZE OFFLINE DASHBOARD
    // ==========================================

    function initialize() {

        loadPendingTransactions();

        renderProductOptions();

        renderCart();

        renderPendingTransactions();

        renderHistory(

            initialData.synchronizedSales || [],

            initialData.stats || {}

        );

        checkConnection();

        // Check server availability every 15 seconds.
        // Transactions are never submitted automatically.

        setInterval(() => {

            if (!synchronizing) {

                checkConnection();

            }

        }, 15000);

        console.log(

            "[OFFLINE] Synchronization dashboard initialized."

        );

    }

    initialize();

})();
