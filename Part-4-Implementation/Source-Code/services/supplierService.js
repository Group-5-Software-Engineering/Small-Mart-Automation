const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const Supplier = require("../models/supplier");
const Product = require("../models/product");
const Employee = require("../models/employee");
const PurchaseOrder = require("../models/purchaseOrder");

require("../models/role");

// ==========================================
// SUPPLIER CONFIGURATION
// ==========================================

const PAYMENT_TERMS = [
    "Cash on Delivery",
    "Net 15",
    "Net 30",
    "Net 60",
    "Prepaid"
];

// ==========================================
// HELPER FUNCTIONS
// ==========================================

// Generate a unique supplier ID.
function generateSupplierId() {
    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `SUP-${date}-${randomUUID().toUpperCase()}`;
}

// Validate MongoDB ObjectId.
function isValidId(value) {
    return mongoose.isObjectIdOrHexString(value);
}

// Normalize supplier phone number.
function normalizePhone(phone) {
    const normalized = String(phone ?? "")
        .replace(/\D/g, "");

    if (!/^\d{10,15}$/.test(normalized)) {
        throw new Error(
            "Phone number must contain 10 to 15 digits."
        );
    }

    return normalized;
}

// Escape special characters in search queries.
function escapeRegex(value) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );
}

// Verify employee authorization.
async function verifyEmployee(employeeId, allowedRoles) {
    if (!isValidId(employeeId)) {
        throw new Error("Invalid employee ID.");
    }

    const employee = await Employee
        .findById(employeeId)
        .populate("role");

    if (
        !employee ||
        employee.status !== "active" ||
        !employee.role
    ) {
        throw new Error(
            "Active employee account is required."
        );
    }

    if (!allowedRoles.includes(employee.role.name)) {
        throw new Error(
            "You are not authorized to perform this operation."
        );
    }

    return employee;
}

// ==========================================
// SUPPLIER DATA VALIDATION
// ==========================================

async function validateSupplierData(data) {
    if (!data || typeof data !== "object") {
        throw new Error("Supplier information is required.");
    }

    const name = String(data.name ?? "").trim();

    const contactPerson = String(
        data.contactPerson ?? ""
    ).trim();

    const phone = normalizePhone(data.phone);

    const email = String(data.email ?? "")
        .trim()
        .toLowerCase();

    const address = String(data.address ?? "").trim();

    const paymentTerms = String(
        data.paymentTerms ?? "Net 30"
    ).trim();

    const rawLeadTime = data.leadTimeDays ?? 3;

    if (
        !["number", "string"].includes(typeof rawLeadTime) ||
        String(rawLeadTime).trim() === ""
    ) {
        throw new Error("Invalid supplier lead time.");
    }

    const leadTimeDays = Number(rawLeadTime);

    const notes = String(data.notes ?? "").trim();

    // Validate supplier name.
    if (name.length < 2 || name.length > 150) {
        throw new Error(
            "Supplier name must contain 2 to 150 characters."
        );
    }

    // Validate contact person.
    if (contactPerson.length > 100) {
        throw new Error(
            "Contact person cannot exceed 100 characters."
        );
    }

    // Validate email.
    if (
        email &&
        (
            email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        )
    ) {
        throw new Error("Invalid supplier email address.");
    }

    // Validate address.
    if (address.length > 300) {
        throw new Error(
            "Address cannot exceed 300 characters."
        );
    }

    // Validate payment terms.
    if (!PAYMENT_TERMS.includes(paymentTerms)) {
        throw new Error("Invalid supplier payment terms.");
    }

    // Validate lead time.
    if (
        !Number.isSafeInteger(leadTimeDays) ||
        leadTimeDays < 0 ||
        leadTimeDays > 365
    ) {
        throw new Error(
            "Lead time must be a whole number between 0 and 365."
        );
    }

    // Validate notes.
    if (notes.length > 500) {
        throw new Error(
            "Supplier notes cannot exceed 500 characters."
        );
    }

    // Normalize supplied products.
    let products = data.products ?? [];

    if (typeof products === "string") {
        products = products ? [products] : [];
    }

    if (!Array.isArray(products)) {
        throw new Error("Invalid supplied product list.");
    }

    if (products.some(id => !isValidId(id))) {
        throw new Error("Invalid supplied product ID.");
    }

    // Convert IDs into a consistent format.
    products = products.map(
        id => new mongoose.Types.ObjectId(id).toString()
    );

    // Prevent duplicate products.
    if (new Set(products).size !== products.length) {
        throw new Error(
            "Duplicate supplied products are not allowed."
        );
    }

    // Verify that all selected products exist.
    if (products.length > 0) {
        const productCount = await Product.countDocuments({
            _id: { $in: products }
        });

        if (productCount !== products.length) {
            throw new Error(
                "One or more selected products do not exist."
            );
        }
    }

    return {
        name,
        contactPerson,
        phone,
        email,
        address,
        products,
        paymentTerms,
        leadTimeDays,
        notes
    };
}

// ==========================================
// REGISTER SUPPLIER
// ==========================================

async function registerSupplier(data, employeeId) {
    await verifyEmployee(employeeId, ["manager"]);

    const supplierData = await validateSupplierData(data);

    const supplier = await Supplier.create({
        ...supplierData,
        supplierId: generateSupplierId(),
        status: "active",
        registeredBy: employeeId
    });

    return supplier;
}

// ==========================================
// GET AND SEARCH SUPPLIERS
// ==========================================

