const mongoose = require("mongoose");

const supplierSchema = new mongoose.Schema(
    {
        supplierId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            uppercase: true
        },

        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 150
        },

        contactPerson: {
            type: String,
            trim: true,
            maxlength: 100,
            default: ""
        },

        phone: {
            type: String,
            required: true,
            trim: true,
            set: value => String(value ?? "")
                .replace(/\D/g, ""),
            match: /^\d{10,15}$/
        },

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
                message: "Invalid supplier email address."
            }
        },

        address: {
            type: String,
            trim: true,
            maxlength: 300,
            default: ""
        },

        products: {
            type: [{
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product"
            }],
            default: [],
            validate: {
                validator: function (products) {
                    const ids = products.map(id => String(id));

                    return new Set(ids).size === ids.length;
                },
                message: "Duplicate supplied products are not allowed."
            }
        },

        paymentTerms: {
            type: String,
            enum: [
                "Cash on Delivery",
                "Net 15",
                "Net 30",
                "Net 60",
                "Prepaid"
            ],
            default: "Net 30"
        },

        leadTimeDays: {
            type: Number,
            required: true,
            default: 3,
            min: 0,
            max: 365,
            validate: {
                validator: Number.isSafeInteger,
                message: "Lead time must be a whole number."
            }
        },

        status: {
            type: String,
            enum: ["active", "inactive"],
            default: "active"
        },

        notes: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        registeredBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Employee",
            required: true
        }
    },
    {
        timestamps: true
    }
);

// Indexes for efficient supplier searches.
supplierSchema.index({ name: 1 });
supplierSchema.index({ status: 1 });
supplierSchema.index({ products: 1 });
supplierSchema.index({ createdAt: -1 });

module.exports = mongoose.model(
    "Supplier",
    supplierSchema
);
