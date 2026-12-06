
const mongoose = require("mongoose");

const Schema = mongoose.Schema;


// ==========================================
// CUSTOMER SCHEMA
// ==========================================

const customerSchema = new Schema({

    // Unique customer membership ID

    customerId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true
    },

    // Customer full name

    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },

    // Unique customer phone number

    phone: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        set: value => typeof value === "string"
            ? value.replace(/\D/g, "")
            : value,
        match: [
            /^\d{10,15}$/,
            "Please enter a valid phone number."
        ]
    },

    // Optional customer email

    email: {
        type: String,
        trim: true,
        lowercase: true,
        default: "",
        validate: {
            validator: function (value) {
                return value === "" ||
                    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
            },
            message: "Please enter a valid email address."
        }
    },

    // Optional customer address

    address: {
        type: String,
        trim: true,
        maxlength: 300,
        default: ""
    },


    // ======================================
    // LOYALTY INFORMATION
    // ======================================

    // Current loyalty points balance.
    // Negative balances represent points debt
    // caused by eligible product returns.

    loyaltyPoints: {
        type: Number,
        default: 0,
        required: true,
        validate: {
            validator: Number.isSafeInteger,
            message: "Loyalty points must be a whole number."
        }
    },

    // Total points earned during membership

    lifetimePoints: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger
    },

    // Net eligible spending before tax

    totalSpent: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isFinite
    },

    // Total completed purchases

    totalPurchases: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger
    },


    // ======================================
    // MEMBERSHIP INFORMATION
    // ======================================

    // Customer membership status

    status: {
        type: String,
        enum: ["active", "inactive"],
        default: "active"
    },

    // Employee who registered the customer

    registeredBy: {
        type: Schema.Types.ObjectId,
        ref: "Employee",
        required: true
    }

}, {
    timestamps: true
});


// ==========================================
// DATABASE INDEXES
// ==========================================

customerSchema.index({ name: 1 });

customerSchema.index({ status: 1 });

customerSchema.index({ createdAt: -1 });

customerSchema.index({ loyaltyPoints: -1 });


// ==========================================
// EXPORT CUSTOMER MODEL
// ==========================================

module.exports = mongoose.model(
    "Customer",
    customerSchema
);