async function getSuppliers(search = "", status = "") {
    const filter = {};

    search = String(search ?? "").trim();
    status = String(status ?? "").trim();

    if (search.length > 200) {
        throw new Error("Search query is too long.");
    }

    if (status) {
        if (!["active", "inactive"].includes(status)) {
            throw new Error("Invalid supplier status.");
        }

        filter.status = status;
    }

    if (search) {
        const regex = new RegExp(
            escapeRegex(search),
            "i"
        );

        filter.$or = [
            { supplierId: regex },
            { name: regex },
            { contactPerson: regex },
            { phone: regex },
            { email: regex },
            { address: regex }
        ];

        const digits = search.replace(/\D/g, "");

        if (digits.length >= 3) {
            filter.$or.push({
                phone: new RegExp(digits)
            });
        }
    }

    return Supplier.find(filter)
        .populate(
            "products",
            "sku name category price quantity status"
        )
        .populate(
            "registeredBy",
            "name email"
        )
        .sort({ createdAt: -1 });
}

// ==========================================
// GET SUPPLIER DETAILS
// ==========================================

async function getSupplierById(supplierId) {
    if (!isValidId(supplierId)) {
        throw new Error("Invalid supplier ID.");
    }

    const supplier = await Supplier
        .findById(supplierId)
        .populate(
            "products",
            "sku name category price quantity status"
        )
        .populate(
            "registeredBy",
            "name email"
        );

    if (!supplier) {
        throw new Error("Supplier was not found.");
    }

    return supplier;
}

// ==========================================
// UPDATE SUPPLIER
// ==========================================

async function updateSupplier(
    supplierId,
    data,
    employeeId
) {
    await verifyEmployee(employeeId, ["manager"]);

    if (!isValidId(supplierId)) {
        throw new Error("Invalid supplier ID.");
    }

    const supplier = await Supplier.findById(supplierId);

    if (!supplier) {
        throw new Error("Supplier was not found.");
    }

    const supplierData = await validateSupplierData(data);

    // Only approved supplier fields can be modified.
    supplier.set(supplierData);

    await supplier.save();

    return supplier;
}

// ==========================================
// ACTIVATE OR DEACTIVATE SUPPLIER
// ==========================================

async function toggleSupplierStatus(
    supplierId,
    employeeId
) {
    await verifyEmployee(employeeId, ["manager"]);

    if (!isValidId(supplierId)) {
        throw new Error("Invalid supplier ID.");
    }

    const supplier = await Supplier.findById(supplierId);

    if (!supplier) {
        throw new Error("Supplier was not found.");
    }

    const nextStatus =
        supplier.status === "active"
            ? "inactive"
            : "active";

    // Prevent deactivation while open orders exist.
    if (nextStatus === "inactive") {
        const openOrder = await PurchaseOrder.exists({
            supplier: supplier._id,
            status: {
                $in: [
                    "draft",
                    "approved",
                    "ordered",
                    "partiallyReceived"
                ]
            }
        });

        if (openOrder) {
            throw new Error(
                "Supplier cannot be deactivated while open purchase orders exist."
            );
        }
    }

    // Prevent overwriting a concurrent status change.
    const updatedSupplier = await Supplier.findOneAndUpdate(
        {
            _id: supplier._id,
            status: supplier.status
        },
        {
            $set: {
                status: nextStatus
            }
        },
        {
            returnDocument: "after",
            runValidators: true
        }
    );

    if (!updatedSupplier) {
        throw new Error(
            "Supplier status changed. Please refresh and try again."
        );
    }

    return updatedSupplier;
}

// ==========================================
// SUPPLIER DASHBOARD STATISTICS
// ==========================================

async function getSupplierStats() {
    const [
        totalSuppliers,
        activeSuppliers,
        inactiveSuppliers,
        suppliedProducts,
        openPurchaseOrders
    ] = await Promise.all([
        Supplier.countDocuments(),

        Supplier.countDocuments({
            status: "active"
        }),

        Supplier.countDocuments({
            status: "inactive"
        }),

        Supplier.distinct("products", {
            status: "active"
        }),

        PurchaseOrder.countDocuments({
            status: {
                $in: [
                    "draft",
                    "approved",
                    "ordered",
                    "partiallyReceived"
                ]
            }
        })
    ]);

    return {
        totalSuppliers,
        activeSuppliers,
        inactiveSuppliers,
        totalSuppliedProducts: suppliedProducts.length,
        openPurchaseOrders
    };
}

// ==========================================
// GET ACTIVE SUPPLIERS
// ==========================================

async function getActiveSuppliers() {
    return Supplier.find({
        status: "active"
    })
        .populate({
            path: "products",
            match: {
                status: "active"
            },
            select: "sku name category price quantity status"
        })
        .sort({ name: 1 });
}

// ==========================================
// GET AVAILABLE PRODUCTS
// ==========================================

async function getAvailableProducts() {
    return Product.find({
        status: "active"
    })
        .select(
            "sku name category price quantity status"
        )
        .sort({ name: 1 });
}

// ==========================================
// SUPPLIER PURCHASE ORDER HISTORY
// ==========================================

async function getSupplierPurchaseHistory(supplierId) {
    if (!isValidId(supplierId)) {
        throw new Error("Invalid supplier ID.");
    }

    const supplierExists = await Supplier.exists({
        _id: supplierId
    });

    if (!supplierExists) {
        throw new Error("Supplier was not found.");
    }

    return PurchaseOrder.find({
        supplier: supplierId
    })
        .populate(
            "createdBy",
            "name email"
        )
        .populate(
            "approvedBy",
            "name email"
        )
        .sort({ createdAt: -1 });
}

// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {
    registerSupplier,
    getSuppliers,
    getSupplierById,
    updateSupplier,
    toggleSupplierStatus,
    getSupplierStats,
    getActiveSuppliers,
    getAvailableProducts,
    getSupplierPurchaseHistory
};

