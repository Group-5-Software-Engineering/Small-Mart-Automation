const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const PurchaseOrder = require("../models/purchaseOrder");
const Supplier = require("../models/supplier");
const Product = require("../models/product");
const Employee = require("../models/employee");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

require("../models/role");

const stockSubject = require("../patterns/stockObserver");

// ==========================================
// PURCHASE ORDER CONSTANTS
// ==========================================

const ORDER_STATUSES = [
    "draft",
    "approved",
    "ordered",
    "partiallyReceived",
    "received",
    "cancelled"
];

const OPEN_STATUSES = [
    "draft",
    "approved",
    "ordered",
    "partiallyReceived"
];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function generatePurchaseOrderId() {
    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `PO-${date}-${randomUUID().toUpperCase()}`;
}

function validateId(value, message) {
    if (!mongoose.isObjectIdOrHexString(value)) {
        throw new Error(message);
    }

    return String(value).toLowerCase();
}

function positiveInteger(value, label) {
    if (
        !["string", "number"].includes(typeof value) ||
        String(value).trim() === ""
    ) {
        throw new Error(`${label} is required.`);
    }

    const number = Number(value);

    if (!Number.isSafeInteger(number) || number <= 0) {
        throw new Error(
            `${label} must be a positive whole number.`
        );
    }

    return number;
}

function toCents(value, label = "Amount") {
    if (
        !["string", "number"].includes(typeof value) ||
        String(value).trim() === ""
    ) {
        throw new Error(`${label} is required.`);
    }

    const amount = Number(value);
    const cents = Math.round(amount * 100);

    if (
        !Number.isFinite(amount) ||
        amount < 0 ||
        !Number.isSafeInteger(cents) ||
        Math.abs(amount * 100 - cents) > 0.000001
    ) {
        throw new Error(
            `${label} must be a valid non-negative monetary amount.`
        );
    }

    return cents;
}

function safeAdd(a, b) {
    const result = a + b;

    if (!Number.isSafeInteger(result)) {
        throw new Error("Numeric limit exceeded.");
    }

    return result;
}

function parseDate(value, label) {
    if (!value) {
        return null;
    }

    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        throw new Error(`Invalid ${label}.`);
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        throw new Error(`Invalid ${label}.`);
    }

    return date;
}

