const mongoose = require("mongoose");

const offlineService = require(
    "../services/offlineService"
);

const salesService = require(
    "../services/salesService"
);


// ==========================================
// DISPLAY OFFLINE SYNCHRONIZATION DASHBOARD
// ==========================================

exports.index = async (req, res, next) => {

    try {

        const employeeId = req.user._id;

        const [
            products,
            synchronizedSales,
            stats
        ] = await Promise.all([

            salesService.getPOSProducts(),

            offlineService.getSynchronizedSales(
                employeeId
            ),

            offlineService.getSynchronizationStats(
                employeeId
            )

        ]);

        res.set("Cache-Control", "no-store");

        res.render("offline/index", {

            user: req.user,

            activePage: "offline",

            pageTitle: "Offline Synchronization",

            products,

            synchronizedSales,

            stats,

            error: null

        });

    } catch (error) {

        console.error(
            "Offline dashboard error:",
            error.message
        );

        next(error);

    }

};


// ==========================================
// CHECK SERVER AND DATABASE CONNECTIVITY
// ==========================================

exports.status = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        if (mongoose.connection.readyState !== 1) {

            return res.status(503).json({

                success: false,

                online: false,

                message: "Database is unavailable."

            });

        }

        await mongoose.connection.db
            .admin()
            .ping();

        return res.json({

            success: true,

            online: true,

            employeeId: String(req.user._id),

            serverTime: new Date().toISOString(),

            message: "Server connected successfully."

        });

    } catch (error) {

        return res.status(503).json({

            success: false,

            online: false,

            message: "Server or database is unavailable."

        });

    }

};


// ==========================================
// GET CURRENT PRODUCT INFORMATION
// ==========================================

exports.products = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const products =
            await salesService.getPOSProducts();

        return res.json({

            success: true,

            employeeId: String(req.user._id),

            products,

            updatedAt: new Date().toISOString()

        });

    } catch (error) {

        console.error(
            "Offline product refresh error:",
            error.message
        );

        return res.status(503).json({

            success: false,

            message:
                "Unable to retrieve current product information."

        });

    }

};


// ==========================================
// SYNCHRONIZE PENDING TRANSACTION
// ==========================================

exports.synchronize = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const employeeId = String(req.user._id);


        // ==================================
        // VALIDATE REQUEST BODY
        // ==================================

        if (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body)
        ) {

            return res.status(400).json({

                success: false,

                message: "Invalid offline transaction."

            });

        }


        // ==================================
        // VERIFY CASHIER OWNERSHIP
        // ==================================

        if (
            String(req.body.employeeId || "") !==
            employeeId
        ) {

            return res.status(403).json({

                success: false,

                message:
                    "This pending transaction belongs to another cashier."

            });

        }


        // ==================================
        // VERIFY CASHIER ROLE
        // ==================================

        if (req.user.role?.name !== "cashier") {

            return res.status(403).json({

                success: false,

                message:
                    "Only cashiers can synchronize offline transactions."

            });

        }


        // ==================================
        // PREPARE CHECKOUT REQUEST
        // ==================================

        const checkoutData = {

            offlineTransactionId:
                req.body.offlineTransactionId,

            items:
                req.body.items,

            expectedTotalCents:
                req.body.expectedTotalCents,

            amountPaid:
                req.body.amountPaid,

            paymentMethod:
                req.body.paymentMethod ?? "cash",

            customerId:
                req.body.customerId ?? null,

            redeemPoints:
                req.body.redeemPoints ?? 0

        };


        // ==================================
        // PROCESS OFFLINE TRANSACTION
        // ==================================

        const sale =
            await offlineService.synchronizeSale(

                checkoutData,

                employeeId

            );


        // ==================================
        // RETURN CONFIRMED SALE
        // ==================================

        return res.status(200).json({

            success: true,

            message:
                "Transaction synchronized successfully.",

            sale

        });

    } catch (error) {

        console.error(
            "Offline synchronization error:",
            error.message
        );


        // ==================================
        // TRANSACTION CONFLICTS
        // ==================================

        const conflictError =
            /^(Offline transaction conflict|Sale total has changed|Insufficient stock|Insufficient unexpired stock|Product is unavailable)/
                .test(error.message);

        if (conflictError) {

            return res.status(409).json({

                success: false,

                requiresReview: true,

                message: error.message

            });

        }


        // ==================================
        // AUTHORIZATION ERRORS
        // ==================================

        const authorizationError =
            /^(Offline transaction requires a cashier|Active employee was not found|Employee is not authorized)/
                .test(error.message);

        if (authorizationError) {

            return res.status(403).json({

                success: false,

                message:
                    "You are not authorized to synchronize this transaction."

            });

        }


        // ==================================
        // VALIDATION ERRORS
        // ==================================

        const validationError =
            /^(Invalid|Shopping cart is empty|Product quantity|Enter the amount|Insufficient payment amount|Offline synchronization supports|Sale amount is too large|Tax rate not configured)/
                .test(error.message);

        if (validationError) {

            return res.status(400).json({

                success: false,

                requiresReview: true,

                message: error.message

            });

        }


        // ==================================
        // UNCONFIRMED SERVER ERROR
        // ==================================

        // The sale may have committed before the
        // connection failed. Keep the same request
        // and transaction ID when retrying.

        return res.status(500).json({

            success: false,

            retryable: true,

            message:
                "Synchronization could not be confirmed. Retry using the same transaction ID and checkout information."

        });

    }

};


// ==========================================
// GET SYNCHRONIZED SALES HISTORY
// ==========================================

exports.history = async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {

        const employeeId = req.user._id;

        const [
            synchronizedSales,
            stats
        ] = await Promise.all([

            offlineService.getSynchronizedSales(
                employeeId
            ),

            offlineService.getSynchronizationStats(
                employeeId
            )

        ]);

        return res.json({

            success: true,

            employeeId: String(employeeId),

            synchronizedSales,

            stats

        });

    } catch (error) {

        console.error(
            "Offline history error:",
            error.message
        );

        return res.status(500).json({

            success: false,

            message:
                "Unable to retrieve synchronization history."

        });

    }

};
