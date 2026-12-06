
const inventoryService = require("../services/inventoryService");


// ==========================================
// INVENTORY DASHBOARD
// ==========================================

exports.index = async (req, res, next) => {

    try {

        const products =
            await inventoryService.getInventory();

        const stats =
            await inventoryService.getInventoryStats();

        const batches =
            await inventoryService.getStockBatches();

        res.render("inventory/index", {

            user: req.user,

            activePage: "inventory",

            products,

            stats,

            batches,

            success: req.query.success === "received"

                ? "Stock received successfully."

                : null

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// DISPLAY RECEIVE STOCK FORM
// ==========================================

exports.showReceiveForm = async (req, res, next) => {

    try {

        const products =
            await inventoryService.getInventory();

        res.render("inventory/receive", {

            user: req.user,

            activePage: "receive",

            products,

            error: null,

            formData: {}

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// PROCESS INCOMING SHIPMENT
// ==========================================

exports.receiveStock = async (req, res, next) => {

    try {

        await inventoryService.receiveStock(

            req.body,

            req.user._id

        );

        res.redirect(
            "/inventory?success=received"
        );

    } catch (error) {

        try {

            const products =
                await inventoryService.getInventory();

            res.status(400).render("inventory/receive", {

                user: req.user,

                activePage: "receive",

                products,

                error: error.message,

                formData: req.body

            });

        } catch (renderError) {

            next(renderError);

        }

    }

};


// ==========================================
// STOCK MOVEMENT HISTORY
// ==========================================

exports.movements = async (req, res, next) => {

    try {

        const movements =
            await inventoryService.getStockMovements();

        res.render("inventory/movements", {

            user: req.user,

            activePage: "movements",

            movements

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// LOW STOCK ALERTS
// ==========================================

exports.alerts = async (req, res, next) => {

    try {

        const products =
            await inventoryService.getLowStockProducts();

        res.render("inventory/alerts", {

            user: req.user,

            activePage: "alerts",

            products

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// EXPIRY MONITORING
// ==========================================

exports.expiry = async (req, res, next) => {

    try {

        const expiryInformation =
            await inventoryService.getExpiryInformation();

        res.render("inventory/expiry", {

            user: req.user,

            activePage: "expiry",

            expiredBatches:
                expiryInformation.expiredBatches,

            expiringSoon:
                expiryInformation.expiringSoon

        });

    } catch (error) {

        next(error);

    }

};
