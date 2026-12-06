const mongoose = require("mongoose");

const stockBatchSchema = new mongoose.Schema({
    batchId: {
        type: String,
        required: true,
        unique: true
    },

    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true
    },

    quantity: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isInteger
    },

    expiryDate: {
        type: Date,
        default: null
    },

    receivedDate: {
        type: Date,
        default: Date.now
    },

    receivedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        required: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("StockBatch", stockBatchSchema);