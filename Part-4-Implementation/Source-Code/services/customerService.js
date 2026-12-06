
const mongoose = require("mongoose");

const { randomUUID } = require("crypto");

const Customer = require("../models/customer");
const LoyaltyTransaction = require("../models/loyaltyTransaction");
const Employee = require("../models/employee");

// Register referenced models before using populate()
require("../models/role");
require("../models/sale");
require("../models/return");


// ========================================
// GENERATE CUSTOMER ID
// ========================================

function generateCustomerId() {

    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `CUS-${date}-${randomUUID().toUpperCase()}`;

}


// ========================================
// NORMALIZE PHONE NUMBER
// ========================================

function normalizePhone(phone) {

    const normalized = String(phone || "")
        .replace(/\D/g, "");

    if (!/^\d{10,15}$/.test(normalized)) {

        throw new Error(
            "Please enter a valid phone number."
        );

    }

    return normalized;

}


// ========================================
// VALIDATE CUSTOMER INFORMATION
// ========================================

function validateCustomerData(data) {

    if (!data || typeof data !== "object") {

        throw new Error("Invalid customer information.");

    }

    const name = String(data.name || "").trim();

    const phone = normalizePhone(data.phone);

    const email = String(data.email || "")
        .trim()
        .toLowerCase();

    const address = String(data.address || "").trim();


    if (name.length < 2 || name.length > 100) {

        throw new Error(
            "Customer name must contain 2 to 100 characters."
        );

    }


    if (
        email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {

        throw new Error(
            "Please enter a valid email address."
        );

    }


    if (address.length > 300) {

        throw new Error(
            "Address cannot exceed 300 characters."
        );

    }


    return {

        name,
        phone,
        email,
        address

    };

}


// ========================================
// VERIFY EMPLOYEE AUTHORIZATION
// ========================================

async function verifyEmployee(employeeId, allowedRoles) {

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error("Invalid employee reference.");

    }


    const employee = await Employee
        .findById(employeeId)
        .populate("role");


    if (
        !employee ||
        employee.status !== "active" ||
        !employee.role ||
        !allowedRoles.includes(employee.role.name)
    ) {

        throw new Error(
            "Employee is not authorized for this operation."
        );

    }


    return employee;

}


// ========================================
// REGISTER NEW CUSTOMER
// ========================================

async function registerCustomer(data, employeeId) {

    await verifyEmployee(
        employeeId,
        ["manager", "cashier"]
    );


    const customerData = validateCustomerData(data);


    const existingCustomer = await Customer.findOne({

        phone: customerData.phone

    });


    if (existingCustomer) {

        throw new Error(
            "A customer with this phone number already exists."
        );

    }


    try {

        const customer = await Customer.create({

            customerId: generateCustomerId(),

            ...customerData,

            loyaltyPoints: 0,

            lifetimePoints: 0,

            totalSpent: 0,

            totalPurchases: 0,

            status: "active",

            registeredBy: employeeId

        });


        return customer;

    } catch (error) {

        if (error.code === 11000) {

            throw new Error(
                "Customer ID or phone number already exists."
            );

        }

        throw error;

    }

}


// ========================================
// ESCAPE SEARCH INPUT
// ========================================

function escapeRegex(value) {

    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

}


// ========================================
// GET AND SEARCH CUSTOMERS
// ========================================

async function getCustomers(search = "", status = "") {

    const filter = {};

    const searchTerm = String(search || "").trim();


    if (searchTerm.length > 100) {

        throw new Error("Search term is too long.");

    }


    if (searchTerm) {

        const searchRegex = new RegExp(
            escapeRegex(searchTerm),
            "i"
        );


        filter.$or = [

            { customerId: searchRegex },

            { name: searchRegex },

            { phone: searchRegex },

            { email: searchRegex }

        ];


        const phoneSearch = searchTerm.replace(/\D/g, "");

        if (phoneSearch.length >= 3) {

            filter.$or.push({

                phone: new RegExp(phoneSearch)

            });

        }

    }


    if (["active", "inactive"].includes(status)) {

        filter.status = status;

    }


    return Customer.find(filter)

        .populate("registeredBy", "name email")

        .sort({ createdAt: -1 });

}


// ========================================
// GET CUSTOMER PROFILE
// ========================================

