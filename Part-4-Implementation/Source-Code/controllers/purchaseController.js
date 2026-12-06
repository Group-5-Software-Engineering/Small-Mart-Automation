const mongoose = require("mongoose");

const purchaseService = require("../services/purchaseService");
const supplierService = require("../services/supplierService");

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

const STATUS_LABELS = {
    draft: "Draft",
    approved: "Approved",
    ordered: "Ordered",
    partiallyReceived: "Partially Received",
    received: "Received",
    cancelled: "Cancelled"
};

const SUCCESS_MESSAGES = {
    created: "Purchase order created successfully.",
    approved: "Purchase order approved successfully.",
    ordered: "Purchase order placed successfully.",
    cancelled: "Purchase order cancelled successfully.",
    partial: "Partial shipment received successfully.",
    received: "Purchase order fully received successfully."
};

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function getSuccessMessage(req) {
    const key = String(req.query.success || "");

    return Object.prototype.hasOwnProperty.call(
        SUCCESS_MESSAGES,
        key
    ) ? SUCCESS_MESSAGES[key] : null;
}

function getErrorMessage(error) {
    if (error.name === "ValidationError") {
        return "Please check the submitted information.";
    }

    if (
        error.name === "MongoServerError" ||
        error.name === "MongoNetworkError" ||
        error.name === "MongooseServerSelectionError"
    ) {
        console.error(error);

        return "A database error occurred. Please verify the order before retrying.";
    }

    return error.message || "Unable to complete the operation.";
}

function normalizeItems(items) {
    if (!items || typeof items !== "object") {
        return [];
    }

    return Object.values(items).filter(
        item => item && typeof item === "object"
    );
}

function normalizeOrderData(body) {
    const items = normalizeItems(body.items)
        .filter(item => String(item.productId || "").trim())
        .map(item => ({
            productId: item.productId,
            orderedQuantity:
                item.orderedQuantity ?? item.quantity,
            unitCost: item.unitCost
        }));

    return {
        supplierId: body.supplierId,
        items,
        tax: body.tax === "" ? 0 : body.tax ?? 0,
        shippingCost:
            body.shippingCost === ""
                ? 0
                : body.shippingCost ?? 0,
        expectedDeliveryDate:
            body.expectedDeliveryDate || "",
        notes: body.notes || ""
    };
}

function normalizeShipmentData(body) {
    const items = normalizeItems(body.items)
        .filter(item =>
            item.selected === "on" ||
            item.selected === "true" ||
            item.selected === "1" ||
            item.selected === true
        )
        .map(item => ({
            orderItemId: item.orderItemId,
            quantity: item.quantity,
            batchId: item.batchId,
            expiryDate: item.expiryDate || ""
        }));

    return { items };
}

function validOrderId(id) {
    return mongoose.isObjectIdOrHexString(id);
}

// ==========================================
// PURCHASE ORDER DIRECTORY
// ==========================================

async function index(req, res, next) {
    try {
        const search = String(
            req.query.search || ""
        ).trim().slice(0, 200);

        const requestedStatus = String(
            req.query.status || ""
        );

        const status = ORDER_STATUSES.includes(
            requestedStatus
        ) ? requestedStatus : "";

        const requestedSupplier = String(
            req.query.supplierId || ""
        );

        const supplierId = validOrderId(
            requestedSupplier
        ) ? requestedSupplier : "";

        const [orders, stats, suppliers] =
            await Promise.all([
                purchaseService.getPurchaseOrders(
                    search,
                    status,
                    supplierId
                ),
                purchaseService.getPurchaseOrderStats(),
                supplierService.getSuppliers()
            ]);

        res.render("purchases/index", {
            user: req.user,
            activePage: "purchases",
            orders,
            stats,
            suppliers,
            search,
            status,
            supplierId,
            statuses: ORDER_STATUSES,
            statusLabels: STATUS_LABELS,
            success: getSuccessMessage(req),
            error: null
        });

    } catch (error) {
        next(error);
    }
}

// ==========================================
// RENDER NEW PURCHASE ORDER FORM
// ==========================================

