
const mongoose = require("mongoose");

const Schema = mongoose.Schema;


// ==========================================
// RETURN BATCH ALLOCATION SCHEMA
// ==========================================

const returnBatchSchema = new Schema({

    batch: {
        type: Schema.Types.ObjectId,
        ref: "StockBatch",
        required: true
    },

    batchId: {
        type: String,
        required: true
    },

    quantity: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger
    },

    restored: {
        type: Boolean,
        required: true
    }

}, {
    _id: false
});


// ==========================================
// RETURN ITEM SCHEMA
// ==========================================

const returnItemSchema = new Schema({

    saleItemId: {
        type: Schema.Types.ObjectId,
        required: true
    },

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

    quantity: {
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger
    },

    unitPrice: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },


    // Original loyalty discount allocated
    // to the returned product quantity.

    discountAmount: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isFinite
    },


    // Refund amount after original discount,
    // excluding tax.

    refundSubtotal: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    refundTax: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    refundTotal: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    reason: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },

    condition: {
        type: String,
        enum: [
            "sellable",
            "damaged",
            "expired"
        ],
        required: true
    },

    restockedQuantity: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
            validator: function (value) {

                return Number.isSafeInteger(value) &&
                    value <= this.quantity;

            },
            message: "Invalid restocked quantity."
        }
    },

    batchAllocations: {
        type: [returnBatchSchema],
        required: true,
        validate: {
            validator: function (allocations) {

                const totalQuantity = allocations.reduce(

                    (sum, allocation) =>
                        sum + allocation.quantity,

                    0

                );

                const restoredQuantity = allocations

                    .filter(allocation => allocation.restored)

                    .reduce(

                        (sum, allocation) =>
                            sum + allocation.quantity,

                        0

                    );

                return totalQuantity === this.quantity &&
                    restoredQuantity === this.restockedQuantity &&
                    (
                        this.condition === "sellable" ||
                        restoredQuantity === 0
                    );

            },

            message: "Invalid return batch allocations."
        }
    }

});


// ==========================================
// MAIN RETURN SCHEMA
// ==========================================

const returnSchema = new Schema({

    returnId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    sale: {
        type: Schema.Types.ObjectId,
        ref: "Sale",
        required: true
    },

    saleId: {
        type: String,
        required: true,
        trim: true
    },


    // ======================================
    // CUSTOMER INFORMATION
    // ======================================

    customer: {
        type: Schema.Types.ObjectId,
        ref: "Customer",
        default: null
    },

    customerName: {
        type: String,
        trim: true,
        default: ""
    },

    customerMembershipId: {
        type: String,
        trim: true,
        default: ""
    },


    // ======================================
    // RETURNED PRODUCTS
    // ======================================

    items: {
        type: [returnItemSchema],
        required: true,
        validate: {
            validator: function (items) {

                return items.length > 0;

            },
            message: "A return must contain at least one product."
        }
    },


    // ======================================
    // REFUND INFORMATION
    // ======================================

    refundSubtotal: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    refundTax: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    refundTotal: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isFinite
    },

    refundMethod: {
        type: String,
        enum: ["cash", "card"],
        required: true
    },


    // ======================================
    // LOYALTY RETURN INFORMATION
    // ======================================

    loyaltyDiscountReturned: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isFinite
    },


    // Previously earned points removed
    // because products were returned.

    loyaltyPointsReversed: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger
    },


    // Previously redeemed points restored
    // to the customer's loyalty account.

    loyaltyPointsRestored: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger
    },


    // Signed balances are intentional.
    // A legitimate return may create
    // a negative loyalty balance.

    loyaltyBalanceBefore: {
        type: Number,
        default: 0,
        validate: Number.isSafeInteger
    },

    loyaltyBalanceAfter: {
        type: Number,
        default: 0,
        validate: Number.isSafeInteger
    },


    // Confirms that customer loyalty
    // adjustments were processed.

    loyaltyProcessed: {
        type: Boolean,
        default: false
    },


    // ======================================
    // EMPLOYEE AND RETURN STATUS
    // ======================================

    processedBy: {
        type: Schema.Types.ObjectId,
        ref: "Employee",
        required: true
    },

    status: {
        type: String,
        enum: ["completed"],
        default: "completed"
    }

}, {
    timestamps: true
});


// ==========================================
// REFUND AND LOYALTY VALIDATION
// ==========================================