async function getCustomerById(id) {

    if (!mongoose.isValidObjectId(id)) {

        throw new Error("Invalid customer reference.");

    }


    const customer = await Customer.findById(id)

        .populate("registeredBy", "name email");


    if (!customer) {

        throw new Error("Customer was not found.");

    }


    return customer;

}


// ========================================
// UPDATE CUSTOMER INFORMATION
// ========================================

async function updateCustomer(id, data, employeeId) {

    await verifyEmployee(
        employeeId,
        ["manager", "cashier"]
    );


    const customer = await getCustomerById(id);

    const customerData = validateCustomerData(data);


    const duplicateCustomer = await Customer.findOne({

        phone: customerData.phone,

        _id: { $ne: customer._id }

    });


    if (duplicateCustomer) {

        throw new Error(
            "This phone number belongs to another customer."
        );

    }


    // Only allow contact information to be updated.
    // Loyalty balances cannot be edited through this function.

    customer.name = customerData.name;

    customer.phone = customerData.phone;

    customer.email = customerData.email;

    customer.address = customerData.address;


    try {

        await customer.save();

        return customer;

    } catch (error) {

        if (error.code === 11000) {

            throw new Error(
                "This phone number is already registered."
            );

        }

        throw error;

    }

}


// ========================================
// ACTIVATE / DEACTIVATE CUSTOMER
// ========================================

async function toggleCustomerStatus(id, employeeId) {

    // Only managers can change membership status.

    await verifyEmployee(
        employeeId,
        ["manager"]
    );


    const customer = await getCustomerById(id);


    customer.status =
        customer.status === "active"
            ? "inactive"
            : "active";


    await customer.save();


    return customer;

}


// ========================================
// CUSTOMER DASHBOARD STATISTICS
// ========================================

async function getCustomerStats() {

    const [

        totalCustomers,

        activeCustomers,

        inactiveCustomers,

        loyaltySummary

    ] = await Promise.all([

        Customer.countDocuments(),

        Customer.countDocuments({
            status: "active"
        }),

        Customer.countDocuments({
            status: "inactive"
        }),

        Customer.aggregate([

            {
                $group: {

                    _id: null,

                    totalLoyaltyPoints: {
                        $sum: "$loyaltyPoints"
                    },

                    totalLifetimePoints: {
                        $sum: "$lifetimePoints"
                    },

                    totalSpent: {
                        $sum: "$totalSpent"
                    },

                    totalPurchases: {
                        $sum: "$totalPurchases"
                    }

                }
            }

        ])

    ]);


    const summary = loyaltySummary[0] || {};


    return {

        totalCustomers,

        activeCustomers,

        inactiveCustomers,

        totalLoyaltyPoints:
            summary.totalLoyaltyPoints || 0,

        totalLifetimePoints:
            summary.totalLifetimePoints || 0,

        totalSpent:
            summary.totalSpent || 0,

        totalPurchases:
            summary.totalPurchases || 0

    };

}


// ========================================
// CUSTOMER LOYALTY HISTORY
// ========================================

async function getLoyaltyHistory(customerId) {

    await getCustomerById(customerId);


    return LoyaltyTransaction.find({

        customer: customerId

    })

        .populate("performedBy", "name email")

        .populate("sale", "saleId total status")

        .populate(
            "returnRecord",
            "returnId refundTotal"
        )

        .sort({ createdAt: -1 });

}


// ========================================
// FIND ACTIVE CUSTOMER FOR POS
// ========================================

async function findActiveCustomer(identifier) {

    const value = String(identifier || "").trim();


    if (!value) {

        throw new Error(
            "Please enter a customer ID or phone number."
        );

    }


    const conditions = [

        { customerId: value.toUpperCase() }

    ];


    const phone = value.replace(/\D/g, "");


    if (
        /^[+\d\s().-]+$/.test(value) &&
        /^\d{10,15}$/.test(phone)
    ) {

        conditions.push({ phone });

    }


    const customer = await Customer.findOne({

        status: "active",

        $or: conditions

    });


    if (!customer) {

        throw new Error(
            "Active customer was not found."
        );

    }


    return customer;

}


// ========================================
// EXPORT CUSTOMER SERVICE
// ========================================

module.exports = {

    registerCustomer,

    getCustomers,

    getCustomerById,

    updateCustomer,

    toggleCustomerStatus,

    getCustomerStats,

    getLoyaltyHistory,

    findActiveCustomer

};
