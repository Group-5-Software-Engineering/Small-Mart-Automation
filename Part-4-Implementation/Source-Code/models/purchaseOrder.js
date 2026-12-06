const mongoose = require("mongoose");

const { Schema } = mongoose;

// Validate monetary values.
function validMoney(value) {
    return Number.isFinite(value) &&
        value >= 0 &&
        Number.isSafeInteger(Math.round(value * 100)) &&
        Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}

function toCents(value) {
    return Math.round(value * 100);
}

// Individual purchase order item.
const purchaseItemSchema = new Schema(
    {
        product: {
            type: Schema.Types.ObjectId,
            ref: "Product",
            required: true
        },

        productName: {
            type: String,
            required: true,
            trim: true
        },

        sku: {
            type: String,
            required: true,
            trim: true
        },

        orderedQuantity: {
            type: Number,
            required: true,
            min: 1,
            validate: {
                validator: Number.isSafeInteger,
                message: "Ordered quantity must be a whole number."
            }
        },

        receivedQuantity: {
            type: Number,
            default: 0,
            min: 0,
            validate: {
                validator: function (value) {
                    return Number.isSafeInteger(value) &&
                        value <= this.orderedQuantity;
                },
                message: "Received quantity cannot exceed ordered quantity."
            }
        },

        unitCost: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: validMoney,
                message: "Invalid purchase unit cost."
            }
        },

        lineTotal: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: validMoney,
                message: "Invalid purchase line total."
            }
        }
    }
);