returnSchema.pre("validate", function () {

    const toCents = amount =>
        Math.round(Number(amount) * 100);

    let subtotal = 0;

    let tax = 0;

    let total = 0;

    let totalDiscount = 0;


    // ======================================
    // VALIDATE INDIVIDUAL RETURN ITEMS
    // ======================================

    for (const item of this.items || []) {

        const itemSubtotal =
            toCents(item.refundSubtotal);

        const itemTax =
            toCents(item.refundTax);

        const itemTotal =
            toCents(item.refundTotal);

        const itemDiscount =
            toCents(item.discountAmount ?? 0);

        const originalItemAmount =
            toCents(item.unitPrice) * item.quantity;


        // Validate monetary values.

        if (
            ![
                itemSubtotal,
                itemTax,
                itemTotal,
                itemDiscount,
                originalItemAmount
            ].every(value =>
                Number.isSafeInteger(value) &&
                value >= 0
            )
        ) {

            this.invalidate(
                "items",
                "Invalid return monetary amount."
            );

        }


        // Discount cannot exceed original
        // product purchase amount.

        if (itemDiscount > originalItemAmount) {

            this.invalidate(
                "items",
                "Return discount exceeds original item amount."
            );

        }


        // Refund must exclude the original
        // loyalty discount.

        if (
            originalItemAmount - itemDiscount !==
            itemSubtotal
        ) {

            this.invalidate(
                "items",
                "Invalid discounted refund subtotal."
            );

        }


        // Refund subtotal + tax = refund total.

        if (itemSubtotal + itemTax !== itemTotal) {

            this.invalidate(
                "items",
                "Invalid item refund calculation."
            );

        }

        subtotal += itemSubtotal;

        tax += itemTax;

        total += itemTotal;

        totalDiscount += itemDiscount;

    }


    // ======================================
    // VALIDATE AGGREGATED MONETARY VALUES
    // ======================================

    if (
        ![
            subtotal,
            tax,
            total,
            totalDiscount
        ].every(value =>
            Number.isSafeInteger(value) &&
            value >= 0
        )
    ) {

        this.invalidate(
            "refundTotal",
            "Return amount is too large or invalid."
        );

    }


    // ======================================
    // VALIDATE TOTAL REFUND
    // ======================================

    if (subtotal !== toCents(this.refundSubtotal)) {

        this.invalidate(
            "refundSubtotal",
            "Refund subtotal does not match returned items."
        );

    }

    if (tax !== toCents(this.refundTax)) {

        this.invalidate(
            "refundTax",
            "Refund tax does not match returned items."
        );

    }

    if (
        total !== toCents(this.refundTotal) ||
        subtotal + tax !== total
    ) {

        this.invalidate(
            "refundTotal",
            "Invalid total refund amount."
        );

    }


    // ======================================
    // VALIDATE TOTAL LOYALTY DISCOUNT
    // ======================================

    if (
        totalDiscount !==
        toCents(this.loyaltyDiscountReturned)
    ) {

        this.invalidate(
            "loyaltyDiscountReturned",
            "Return discount does not match returned items."
        );

    }


    // ======================================
    // VALIDATE GUEST CUSTOMER RETURNS
    // ======================================

    if (!this.customer) {

        const guestLoyaltyValues = [

            this.loyaltyDiscountReturned,

            this.loyaltyPointsReversed,

            this.loyaltyPointsRestored,

            this.loyaltyBalanceBefore,

            this.loyaltyBalanceAfter

        ];

        if (
            guestLoyaltyValues.some(value => value !== 0) ||
            this.loyaltyProcessed === true ||
            this.customerName ||
            this.customerMembershipId
        ) {

            this.invalidate(
                "customer",
                "Guest returns cannot contain loyalty adjustments."
            );

        }

        return;

    }


    // ======================================
    // VALIDATE REGISTERED CUSTOMER RETURNS
    // ======================================

    if (!this.customerName) {

        this.invalidate(
            "customerName",
            "Customer name is required for a member return."
        );

    }

    if (!this.customerMembershipId) {

        this.invalidate(
            "customerMembershipId",
            "Membership ID is required for a member return."
        );

    }


    // ======================================
    // VALIDATE LOYALTY BALANCE
    // ======================================

    const expectedBalance =

        this.loyaltyBalanceBefore -

        this.loyaltyPointsReversed +

        this.loyaltyPointsRestored;

    if (
        !Number.isSafeInteger(expectedBalance) ||
        expectedBalance !== this.loyaltyBalanceAfter
    ) {

        this.invalidate(
            "loyaltyBalanceAfter",
            "Invalid loyalty return balance calculation."
        );

    }


    // ======================================
    // VALIDATE LOYALTY PROCESSING STATUS
    // ======================================

    if (this.loyaltyProcessed !== true) {

        this.invalidate(
            "loyaltyProcessed",
            "Member return requires completed loyalty processing."
        );

    }

});


// ==========================================
// DATABASE INDEXES
// ==========================================

returnSchema.index({
    sale: 1
});

returnSchema.index({
    createdAt: -1
});

returnSchema.index({
    processedBy: 1,
    createdAt: -1
});


// Customer return history.

returnSchema.index({
    customer: 1,
    createdAt: -1
});


// ==========================================
// EXPORT MODEL
// ==========================================

module.exports = mongoose.model("Return", returnSchema);
