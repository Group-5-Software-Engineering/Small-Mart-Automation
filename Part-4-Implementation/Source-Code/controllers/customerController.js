
const customerService = require("../services/customerService");


// ========================================
// CUSTOMER DASHBOARD
// ========================================

exports.index = async (req, res, next) => {

    try {

        const search = String(req.query.search || "").trim();

        const status = String(req.query.status || "").trim();

        const [customers, stats] = await Promise.all([

            customerService.getCustomers(search, status),

            customerService.getCustomerStats()

        ]);

        const messages = {

            created: "Customer registered successfully.",

            updated: "Customer information updated successfully.",

            status: "Customer membership status updated successfully."

        };

        res.render("customers/index", {

            user: req.user,

            activePage: "customers",

            customers,

            stats,

            search,

            status,

            success: messages[req.query.success] || null,

            error: null

        });

    } catch (error) {

        next(error);

    }

};


// ========================================
// SHOW CUSTOMER REGISTRATION FORM
// ========================================

exports.showNewForm = (req, res) => {

    res.render("customers/new", {

        user: req.user,

        activePage: "customers",

        formData: {},

        error: null

    });

};


// ========================================
// REGISTER CUSTOMER
// ========================================

exports.createCustomer = async (req, res) => {

    try {

        await customerService.registerCustomer(

            req.body,

            req.user._id

        );

        res.redirect("/customers?success=created");

    } catch (error) {

        res.status(400).render("customers/new", {

            user: req.user,

            activePage: "customers",

            formData: req.body,

            error: error.message

        });

    }

};


// ========================================
// CUSTOMER PROFILE
// ========================================

exports.details = async (req, res, next) => {

    try {

        const customer =
            await customerService.getCustomerById(
                req.params.id
            );

        const transactions =
            await customerService.getLoyaltyHistory(
                customer._id
            );

        res.render("customers/details", {

            user: req.user,

            activePage: "customers",

            customer,

            transactions,

            success: req.query.success === "updated"
                ? "Customer information updated successfully."
                : null

        });

    } catch (error) {

        next(error);

    }

};


// ========================================
// SHOW CUSTOMER EDIT FORM
// ========================================

exports.showEditForm = async (req, res, next) => {

    try {

        const customer =
            await customerService.getCustomerById(
                req.params.id
            );

        res.render("customers/edit", {

            user: req.user,

            activePage: "customers",

            customer,

            formData: {

                name: customer.name,

                phone: customer.phone,

                email: customer.email,

                address: customer.address

            },

            error: null

        });

    } catch (error) {

        next(error);

    }

};


// ========================================
// UPDATE CUSTOMER
// ========================================

exports.updateCustomer = async (req, res, next) => {

    try {

        const customer =
            await customerService.updateCustomer(

                req.params.id,

                req.body,

                req.user._id

            );

        res.redirect(
            `/customers/${customer._id}?success=updated`
        );

    } catch (error) {

        try {

            const customer =
                await customerService.getCustomerById(
                    req.params.id
                );

            res.status(400).render("customers/edit", {

                user: req.user,

                activePage: "customers",

                customer,

                formData: req.body,

                error: error.message

            });

        } catch (lookupError) {

            next(lookupError);

        }

    }

};


// ========================================
// ACTIVATE / DEACTIVATE CUSTOMER
// ========================================

exports.toggleStatus = async (req, res, next) => {

    try {

        await customerService.toggleCustomerStatus(

            req.params.id,

            req.user._id

        );

        res.redirect("/customers?success=status");

    } catch (error) {

        next(error);

    }

};


// ========================================
// CUSTOMER LOYALTY HISTORY
// ========================================

exports.history = async (req, res, next) => {

    try {

        const customer =
            await customerService.getCustomerById(
                req.params.id
            );

        const transactions =
            await customerService.getLoyaltyHistory(
                customer._id
            );

        res.render("customers/history", {

            user: req.user,

            activePage: "customers",

            customer,

            transactions

        });

    } catch (error) {

        next(error);

    }

};


// ========================================
// POS CUSTOMER LOOKUP API
// ========================================

exports.lookup = async (req, res) => {

    try {

        const identifier =
            String(req.query.identifier || "").trim();

        if (!identifier || identifier.length > 100) {

            return res.status(400).json({

                success: false,

                message: "Enter a valid customer ID or phone number."

            });

        }

        const customer =
            await customerService.findActiveCustomer(
                identifier
            );

        res.json({

            success: true,

            customer: {

                _id: customer._id,

                customerId: customer.customerId,

                name: customer.name,

                phone: customer.phone,

                loyaltyPoints: customer.loyaltyPoints,

                status: customer.status

            }

        });

    } catch (error) {

        if (error.message === "Active customer was not found.") {

            return res.status(404).json({

                success: false,

                message: error.message

            });

        }

        console.error("Customer lookup error:", error.message);

        res.status(500).json({

            success: false,

            message: "Unable to retrieve customer information."

        });

    }

};