// Main purchase order schema.
const purchaseOrderSchema = new Schema(
    {
        purchaseOrderId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            uppercase: true
        },

        supplier: {
            type: Schema.Types.ObjectId,
            ref: "Supplier",
            required: true
        },

        supplierName: {
            type: String,
            required: true,
            trim: true
        },

        items: {
            type: [purchaseItemSchema],
            required: true,
            validate: {
                validator: function (items) {
                    return Array.isArray(items) &&
                        items.length > 0;
                },
                message: "Purchase order must contain at least one product."
            }
        },

        subtotal: {
            type: Number,
            required: true,
            min: 0,
            validate: validMoney
        },

        tax: {
            type: Number,
            default: 0,
            min: 0,
            validate: validMoney
        },

        shippingCost: {
            type: Number,
            default: 0,
            min: 0,
            validate: validMoney
        },

        totalCost: {
            type: Number,
            required: true,
            min: 0,
            validate: validMoney
        },

        status: {
            type: String,
            enum: [
                "draft",
                "approved",
                "ordered",
                "partiallyReceived",
                "received",
                "cancelled"
            ],
            default: "draft"
        },

        expectedDeliveryDate: {
            type: Date,
            default: null
        },

        orderedAt: {
            type: Date,
            default: null
        },

        receivedAt: {
            type: Date,
            default: null
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "Employee",
            required: true
        },

        approvedBy: {
            type: Schema.Types.ObjectId,
            ref: "Employee",
            default: null
        },

        approvedAt: {
            type: Date,
            default: null
        },

        cancelledBy: {
            type: Schema.Types.ObjectId,
            ref: "Employee",
            default: null
        },

        cancelledAt: {
            type: Date,
            default: null
        },

        cancellationReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        notes: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

// Validate purchase order consistency.
purchaseOrderSchema.pre("validate", function () {
    const items = this.items || [];
    const productIds = new Set();

    let calculatedSubtotal = 0;
    let totalOrdered = 0;
    let totalReceived = 0;

    for (const item of items) {
        const productId = String(item.product);

        // Prevent duplicate products.
        if (productIds.has(productId)) {
            this.invalidate(
                "items",
                "Duplicate products are not allowed."
            );
        }

        productIds.add(productId);

        // Verify individual product cost.
        const expectedLineTotal =
            toCents(item.unitCost) * item.orderedQuantity;

        if (
            !Number.isSafeInteger(expectedLineTotal) ||
            expectedLineTotal !== toCents(item.lineTotal)
        ) {
            this.invalidate(
                "items",
                "Purchase item line total is incorrect."
            );
        }

        calculatedSubtotal += expectedLineTotal;
        totalOrdered += item.orderedQuantity;
        totalReceived += item.receivedQuantity;
    }

    // Verify aggregate quantities and monetary values.
    if (
        !Number.isSafeInteger(calculatedSubtotal) ||
        !Number.isSafeInteger(totalOrdered) ||
        !Number.isSafeInteger(totalReceived)
    ) {
        this.invalidate(
            "items",
            "Purchase order exceeds supported numeric limits."
        );
    }

    // Verify subtotal.
    if (calculatedSubtotal !== toCents(this.subtotal)) {
        this.invalidate(
            "subtotal",
            "Purchase order subtotal is incorrect."
        );
    }

    // Verify total purchase cost.
    const expectedTotal =
        toCents(this.subtotal) +
        toCents(this.tax) +
        toCents(this.shippingCost);

    if (
        !Number.isSafeInteger(expectedTotal) ||
        expectedTotal !== toCents(this.totalCost)
    ) {
        this.invalidate(
            "totalCost",
            "Purchase order total cost is incorrect."
        );
    }

    // Approval information is required after approval.
    const approvedStatuses = [
        "approved",
        "ordered",
        "partiallyReceived",
        "received"
    ];

    if (approvedStatuses.includes(this.status)) {
        if (!this.approvedBy || !this.approvedAt) {
            this.invalidate(
                "approvedBy",
                "Purchase order approval information is required."
            );
        }
    }

    // Ordered and delivered orders require an order date.
    const orderedStatuses = [
        "ordered",
        "partiallyReceived",
        "received"
    ];

    if (orderedStatuses.includes(this.status) && !this.orderedAt) {
        this.invalidate(
            "orderedAt",
            "Order placement date is required."
        );
    }

    // Orders awaiting delivery must not contain received stock.
    const unreceivedStatuses = [
        "draft",
        "approved",
        "ordered",
        "cancelled"
    ];

    if (
        unreceivedStatuses.includes(this.status) &&
        totalReceived !== 0
    ) {
        this.invalidate(
            "status",
            "Order status does not match received quantities."
        );
    }

    // Validate partially received orders.
    if (this.status === "partiallyReceived") {
        if (
            totalReceived <= 0 ||
            totalReceived >= totalOrdered
        ) {
            this.invalidate(
                "status",
                "Invalid partial delivery status."
            );
        }
    }

    // Validate fully received orders.
    if (this.status === "received") {
        if (
            totalOrdered <= 0 ||
            totalReceived !== totalOrdered ||
            items.some(item =>
                item.receivedQuantity !== item.orderedQuantity
            )
        ) {
            this.invalidate(
                "status",
                "All ordered quantities must be received."
            );
        }

        if (!this.receivedAt) {
            this.invalidate(
                "receivedAt",
                "Delivery completion date is required."
            );
        }
    } else if (this.receivedAt) {
        this.invalidate(
            "receivedAt",
            "Only completed deliveries can have a completion date."
        );
    }

    // Validate cancelled orders.
    if (this.status === "cancelled") {
        if (
            !this.cancelledBy ||
            !this.cancelledAt ||
            !this.cancellationReason
        ) {
            this.invalidate(
                "cancellationReason",
                "Cancellation information is required."
            );
        }
    } else if (
        this.cancelledBy ||
        this.cancelledAt ||
        this.cancellationReason
    ) {
        this.invalidate(
            "status",
            "Cancellation information requires cancelled status."
        );
    }
});

// Indexes for efficient searches and reports.
purchaseOrderSchema.index({ supplier: 1, createdAt: -1 });
purchaseOrderSchema.index({ status: 1 });
purchaseOrderSchema.index({ expectedDeliveryDate: 1 });
purchaseOrderSchema.index({ createdBy: 1 });
purchaseOrderSchema.index({ createdAt: -1 });
purchaseOrderSchema.index({ "items.product": 1 });

module.exports = mongoose.model(
    "PurchaseOrder",
    purchaseOrderSchema
);
