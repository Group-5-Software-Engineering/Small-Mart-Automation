
const mongoose = require("mongoose");

const Schema = mongoose.Schema;


// ==========================================
// LOYALTY TRANSACTION SCHEMA
// ==========================================

const loyaltyTransactionSchema = new Schema({

    // Unique loyalty transaction reference

    transactionId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    // Registered customer

    customer: {
        type: Schema.Types.ObjectId,
        ref: "Customer",
        required: true
    },

    // Type of loyalty transaction

    transactionType: {
        type: String,
        enum: [
            "EARN",
            "REDEEM",
            "RETURN_REVERSAL",
            "REDEMPTION_RESTORE",
            "ADJUSTMENT"
        ],
        required: true
    },

    // Positive or negative point adjustment

    pointsChange: {
        type: Number,
        required: true,
        validate: {
            validator: function (value) {
                return Number.isSafeInteger(value) &&
                    value !== 0;
            },
            message: "Invalid loyalty point adjustment."
        }
    },

    // Customer balance before transaction
    // Negative balances represent loyalty debt.

    previousBalance: {
        type: Number,
        required: true,
        validate: {
            validator: Number.isSafeInteger,
            message: "Previous balance must be a whole number."
        }
    },

    // Customer balance after transaction

    newBalance: {
        type: Number,
        required: true,
        validate: {
            validator: Number.isSafeInteger,
            message: "New balance must be a whole number."
        }
    },

    // Related sales transaction

    sale: {
        type: Schema.Types.ObjectId,
        ref: "Sale",
        default: null
    },

    // Related return transaction

    returnRecord: {
        type: Schema.Types.ObjectId,
        ref: "Return",
        default: null
    },

    // Monetary value of redeemed or restored discount

    discountAmount: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isFinite
    },

    // Reason for the transaction

    description: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500
    },

    // Employee responsible for the transaction

    performedBy: {
        type: Schema.Types.ObjectId,
        ref: "Employee",
        required: true
    }

}, {
    timestamps: true
});


// ==========================================
// TRANSACTION CONSISTENCY VALIDATION
// ==========================================

loyaltyTransactionSchema.pre("validate", function () {

    // Validate balance calculation

    const expectedBalance =
        this.previousBalance + this.pointsChange;

    if (
        !Number.isSafeInteger(expectedBalance) ||
        expectedBalance !== this.newBalance
    ) {

        this.invalidate(
            "newBalance",
            "Loyalty point balance is inconsistent."
        );

    }


    // Transactions that increase points

    const positiveTypes = [
        "EARN",
        "REDEMPTION_RESTORE"
    ];

    if (
        positiveTypes.includes(this.transactionType) &&
        this.pointsChange <= 0
    ) {

        this.invalidate(
            "pointsChange",
            "This transaction requires positive points."
        );

    }


    // Transactions that decrease points

    const negativeTypes = [
        "REDEEM",
        "RETURN_REVERSAL"
    ];

    if (
        negativeTypes.includes(this.transactionType) &&
        this.pointsChange >= 0
    ) {

        this.invalidate(
            "pointsChange",
            "This transaction requires negative points."
        );

    }


    // Prevent redemption beyond available points

    if (this.transactionType === "REDEEM") {

        const availablePoints =
            Math.max(0, this.previousBalance);

        const requestedPoints =
            Math.abs(this.pointsChange);

        if (requestedPoints > availablePoints) {

            this.invalidate(
                "pointsChange",
                "Insufficient loyalty points for redemption."
            );

        }

    }


    // Earning and redemption require a related sale

    if (
        ["EARN", "REDEEM"].includes(this.transactionType) &&
        !this.sale
    ) {

        this.invalidate(
            "sale",
            "A related sale is required."
        );

    }


    // Return adjustments require the original sale
    // and the corresponding return transaction

    if (
        [
            "RETURN_REVERSAL",
            "REDEMPTION_RESTORE"
        ].includes(this.transactionType) &&
        (!this.sale || !this.returnRecord)
    ) {

        this.invalidate(
            "returnRecord",
            "A related sale and return are required."
        );

    }

});


// ==========================================
// DATABASE INDEXES
// ==========================================

loyaltyTransactionSchema.index({
    customer: 1,
    createdAt: -1
});

loyaltyTransactionSchema.index({
    sale: 1
});

loyaltyTransactionSchema.index({
    returnRecord: 1
});

loyaltyTransactionSchema.index({
    transactionType: 1
});


// ==========================================
// EXPORT MODEL
// ==========================================

module.exports = mongoose.model(
    "LoyaltyTransaction",
    loyaltyTransactionSchema
);
