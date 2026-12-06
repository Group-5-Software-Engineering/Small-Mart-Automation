const express = require("express");

const router = express.Router();

const purchaseController =
    require("../controllers/purchaseController");

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

// ==========================================
// AUTHENTICATION AND ROLE RESTRICTIONS
// ==========================================

router.use(
    isLoggedIn,
    authorize("manager", "inventoryClerk")
);

// ==========================================
// PURCHASE ORDER DIRECTORY
// ==========================================

router.get(
    "/",
    purchaseController.index
);

// ==========================================
// CREATE PURCHASE ORDER
// ==========================================

router.get(
    "/new",
    authorize("manager"),
    purchaseController.showNewForm
);

router.post(
    "/",
    authorize("manager"),
    purchaseController.createPurchaseOrder
);

// ==========================================
// PURCHASE ORDER APPROVAL
// ==========================================

router.post(
    "/:id/approve",
    authorize("manager"),
    purchaseController.approvePurchaseOrder
);

// ==========================================
// PLACE PURCHASE ORDER
// ==========================================

router.post(
    "/:id/place",
    authorize("manager"),
    purchaseController.placePurchaseOrder
);

// ==========================================
// CANCEL PURCHASE ORDER
// ==========================================

router.post(
    "/:id/cancel",
    authorize("manager"),
    purchaseController.cancelPurchaseOrder
);

// ==========================================
// RECEIVE PURCHASE ORDER SHIPMENT
// ==========================================

router.get(
    "/:id/receive",
    purchaseController.showReceiveForm
);

router.post(
    "/:id/receive",
    purchaseController.receivePurchaseOrder
);

// ==========================================
// PURCHASE ORDER DETAILS
// ==========================================

router.get(
    "/:id",
    purchaseController.details
);

module.exports = router;