async function renderNewForm(
    req,
    res,
    formData = {},
    error = null,
    statusCode = 200
) {
    const [suppliers, products] =
        await Promise.all([
            supplierService.getActiveSuppliers(),
            supplierService.getAvailableProducts()
        ]);

    res.status(statusCode).render("purchases/new", {
        user: req.user,
        activePage: "purchases",
        suppliers,
        products,
        formData,
        error
    });
}

// ==========================================
// SHOW NEW PURCHASE ORDER FORM
// ==========================================

async function showNewForm(req, res, next) {
    try {
        const supplierId = String(
            req.query.supplierId || ""
        );

        await renderNewForm(req, res, {
            supplierId: validOrderId(supplierId)
                ? supplierId
                : "",
            items: [],
            tax: 0,
            shippingCost: 0,
            expectedDeliveryDate: "",
            notes: ""
        });

    } catch (error) {
        next(error);
    }
}

// ==========================================
// CREATE PURCHASE ORDER
// ==========================================

async function createPurchaseOrder(req, res, next) {
    const data = normalizeOrderData(req.body || {});

    try {
        const order =
            await purchaseService.createPurchaseOrder(
                data,
                req.user._id
            );

        res.redirect(
            `/purchases/${order._id}?success=created`
        );

    } catch (error) {
        try {
            await renderNewForm(
                req,
                res,
                data,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {
            next(renderError);
        }
    }
}

// ==========================================
// RENDER PURCHASE ORDER DETAILS
// ==========================================

async function renderDetails(
    req,
    res,
    error = null,
    statusCode = 200
) {
    if (!validOrderId(req.params.id)) {
        return res.status(400).send(
            "Invalid purchase order ID."
        );
    }

    const [order, movements] =
        await Promise.all([
            purchaseService.getPurchaseOrderById(
                req.params.id
            ),
            purchaseService.getPurchaseOrderMovements(
                req.params.id
            )
        ]);

    const totalOrdered = order.items.reduce(
        (sum, item) =>
            sum + item.orderedQuantity,
        0
    );

    const totalReceived = order.items.reduce(
        (sum, item) =>
            sum + item.receivedQuantity,
        0
    );

    const outstanding =
        totalOrdered - totalReceived;

    const progress = totalOrdered > 0
        ? Math.round(
            totalReceived / totalOrdered * 100
        )
        : 0;

    const isManager =
        req.user.role.name === "manager";

    const canApprove =
        isManager && order.status === "draft";

    const canPlace =
        isManager && order.status === "approved";

    const canCancel =
        isManager &&
        ["draft", "approved", "ordered"]
            .includes(order.status) &&
        totalReceived === 0;

    const canReceive =
        ["manager", "inventoryClerk"]
            .includes(req.user.role.name) &&
        ["ordered", "partiallyReceived"]
            .includes(order.status);

    res.status(statusCode).render(
        "purchases/details",
        {
            user: req.user,
            activePage: "purchases",
            order,
            movements,
            totalOrdered,
            totalReceived,
            outstanding,
            progress,
            statusLabels: STATUS_LABELS,
            canApprove,
            canPlace,
            canCancel,
            canReceive,
            success: error
                ? null
                : getSuccessMessage(req),
            error
        }
    );
}

// ==========================================
// SHOW PURCHASE ORDER DETAILS
// ==========================================

async function details(req, res, next) {
    try {
        await renderDetails(req, res);

    } catch (error) {
        if (
            error.message ===
            "Purchase order not found."
        ) {
            return res.status(404).send(
                "Purchase order not found."
            );
        }

        next(error);
    }
}

// ==========================================
// HANDLE ORDER ACTION ERRORS
// ==========================================

async function handleActionError(
    req,
    res,
    next,
    error
) {
    try {
        if (
            error.message ===
            "Purchase order not found."
        ) {
            return res.status(404).send(
                "Purchase order not found."
            );
        }

        await renderDetails(
            req,
            res,
            getErrorMessage(error),
            400
        );

    } catch (renderError) {
        next(renderError);
    }
}

// ==========================================
// APPROVE PURCHASE ORDER
// ==========================================

async function approvePurchaseOrder(
    req,
    res,
    next
) {
    try {
        const order =
            await purchaseService.approvePurchaseOrder(
                req.params.id,
                req.user._id
            );

        res.redirect(
            `/purchases/${order._id}?success=approved`
        );

    } catch (error) {
        await handleActionError(
            req,
            res,
            next,
            error
        );
    }
}

// ==========================================
// PLACE PURCHASE ORDER
// ==========================================

async function placePurchaseOrder(
    req,
    res,
    next
) {
    try {
        const order =
            await purchaseService.placePurchaseOrder(
                req.params.id,
                req.user._id
            );

        res.redirect(
            `/purchases/${order._id}?success=ordered`
        );

    } catch (error) {
        await handleActionError(
            req,
            res,
            next,
            error
        );
    }
}

// ==========================================
// CANCEL PURCHASE ORDER
// ==========================================

async function cancelPurchaseOrder(
    req,
    res,
    next
) {
    try {
        const order =
            await purchaseService.cancelPurchaseOrder(
                req.params.id,
                req.body.reason,
                req.user._id
            );

        res.redirect(
            `/purchases/${order._id}?success=cancelled`
        );

    } catch (error) {
        await handleActionError(
            req,
            res,
            next,
            error
        );
    }
}

// ==========================================
// RENDER SHIPMENT RECEIVING FORM
// ==========================================

async function renderReceiveForm(
    req,
    res,
    formData = {},
    error = null,
    statusCode = 200
) {
    if (!validOrderId(req.params.id)) {
        return res.status(400).send(
            "Invalid purchase order ID."
        );
    }

    const order =
        await purchaseService.getPurchaseOrderById(
            req.params.id
        );

    if (
        !["ordered", "partiallyReceived"]
            .includes(order.status)
    ) {
        return res.status(400).send(
            "This purchase order is not awaiting delivery."
        );
    }

    const remainingItems = order.items
        .filter(item =>
            item.receivedQuantity <
            item.orderedQuantity
        )
        .map(item => ({
            _id: item._id,
            product: item.product,
            productName: item.productName,
            sku: item.sku,
            orderedQuantity: item.orderedQuantity,
            receivedQuantity: item.receivedQuantity,
            remainingQuantity:
                item.orderedQuantity -
                item.receivedQuantity,
            unitCost: item.unitCost
        }));

    const totalOrdered = order.items.reduce(
        (sum, item) =>
            sum + item.orderedQuantity,
        0
    );

    const totalReceived = order.items.reduce(
        (sum, item) =>
            sum + item.receivedQuantity,
        0
    );

    res.status(statusCode).render(
        "purchases/receive",
        {
            user: req.user,
            activePage: "purchases",
            order,
            remainingItems,
            totalOrdered,
            totalReceived,
            outstanding:
                totalOrdered - totalReceived,
            statusLabels: STATUS_LABELS,
            formData,
            error
        }
    );
}

// ==========================================
// SHOW SHIPMENT RECEIVING FORM
// ==========================================

async function showReceiveForm(
    req,
    res,
    next
) {
    try {
        await renderReceiveForm(
            req,
            res,
            { items: [] }
        );

    } catch (error) {
        if (
            error.message ===
            "Purchase order not found."
        ) {
            return res.status(404).send(
                "Purchase order not found."
            );
        }

        next(error);
    }
}

// ==========================================
// RECEIVE PURCHASE ORDER SHIPMENT
// ==========================================

async function receivePurchaseOrder(
    req,
    res,
    next
) {
    const data = normalizeShipmentData(
        req.body || {}
    );

    try {
        const result =
            await purchaseService.receivePurchaseOrder(
                req.params.id,
                data,
                req.user._id
            );

        const success =
            result.order.status === "received"
                ? "received"
                : "partial";

        res.redirect(
            `/purchases/${result.order._id}?success=${success}`
        );

    } catch (error) {
        try {
            if (
                error.message ===
                "Purchase order not found."
            ) {
                return res.status(404).send(
                    "Purchase order not found."
                );
            }

            await renderReceiveForm(
                req,
                res,
                data,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {
            next(renderError);
        }
    }
}

// ==========================================
// EXPORT CONTROLLER FUNCTIONS
// ==========================================

module.exports = {
    index,
    showNewForm,
    createPurchaseOrder,
    details,
    approvePurchaseOrder,
    placePurchaseOrder,
    cancelPurchaseOrder,
    showReceiveForm,
    receivePurchaseOrder
};
