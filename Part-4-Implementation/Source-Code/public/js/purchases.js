document.addEventListener("DOMContentLoaded", () => {

    // ==========================================
    // PURCHASE ORDER FORM
    // ==========================================

    const form = document.getElementById(
        "purchaseOrderForm"
    );

    // This script may be loaded on other pages.
    if (!form) {
        return;
    }

    const supplierSelect =
        document.getElementById("supplierId");

    const supplierInformation =
        document.getElementById("supplierInformation");

    const deliveryDate =
        document.getElementById("expectedDeliveryDate");

    const addProductButton =
        document.getElementById("addProductButton");

    const itemsBody =
        document.getElementById("purchaseItemsBody");

    const emptyMessage =
        document.getElementById("purchaseItemsEmpty");

    const taxInput =
        document.getElementById("tax");

    const shippingInput =
        document.getElementById("shippingCost");

    const saveButton =
        document.getElementById("savePurchaseOrder");

    const errorBox =
        document.getElementById("purchaseFormError");

    const productTemplate =
        document.getElementById("purchaseProductData");

    const existingItemsTemplate =
        document.getElementById("existingPurchaseItems");

    let rowCounter = 0;

    let previousSupplier = supplierSelect.value;

    let submitting = false;

    // ==========================================
    // AVAILABLE PRODUCTS
    // ==========================================

    const products = Array.from(
        productTemplate.content.querySelectorAll("option")
    ).map(option => ({
        id: option.value,
        name: option.dataset.name,
        sku: option.dataset.sku,
        stock: Number(option.dataset.stock || 0),
        retailPrice: Number(
            option.dataset.retailPrice || 0
        )
    }));

    const productMap = new Map(
        products.map(product => [
            product.id,
            product
        ])
    );

    // ==========================================
    // HELPER FUNCTIONS
    // ==========================================

    function money(value) {

        return new Intl.NumberFormat("en-CA", {
            style: "currency",
            currency: "CAD"
        }).format(value);
    }

    function toCents(value) {

        const text = String(value ?? "").trim();

        if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
            return null;
        }

        const amount = Number(text);

        const cents = Math.round(amount * 100);

        if (
            !Number.isFinite(amount) ||
            amount < 0 ||
            !Number.isSafeInteger(cents)
        ) {
            return null;
        }

        return cents;
    }

    function positiveInteger(value) {

        const number = Number(value);

        return Number.isSafeInteger(number) &&
            number > 0
            ? number
            : null;
    }

    function showError(message) {

        errorBox.textContent = message;
        errorBox.hidden = false;

        errorBox.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    }

    function clearError() {

        errorBox.textContent = "";
        errorBox.hidden = true;
    }

    function getSelectedSupplier() {

        if (!supplierSelect.value) {
            return null;
        }

        return supplierSelect.selectedOptions[0];
    }

    function getAllowedProducts() {

        const supplier = getSelectedSupplier();

        if (!supplier) {
            return [];
        }

        const allowedIds = new Set(
            (supplier.dataset.products || "")
                .split(",")
                .filter(Boolean)
        );

        return products.filter(product =>
            allowedIds.has(product.id)
        );
    }

    function getRows() {

        return Array.from(
            itemsBody.querySelectorAll(
                ".purchase-item-row"
            )
        );
    }

    // ==========================================
    // SUPPLIER INFORMATION
    // ==========================================

    function updateSupplierInformation(
        suggestDeliveryDate = false
    ) {

        const supplier = getSelectedSupplier();

        if (!supplier) {

            supplierInformation.hidden = true;
            addProductButton.disabled = true;

            calculateTotals();

            return;
        }

        supplierInformation.hidden = false;

        document.getElementById(
            "supplierContact"
        ).textContent =
            supplier.dataset.contact || "Not specified";

        document.getElementById(
            "supplierPhone"
        ).textContent =
            supplier.dataset.phone || "Not specified";

        document.getElementById(
            "supplierEmail"
        ).textContent =
            supplier.dataset.email || "Not specified";

        document.getElementById(
            "supplierTerms"
        ).textContent =
            supplier.dataset.terms || "Not specified";

        const leadTime = Number(
            supplier.dataset.leadTime || 0
        );

        document.getElementById(
            "supplierLeadTime"
        ).textContent = `${leadTime} day(s)`;

        // Suggest delivery date using supplier lead time.

        if (
            suggestDeliveryDate &&
            Number.isSafeInteger(leadTime) &&
            leadTime >= 0
        ) {

            const date = new Date();

            date.setUTCDate(
                date.getUTCDate() + leadTime
            );

            deliveryDate.value =
                date.toISOString().slice(0, 10);
        }

        calculateTotals();
    }

    // ==========================================
    // PREVENT DUPLICATE PRODUCT SELECTION
    // ==========================================

    function updateProductOptions() {

        const rows = getRows();

        const selectedProducts = rows
            .map(row =>
                row.querySelector(
                    ".purchase-product-select"
                ).value
            )
            .filter(Boolean);

        rows.forEach(row => {

            const select = row.querySelector(
                ".purchase-product-select"
            );

            Array.from(select.options)
                .forEach(option => {

                    option.disabled =
                        Boolean(option.value) &&
                        option.value !== select.value &&
                        selectedProducts.includes(
                            option.value
                        );
                });
        });

        const allowedProducts =
            getAllowedProducts();

        addProductButton.disabled =
            submitting ||
            !supplierSelect.value ||
            allowedProducts.length === 0 ||
            rows.length >= allowedProducts.length;
    }

    // ==========================================
    // CREATE PRODUCT ROW
    // ==========================================

    function addProductRow(initialData = {}) {

        const allowedProducts =
            getAllowedProducts();

        if (allowedProducts.length === 0) {

            showError(
                "The selected supplier has no active products."
            );

            return;
        }

        if (
            getRows().length >=
            allowedProducts.length
        ) {

            showError(
                "All available product rows have been added."
            );

            return;
        }

        const index = rowCounter++;

        const row = document.createElement("tr");

        row.className = "purchase-item-row";

        // Static HTML only. Product data is added safely below.

        row.innerHTML = `
            <td>
                <select
                    class="purchase-product-select"
                    required>
                    <option value="">
                        Select product
                    </option>
                </select>

                <small class="purchase-retail-price">
                </small>
            </td>

            <td class="purchase-current-stock">
                -
            </td>

            <td>
                <input
                    type="number"
                    class="purchase-quantity-input"
                    min="1"
                    step="1"
                    required>
            </td>

            <td>
                <input
                    type="number"
                    class="purchase-cost-input"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    required>
            </td>

            <td class="purchase-line-total">
                $0.00
            </td>

            <td>
                <button
                    type="button"
                    class="purchase-btn purchase-btn-danger purchase-btn-small purchase-remove-item">
                    Remove
                </button>
            </td>
        `;

        const productSelect = row.querySelector(
            ".purchase-product-select"
        );

        const quantityInput = row.querySelector(
            ".purchase-quantity-input"
        );

        const costInput = row.querySelector(
            ".purchase-cost-input"
        );

        const removeButton = row.querySelector(
            ".purchase-remove-item"
        );

        // Field names match the purchase controller.

        productSelect.name =
            `items[${index}][productId]`;

        quantityInput.name =
            `items[${index}][orderedQuantity]`;

        costInput.name =
            `items[${index}][unitCost]`;

        productSelect.setAttribute(
            "aria-label",
            "Product"
        );

        quantityInput.setAttribute(
            "aria-label",
            "Order quantity"
        );

        costInput.setAttribute(
            "aria-label",
            "Wholesale unit cost"
        );

        // Add only products from the selected supplier.

        allowedProducts.forEach(product => {

            const option =
                document.createElement("option");

            option.value = product.id;

            option.textContent =
                `${product.sku} - ${product.name}`;

            productSelect.appendChild(option);
        });

        productSelect.value =
            initialData.productId || "";

        quantityInput.value =
            initialData.quantity ?? 1;

        costInput.value =
            initialData.unitCost ?? "";

        // Product selection event.

        productSelect.addEventListener(
            "change",
            () => {

                clearError();

                updateRowProduct(row);

                calculateTotals();
            }
        );

        quantityInput.addEventListener(
            "input",
            calculateTotals
        );

        costInput.addEventListener(
            "input",
            calculateTotals
        );

        removeButton.addEventListener(
            "click",
            () => {

                row.remove();

                clearError();

                calculateTotals();
            }
        );

        itemsBody.appendChild(row);

        updateRowProduct(row);

        calculateTotals();
    }

    // ==========================================
    // UPDATE PRODUCT INFORMATION
    // ==========================================

    function updateRowProduct(row) {

        const select = row.querySelector(
            ".purchase-product-select"
        );

        const stockCell = row.querySelector(
            ".purchase-current-stock"
        );

        const retailLabel = row.querySelector(
            ".purchase-retail-price"
        );

        const product =
            productMap.get(select.value);

        if (!product) {

            stockCell.textContent = "-";
            retailLabel.textContent = "";

            return;
        }

        stockCell.textContent =
            `${product.stock} units`;

        retailLabel.textContent =
            `Retail price: ${money(product.retailPrice)}`;
    }

    // ==========================================
    // CALCULATE PURCHASE ORDER TOTALS
    // ==========================================

    function calculateTotals() {

        const rows = getRows();

        const allowedIds = new Set(
            getAllowedProducts().map(
                product => product.id
            )
        );

        const selectedIds = new Set();

        let totalProducts = 0;

        let totalUnits = 0;

        let subtotalCents = 0;

        let valid =
            Boolean(supplierSelect.value) &&
            rows.length > 0;

        rows.forEach(row => {

            const productId = row.querySelector(
                ".purchase-product-select"
            ).value;

            const quantity = positiveInteger(
                row.querySelector(
                    ".purchase-quantity-input"
                ).value
            );

            const unitCost = toCents(
                row.querySelector(
                    ".purchase-cost-input"
                ).value
            );

            const lineTotalCell =
                row.querySelector(
                    ".purchase-line-total"
                );

            const lineTotal =
                quantity !== null &&
                unitCost !== null
                    ? quantity * unitCost
                    : null;

            const validRow =
                productId &&
                allowedIds.has(productId) &&
                !selectedIds.has(productId) &&
                quantity !== null &&
                unitCost !== null &&
                Number.isSafeInteger(lineTotal);

            if (!validRow) {

                valid = false;

                lineTotalCell.textContent = "$0.00";

                return;
            }

            selectedIds.add(productId);

            totalProducts++;

            totalUnits += quantity;

            subtotalCents += lineTotal;

            lineTotalCell.textContent =
                money(lineTotal / 100);
        });

        const taxCents = toCents(
            taxInput.value
        );

        const shippingCents = toCents(
            shippingInput.value
        );

        if (
            taxCents === null ||
            shippingCents === null
        ) {
            valid = false;
        }

        const totalCents =
            subtotalCents +
            (taxCents ?? 0) +
            (shippingCents ?? 0);

        if (
            !Number.isSafeInteger(totalUnits) ||
            !Number.isSafeInteger(subtotalCents) ||
            !Number.isSafeInteger(totalCents)
        ) {
            valid = false;
        }

        document.getElementById(
            "summaryProducts"
        ).textContent = totalProducts;

        document.getElementById(
            "summaryUnits"
        ).textContent = totalUnits;

        document.getElementById(
            "summarySubtotal"
        ).textContent =
            money(subtotalCents / 100);

        document.getElementById(
            "summaryTax"
        ).textContent =
            money((taxCents ?? 0) / 100);

        document.getElementById(
            "summaryShipping"
        ).textContent =
            money((shippingCents ?? 0) / 100);

        document.getElementById(
            "summaryTotal"
        ).textContent =
            money(totalCents / 100);

        emptyMessage.hidden =
            rows.length > 0;

        saveButton.disabled =
            submitting || !valid;

        updateProductOptions();

        return valid;
    }

    // ==========================================
    // SUPPLIER CHANGE EVENT
    // ==========================================

    supplierSelect.addEventListener(
        "change",
        () => {

            const newSupplier =
                supplierSelect.value;

            if (
                getRows().length > 0 &&
                newSupplier !== previousSupplier
            ) {

                const confirmed = window.confirm(
                    "Changing the supplier will remove " +
                    "the current order products. Continue?"
                );

                if (!confirmed) {

                    supplierSelect.value =
                        previousSupplier;

                    return;
                }

                itemsBody.replaceChildren();
            }

            previousSupplier = newSupplier;

            clearError();

            updateSupplierInformation(true);

            if (
                newSupplier &&
                getAllowedProducts().length > 0 &&
                getRows().length === 0
            ) {
                addProductRow();
            }

            calculateTotals();
        }
    );

    // ==========================================
    // FORM EVENTS
    // ==========================================

    addProductButton.addEventListener(
        "click",
        () => {

            clearError();

            addProductRow();
        }
    );

    taxInput.addEventListener(
        "input",
        calculateTotals
    );

    shippingInput.addEventListener(
        "input",
        calculateTotals
    );

    // ==========================================
    // FORM SUBMISSION
    // ==========================================

    form.addEventListener(
        "submit",
        event => {

            clearError();

            if (submitting) {

                event.preventDefault();

                return;
            }

            if (
                !calculateTotals() ||
                !form.checkValidity()
            ) {

                event.preventDefault();

                showError(
                    "Please select a supplier and complete " +
                    "all product quantities and costs."
                );

                form.reportValidity();

                return;
            }

            submitting = true;

            saveButton.disabled = true;

            addProductButton.disabled = true;

            saveButton.textContent =
                "Saving Purchase Order...";
        }
    );

    // ==========================================
    // INITIALIZE FORM
    // ==========================================

    updateSupplierInformation(false);

    // Restore previously entered data if server
    // validation failed.

    const existingItems = Array.from(
        existingItemsTemplate.content
            .querySelectorAll("div")
    );

    existingItems.forEach(item => {

        addProductRow({
            productId: item.dataset.productId,
            quantity: item.dataset.quantity,
            unitCost: item.dataset.unitCost
        });
    });

    if (
        supplierSelect.value &&
        getRows().length === 0 &&
        getAllowedProducts().length > 0
    ) {
        addProductRow();
    }

    calculateTotals();

    // Restore controls when navigating back.

    window.addEventListener("pageshow", () => {

        submitting = false;

        saveButton.textContent =
            "Save Purchase Order";

        calculateTotals();
    });

});
// ==========================================
// PURCHASE ORDER SHIPMENT RECEIVING
// ==========================================

