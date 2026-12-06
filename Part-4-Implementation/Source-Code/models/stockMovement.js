const mongoose = require("mongoose");

const stockMovementSchema = new mongoose.Schema({
    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true
    },

    movementType: {
        type: String,
        enum: [
            "RECEIVE",
            "SALE",
            "RETURN",
            "ADJUSTMENT",
            "DAMAGED",
            "EXPIRED"
        ],
        required: true
    },

    quantityDelta: {
        type: Number,
        required: true,
        validate: Number.isInteger
    },

    previousQuantity: {
        type: Number,
        required: true,
        min: 0
    },

    newQuantity: {
        type: Number,
        required: true,
        min: 0
    },

    reason: {
        type: String,
        required: true
    },

    performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        required: true
    },

    referenceId: {
        type: String,
        default: ""
    }
}, {
    timestamps: true
});

module.exports = mongoose.model(
    "StockMovement",
    stockMovementSchema
);