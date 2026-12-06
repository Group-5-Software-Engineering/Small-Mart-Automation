
const mongoose = require("mongoose");

const Schema = mongoose.Schema;

const productSchema = new Schema({

    // Unique product identification
    sku: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    barcode: {
        type: String,
        unique: true,
        sparse: true,
        trim: true
    },

    // Product information
    name: {
        type: String,
        required: true,
        trim: true
    },

    category: {
        type: String,
        required: true,
        trim: true
    },

    price: {
        type: Number,
        required: true,
        min: 0
    },

    // Inventory information
    quantity: {
        type: Number,
        default: 0,
        min: 0,
        validate: {
            validator: Number.isInteger,
            message: "Quantity must be a whole number."
        }
    },

    reorderThreshold: {
        type: Number,
        default: 5,
        min: 0,
        validate: {
            validator: Number.isInteger,
            message: "Reorder threshold must be a whole number."
        }
    },

    description: {
        type: String,
        trim: true,
        default: ""
    },

    // Product image
    image: {
        type: String,
        trim: true,
        default: "/images/products/default-product.png"
    },

    // Product availability status
    status: {
        type: String,
        enum: ["active", "inactive"],
        default: "active"
    }

}, {
    timestamps: true
});

module.exports = mongoose.model("Product", productSchema);