document.addEventListener("DOMContentLoaded", () => {

    const form = document.getElementById(
        "shipmentReceiveForm"
    );

    if (!form) {
        return;
    }

    const rows = Array.from(
        form.querySelectorAll(".shipment-item-row")
    );

    const totalOrdered = Number(
        form.dataset.totalOrdered || 0
    );

    const totalReceived = Number(
        form.dataset.totalReceived || 0
    );

    const outstanding = Number(
        form.dataset.outstanding || 0
    );

    const confirmButton = document.getElementById(
        "confirmShipmentButton"
    );

    const errorBox = document.getElementById(
        "shipmentFormError"
    );

    let submitting = false;

    // ==========================================
    // HELPER FUNCTIONS
    // ==========================================

    function showError(message) {

        errorBox.textContent = message;
        errorBox.hidden = false;

        errorBox.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    }

    function clearError() {

        errorBox.textContent = "";
        errorBox.hidden = true;
    }

    function getRowFields(row) {

        return {

            checkbox: row.querySelector(
                ".shipment-checkbox"
            ),

            quantity: row.querySelector(
                ".shipment-quantity"
            ),

            batchId: row.querySelector(
                ".shipment-batch-id"
            ),

            expiryDate: row.querySelector(
                ".shipment-expiry-date"
            ),

            remaining: Number(
                row.dataset.remaining
            ),

            productName:
                row.dataset.productName
        };
    }

    // ==========================================
    // ENABLE OR DISABLE PRODUCT INPUTS
    // ==========================================

    function updateRowState(row) {

        const fields = getRowFields(row);

        const selected = fields.checkbox.checked;

        fields.quantity.disabled = !selected;

        fields.batchId.disabled = !selected;

        fields.expiryDate.disabled = !selected;

        fields.quantity.required = selected;

        fields.batchId.required = selected;

        row.classList.toggle(
            "shipment-row-selected",
            selected
        );

        if (
            selected &&
            fields.quantity.value === ""
        ) {

            fields.quantity.value = 1;
        }
    }

    // ==========================================
    // CALCULATE SHIPMENT SUMMARY
    // ==========================================

    function calculateShipment() {

        let selectedProducts = 0;

        let currentUnits = 0;

        let valid = true;

        const batchIds = new Set();

        rows.forEach(row => {

            const fields = getRowFields(row);

            if (!fields.checkbox.checked) {
                return;
            }

            selectedProducts++;

            const quantity = Number(
                fields.quantity.value
            );

            const batchId = fields.batchId.value
                .trim()
                .toUpperCase();

            const validQuantity =
                Number.isSafeInteger(quantity) &&
                quantity > 0 &&
                quantity <= fields.remaining;

            if (!validQuantity) {

                valid = false;

            } else {

                currentUnits += quantity;
            }

            if (
                !batchId ||
                batchId.length > 100 ||
                batchIds.has(batchId)
            ) {

                valid = false;

            } else {

                batchIds.add(batchId);
            }

            if (!fields.expiryDate.checkValidity()) {

                valid = false;
            }
        });

        if (
            selectedProducts === 0 ||
            currentUnits <= 0 ||
            currentUnits > outstanding
        ) {

            valid = false;
        }

        const projectedReceived =
            totalReceived + currentUnits;

        const projectedRemaining =
            Math.max(
                0,
                outstanding - currentUnits
            );

        const progress = totalOrdered > 0
            ? Math.min(
                100,
                Math.round(
                    projectedReceived /
                    totalOrdered * 100
                )
            )
            : 0;

        let projectedStatus = totalReceived > 0
            ? "Partially Received"
            : "Ordered";

        if (currentUnits > 0) {

            projectedStatus =
                projectedRemaining === 0
                    ? "Received"
                    : "Partially Received";
        }

        document.getElementById(
            "shipmentSelectedProducts"
        ).textContent = selectedProducts;

        document.getElementById(
            "shipmentCurrentUnits"
        ).textContent = currentUnits;

        document.getElementById(
            "shipmentProjectedReceived"
        ).textContent = projectedReceived;

        document.getElementById(
            "shipmentProjectedRemaining"
        ).textContent = projectedRemaining;

        document.getElementById(
            "shipmentProjectedStatus"
        ).textContent = projectedStatus;

        document.getElementById(
            "shipmentProgressText"
        ).textContent = `${progress}%`;

        document.getElementById(
            "shipmentProgressBar"
        ).value = projectedReceived;

        confirmButton.disabled =
            submitting || !valid;

        return valid;
    }

    // ==========================================
    // PRODUCT ROW EVENTS
    // ==========================================

    rows.forEach(row => {

        const fields = getRowFields(row);

        fields.checkbox.addEventListener(
            "change",
            () => {

                clearError();

                updateRowState(row);

                calculateShipment();
            }
        );

        fields.quantity.addEventListener(
            "input",
            calculateShipment
        );

        fields.batchId.addEventListener(
            "input",
            calculateShipment
        );

        fields.expiryDate.addEventListener(
            "change",
            calculateShipment
        );

        updateRowState(row);
    });

    // ==========================================
    // SELECT ALL PRODUCTS
    // ==========================================

    document.getElementById(
        "selectAllShipmentItems"
    ).addEventListener("click", () => {

        clearError();

        rows.forEach(row => {

            const fields = getRowFields(row);

            fields.checkbox.checked = true;

            updateRowState(row);
        });

        calculateShipment();
    });

    // ==========================================
    // CLEAR PRODUCT SELECTION
    // ==========================================

    document.getElementById(
        "clearShipmentItems"
    ).addEventListener("click", () => {

        clearError();

        rows.forEach(row => {

            const fields = getRowFields(row);

            fields.checkbox.checked = false;

            updateRowState(row);
        });

        calculateShipment();
    });

    // ==========================================
    // FILL REMAINING QUANTITIES
    // ==========================================

    document.getElementById(
        "fillRemainingQuantities"
    ).addEventListener("click", () => {

        clearError();

        rows.forEach(row => {

            const fields = getRowFields(row);

            if (fields.checkbox.checked) {

                fields.quantity.value =
                    fields.remaining;
            }
        });

        calculateShipment();
    });

    // ==========================================
    // FORM SUBMISSION
    // ==========================================

    form.addEventListener("submit", event => {

        clearError();

        if (submitting) {

            event.preventDefault();

            return;
        }

        if (
            !calculateShipment() ||
            !form.checkValidity()
        ) {

            event.preventDefault();

            showError(
                "Please select at least one product, " +
                "enter valid quantities and unique batch IDs."
            );

            form.reportValidity();

            return;
        }

        const confirmed = window.confirm(
            "Confirm this shipment? " +
            "Inventory quantities and stock records " +
            "will be updated."
        );

        if (!confirmed) {

            event.preventDefault();

            return;
        }

        submitting = true;

        confirmButton.disabled = true;

        confirmButton.textContent =
            "Receiving Shipment...";
    });

    // ==========================================
    // INITIALIZE SUMMARY
    // ==========================================

    calculateShipment();

    window.addEventListener("pageshow", () => {

        submitting = false;

        confirmButton.textContent =
            "Confirm Shipment";

        calculateShipment();
    });

});
