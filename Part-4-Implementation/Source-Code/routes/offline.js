const express = require("express");

const router = express.Router();

const offlineController = require(
    "../controllers/offlineController"
);

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");


// ==========================================
// AUTHENTICATION AND AUTHORIZATION
// ==========================================

// Only authenticated cashiers can access
// the Offline Synchronization module.

router.use(
    isLoggedIn,
    authorize("cashier")
);


// ==========================================
// OFFLINE SYNCHRONIZATION DASHBOARD
// ==========================================

router.get(
    "/",
    offlineController.index
);


// ==========================================
// SERVER CONNECTIVITY STATUS
// ==========================================

router.get(
    "/status",
    offlineController.status
);


// ==========================================
// CURRENT PRODUCT INFORMATION
// ==========================================

router.get(
    "/products",
    offlineController.products
);


// ==========================================
// SYNCHRONIZE PENDING TRANSACTION
// ==========================================

router.post(
    "/sync",
    offlineController.synchronize
);


// ==========================================
// SYNCHRONIZED SALES HISTORY
// ==========================================

router.get(
    "/history",
    offlineController.history
);


// ==========================================
// EXPORT ROUTER
// ==========================================

module.exports = router;