function todayDate() {
    return new Date().toISOString().slice(0, 10);
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ==========================================
// EMPLOYEE AUTHORIZATION
// ==========================================

async function verifyEmployee(
    employeeId,
    allowedRoles,
    session
) {
    validateId(employeeId, "Invalid employee ID.");

    const employee = await Employee.findById(employeeId)
        .session(session)
        .populate("role");

    if (
        !employee ||
        employee.status !== "active" ||
        !employee.role ||
        !allowedRoles.includes(employee.role.name)
    ) {
        throw new Error(
            "You are not authorized to perform this operation."
        );
    }

    return employee;
}

// ==========================================
// TRANSACTION HELPER
// ==========================================

async function runTransaction(operation) {
    await Promise.all([
        PurchaseOrder.init(),
        Supplier.init(),
        Product.init(),
        StockBatch.init(),
        StockMovement.init()
    ]);

    const session = await mongoose.startSession();

    let result;

    try {
        await session.withTransaction(async () => {
            result = await operation(session);
        });

        return result;

    } finally {
        await session.endSession();
    }
}

// ==========================================
// GET ACTIVE SUPPLIER
// ==========================================

async function getActiveSupplier(supplierId, session) {
    validateId(supplierId, "Invalid supplier ID.");

    const supplier = await Supplier.findOne({
        _id: supplierId,
        status: "active"
    }).session(session);

    if (!supplier) {
        throw new Error("Active supplier not found.");
    }

    return supplier;
}

// ==========================================
// CREATE PURCHASE ORDER
// ==========================================

async function createPurchaseOrder(data, employeeId) {
    if (!data || typeof data !== "object") {
        throw new Error("Invalid purchase order information.");
    }

    const supplierId = validateId(
        data.supplierId,
        "Please select a valid supplier."
    );

    if (
        !Array.isArray(data.items) ||
        data.items.length === 0
    ) {
        throw new Error(
            "Please add at least one product."
        );
    }

    const taxCents = toCents(
        data.tax ?? 0,
        "Tax"
    );

    const shippingCents = toCents(
        data.shippingCost ?? 0,
        "Shipping cost"
    );

    const expectedDeliveryDate = parseDate(
        data.expectedDeliveryDate,
        "expected delivery date"
    );

    if (
        expectedDeliveryDate &&
        expectedDeliveryDate.toISOString().slice(0, 10)
            < todayDate()
    ) {
        throw new Error(
            "Expected delivery date cannot be in the past."
        );
    }

    const notes = String(data.notes || "").trim();

    if (notes.length > 1000) {
        throw new Error(
            "Notes cannot exceed 1000 characters."
        );
    }

    const purchaseOrderId = generatePurchaseOrderId();

    return runTransaction(async session => {
        await verifyEmployee(
            employeeId,
            ["manager"],
            session
        );

        const supplier = await getActiveSupplier(
            supplierId,
            session
        );

        const allowedProducts = new Set(
            supplier.products.map(id => String(id))
        );

        const selectedProducts = new Set();

        const items = [];

        let subtotalCents = 0;

        for (const request of data.items) {
            if (!request || typeof request !== "object") {
                throw new Error("Invalid purchase item.");
            }

            const productId = validateId(
                request.productId,
                "Invalid product ID."
            );

            if (selectedProducts.has(productId)) {
                throw new Error(
                    "Duplicate products are not allowed."
                );
            }

            selectedProducts.add(productId);

            if (!allowedProducts.has(productId)) {
                throw new Error(
                    "Selected product is not supplied by this supplier."
                );
            }

            const product = await Product.findOne({
                _id: productId,
                status: "active"
            }).session(session);

            if (!product) {
                throw new Error("Active product not found.");
            }

            const quantity = positiveInteger(
                request.orderedQuantity ?? request.quantity,
                "Ordered quantity"
            );

            const unitCostCents = toCents(
                request.unitCost,
                "Unit cost"
            );

            const lineTotalCents =
                quantity * unitCostCents;

            if (!Number.isSafeInteger(lineTotalCents)) {
                throw new Error(
                    "Purchase item cost is too large."
                );
            }

            subtotalCents = safeAdd(
                subtotalCents,
                lineTotalCents
            );

            items.push({
                product: product._id,
                productName: product.name,
                sku: product.sku,
                orderedQuantity: quantity,
                receivedQuantity: 0,
                unitCost: unitCostCents / 100,
                lineTotal: lineTotalCents / 100
            });
        }

        const totalCents = safeAdd(
            safeAdd(subtotalCents, taxCents),
            shippingCents
        );

        const [order] = await PurchaseOrder.create([{
            purchaseOrderId,
            supplier: supplier._id,
            supplierName: supplier.name,
            items,
            subtotal: subtotalCents / 100,
            tax: taxCents / 100,
            shippingCost: shippingCents / 100,
            totalCost: totalCents / 100,
            status: "draft",
            expectedDeliveryDate,
            createdBy: employeeId,
            notes
        }], { session });

        return order;
    });
}

// ==========================================
// GET PURCHASE ORDERS
// ==========================================

async function getPurchaseOrders(
    search = "",
    status = "",
    supplierId = ""
) {
    const filter = {};

    search = String(search || "").trim();
    status = String(status || "").trim();

    if (search.length > 200) {
        throw new Error("Search query is too long.");
    }

    if (status) {
        if (!ORDER_STATUSES.includes(status)) {
            throw new Error("Invalid purchase order status.");
        }

        filter.status = status;
    }

    if (supplierId) {
        filter.supplier = validateId(
            supplierId,
            "Invalid supplier ID."
        );
    }

    if (search) {
        const regex = new RegExp(
            escapeRegex(search),
            "i"
        );

        filter.$or = [
            { purchaseOrderId: regex },
            { supplierName: regex },
            { "items.productName": regex },
            { "items.sku": regex }
        ];
    }

    return PurchaseOrder.find(filter)
        .populate("supplier", "name supplierId status")
        .populate("createdBy", "name email")
        .populate("approvedBy", "name email")
        .sort({ createdAt: -1 });
}

// ==========================================
// GET PURCHASE ORDER DETAILS
// ==========================================

async function getPurchaseOrderById(id) {
    validateId(id, "Invalid purchase order ID.");

    const order = await PurchaseOrder.findById(id)
        .populate("supplier")
        .populate("createdBy", "name email")
        .populate("approvedBy", "name email")
        .populate("cancelledBy", "name email")
        .populate(
            "items.product",
            "name sku quantity status image category"
        );

    if (!order) {
        throw new Error("Purchase order not found.");
    }

    return order;
}

// ==========================================
// GET PURCHASE ORDER STATISTICS
// ==========================================

async function getPurchaseOrderStats() {
    const orders = await PurchaseOrder.find()
        .select("status totalCost items expectedDeliveryDate");

    const stats = {
        totalOrders: orders.length,
        draftOrders: 0,
        approvedOrders: 0,
        orderedOrders: 0,
        partiallyReceivedOrders: 0,
        receivedOrders: 0,
        cancelledOrders: 0,
        openOrders: 0,
        overdueOrders: 0,
        totalOrderedUnits: 0,
        totalReceivedUnits: 0,
        outstandingUnits: 0,
        totalPurchaseCost: 0,
        openOrderValue: 0
    };

    const statusKeys = {
        draft: "draftOrders",
        approved: "approvedOrders",
        ordered: "orderedOrders",
        partiallyReceived: "partiallyReceivedOrders",
        received: "receivedOrders",
        cancelled: "cancelledOrders"
    };

    let completedCostCents = 0;
    let openCostCents = 0;

    for (const order of orders) {
        const key = statusKeys[order.status];

        if (key) {
            stats[key]++;
        }

        if (OPEN_STATUSES.includes(order.status)) {
            stats.openOrders++;

            openCostCents = safeAdd(
                openCostCents,
                toCents(order.totalCost)
            );
        }

        if (
            ["ordered", "partiallyReceived"].includes(order.status) &&
            order.expectedDeliveryDate &&
            order.expectedDeliveryDate.toISOString().slice(0, 10)
                < todayDate()
        ) {
            stats.overdueOrders++;
        }

        if (order.status === "received") {
            completedCostCents = safeAdd(
                completedCostCents,
                toCents(order.totalCost)
            );
        }

        if (order.status !== "cancelled") {
            for (const item of order.items) {
                stats.totalOrderedUnits = safeAdd(
                    stats.totalOrderedUnits,
                    item.orderedQuantity
                );

                stats.totalReceivedUnits = safeAdd(
                    stats.totalReceivedUnits,
                    item.receivedQuantity
                );
            }
        }
    }

    stats.outstandingUnits =
        stats.totalOrderedUnits -
        stats.totalReceivedUnits;

    stats.totalPurchaseCost =
        completedCostCents / 100;

    stats.openOrderValue =
        openCostCents / 100;

    return stats;
}

// ==========================================
// FIND ORDER INSIDE TRANSACTION
// ==========================================

async function findOrder(id, session) {
    validateId(id, "Invalid purchase order ID.");

    const order = await PurchaseOrder.findById(id)
        .session(session);

    if (!order) {
        throw new Error("Purchase order not found.");
    }

    return order;
}

// ==========================================
// RECHECK SUPPLIER AND PRODUCTS
// ==========================================

async function verifyOrderProducts(order, session) {
    const supplier = await getActiveSupplier(
        order.supplier,
        session
    );

    const allowedProducts = new Set(
        supplier.products.map(id => String(id))
    );

    for (const item of order.items) {
        if (!allowedProducts.has(String(item.product))) {
            throw new Error(
                `${item.productName} is no longer supplied by this supplier.`
            );
        }

        const product = await Product.findOne({
            _id: item.product,
            status: "active"
        }).session(session);

        if (!product) {
            throw new Error(
                `${item.productName} is no longer active.`
            );
        }
    }
}

// ==========================================
// APPROVE PURCHASE ORDER
// ==========================================

async function approvePurchaseOrder(id, employeeId) {
    return runTransaction(async session => {
        await verifyEmployee(
            employeeId,
            ["manager"],
            session
        );

        const order = await findOrder(id, session);

        if (order.status !== "draft") {
            throw new Error(
                "Only draft purchase orders can be approved."
            );
        }

        await verifyOrderProducts(order, session);

        order.status = "approved";
        order.approvedBy = employeeId;
        order.approvedAt = new Date();

        await order.save({ session });

        return order;
    });
}

// ==========================================
// PLACE PURCHASE ORDER
// ==========================================

async function placePurchaseOrder(id, employeeId) {
    return runTransaction(async session => {
        await verifyEmployee(
            employeeId,
            ["manager"],
            session
        );

        const order = await findOrder(id, session);

        if (order.status !== "approved") {
            throw new Error(
                "Only approved purchase orders can be placed."
            );
        }

        await verifyOrderProducts(order, session);

        order.status = "ordered";
        order.orderedAt = new Date();

        await order.save({ session });

        return order;
    });
}

// ==========================================
// CANCEL PURCHASE ORDER
// ==========================================

async function cancelPurchaseOrder(
    id,
    reason,
    employeeId
) {
    reason = String(reason || "").trim();

    if (!reason || reason.length > 500) {
        throw new Error(
            "A cancellation reason of 1 to 500 characters is required."
        );
    }

    return runTransaction(async session => {
        await verifyEmployee(
            employeeId,
            ["manager"],
            session
        );

        const order = await findOrder(id, session);

        if (
            !["draft", "approved", "ordered"]
                .includes(order.status)
        ) {
            throw new Error(
                "This purchase order cannot be cancelled."
            );
        }

        if (
            order.items.some(
                item => item.receivedQuantity > 0
            )
        ) {
            throw new Error(
                "An order with received stock cannot be cancelled."
            );
        }

        order.status = "cancelled";
        order.cancelledBy = employeeId;
        order.cancelledAt = new Date();
        order.cancellationReason = reason;

        await order.save({ session });

        return order;
    });
}

// ==========================================
// VALIDATE SHIPMENT REQUEST
// ==========================================

function normalizeShipment(data) {
    if (
        !data ||
        !Array.isArray(data.items) ||
        data.items.length === 0
    ) {
        throw new Error(
            "Please select at least one shipment item."
        );
    }

    const selectedItems = new Set();
    const batchIds = new Set();

    return data.items.map(item => {
        if (!item || typeof item !== "object") {
            throw new Error("Invalid shipment item.");
        }

        const orderItemId = validateId(
            item.orderItemId,
            "Invalid purchase order item."
        );

        if (selectedItems.has(orderItemId)) {
            throw new Error(
                "Duplicate shipment items are not allowed."
            );
        }

        selectedItems.add(orderItemId);

        const quantity = positiveInteger(
            item.quantity,
            "Received quantity"
        );

        const batchId = String(
            item.batchId || ""
        ).trim();

        if (!batchId || batchId.length > 100) {
            throw new Error(
                "A valid batch ID is required."
            );
        }

        if (batchIds.has(batchId)) {
            throw new Error(
                "Duplicate batch IDs in shipment."
            );
        }

        batchIds.add(batchId);

        const expiryDate = parseDate(
            item.expiryDate,
            "expiry date"
        );

        if (
            expiryDate &&
            expiryDate.toISOString().slice(0, 10)
                < todayDate()
        ) {
            throw new Error(
                "Cannot receive already expired stock."
            );
        }

        return {
            orderItemId,
            quantity,
            batchId,
            expiryDate
        };
    });
}

// ==========================================
// RECEIVE PURCHASE ORDER SHIPMENT
// ==========================================

async function receivePurchaseOrder(
    id,
    data,
    employeeId
) {
    const shipmentItems = normalizeShipment(data);

    let result;

    try {
        result = await runTransaction(async session => {
            await verifyEmployee(
                employeeId,
                ["manager", "inventoryClerk"],
                session
            );

            const order = await findOrder(id, session);

            if (
                !["ordered", "partiallyReceived"]
                    .includes(order.status)
            ) {
                throw new Error(
                    "This purchase order is not awaiting delivery."
                );
            }

            // Events are local to this transaction attempt.
            // They will only be published after commit.

            const stockEvents = [];
            const receivedBatches = [];

            for (const request of shipmentItems) {
                const orderItem = order.items.id(
                    request.orderItemId
                );

                if (!orderItem) {
                    throw new Error(
                        "Shipment item does not belong to this order."
                    );
                }

                const remainingQuantity =
                    orderItem.orderedQuantity -
                    orderItem.receivedQuantity;

                if (request.quantity > remainingQuantity) {
                    throw new Error(
                        `Received quantity exceeds remaining quantity for ${orderItem.productName}.`
                    );
                }

                const product = await Product.findOne({
                    _id: orderItem.product,
                    status: "active"
                }).session(session);

                if (!product) {
                    throw new Error(
                        `Active product not found: ${orderItem.productName}.`
                    );
                }

                const existingBatch = await StockBatch.findOne({
                    batchId: request.batchId
                }).session(session);

                if (existingBatch) {
                    throw new Error(
                        `Batch ID already exists: ${request.batchId}.`
                    );
                }

                const previousQuantity = product.quantity;

                const newQuantity = safeAdd(
                    previousQuantity,
                    request.quantity
                );

                // 1. Create the stock batch.

                const [batch] = await StockBatch.create([{
                    batchId: request.batchId,
                    product: product._id,
                    quantity: request.quantity,
                    expiryDate: request.expiryDate,
                    receivedDate: new Date(),
                    receivedBy: employeeId
                }], { session });

                // 2. Update the product stock quantity.

                product.quantity = newQuantity;

                await product.save({ session });

                // 3. Record the inventory movement.
                // The PO ID links the movement to its order.
                // The batch ID is preserved in the reason.

                await StockMovement.create([{
                    product: product._id,
                    movementType: "RECEIVE",
                    quantityDelta: request.quantity,
                    previousQuantity,
                    newQuantity,
                    reason:
                        `Purchase order shipment: ${order.purchaseOrderId}. ` +
                        `Batch: ${request.batchId}.`,
                    performedBy: employeeId,
                    referenceId: order.purchaseOrderId
                }], { session });

                // 4. Update received purchase quantity.

                orderItem.receivedQuantity = safeAdd(
                    orderItem.receivedQuantity,
                    request.quantity
                );

                receivedBatches.push(batch);

                stockEvents.push({
                    type: "RECEIVE",
                    product,
                    quantityDelta: request.quantity,
                    purchaseOrderId: order.purchaseOrderId,
                    batchId: request.batchId
                });
            }

            // 5. Determine the new order status.

            const fullyReceived = order.items.every(
                item =>
                    item.receivedQuantity ===
                    item.orderedQuantity
            );

            if (fullyReceived) {
                order.status = "received";
                order.receivedAt = new Date();
            } else {
                order.status = "partiallyReceived";
            }

            // 6. Save purchase order within the same transaction.

            await order.save({ session });

            return {
                order,
                receivedBatches,
                stockEvents
            };
        });

    } catch (error) {
        if (error.code === 11000) {
            throw new Error(
                "A shipment batch ID already exists."
            );
        }

        throw error;
    }

    // 7. Notify observers only after successful commit.

    for (const event of result.stockEvents) {
        try {
            await stockSubject.notify(event);
        } catch (error) {
            console.error(
                "Stock notification failed:",
                error.message
            );
        }
    }

    return {
        order: result.order,
        receivedBatches: result.receivedBatches
    };
}

// ==========================================
// GET PURCHASE ORDER STOCK MOVEMENTS
// ==========================================

async function getPurchaseOrderMovements(id) {
    validateId(id, "Invalid purchase order ID.");

    const order = await PurchaseOrder.findById(id);

    if (!order) {
        throw new Error("Purchase order not found.");
    }

    return StockMovement.find({
        referenceId: order.purchaseOrderId,
        movementType: "RECEIVE"
    })
        .populate("product", "name sku")
        .populate("performedBy", "name email")
        .sort({ createdAt: -1 });
}

// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {
    createPurchaseOrder,
    getPurchaseOrders,
    getPurchaseOrderById,
    getPurchaseOrderStats,
    approvePurchaseOrder,
    placePurchaseOrder,
    cancelPurchaseOrder,
    receivePurchaseOrder,
    getPurchaseOrderMovements
};
