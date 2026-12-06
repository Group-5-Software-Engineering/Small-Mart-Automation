const express = require("express");

const router = express.Router();

const supplierController = require(
    "../controllers/supplierController"
);

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

// ==========================================
// SUPPLIER ACCESS CONTROL
// ==========================================

// Only managers and inventory clerks can
// access the supplier management module.

router.use(
    isLoggedIn,
    authorize("manager", "inventoryClerk")
);

// ==========================================
// SUPPLIER DIRECTORY
// ==========================================

router.get(
    "/",
    supplierController.index
);

// ==========================================
// REGISTER SUPPLIER
// ==========================================

router.get(
    "/new",
    authorize("manager"),
    supplierController.showNewForm
);

router.post(
    "/",
    authorize("manager"),
    supplierController.createSupplier
);

// ==========================================
// EDIT SUPPLIER
// ==========================================

router.get(
    "/:id/edit",
    authorize("manager"),
    supplierController.showEditForm
);

router.put(
    "/:id",
    authorize("manager"),
    supplierController.updateSupplier
);

// ==========================================
// SUPPLIER STATUS
// ==========================================

router.post(
    "/:id/status",
    authorize("manager"),
    supplierController.toggleStatus
);

// ==========================================
// SUPPLIER DETAILS
// ==========================================

router.get(
    "/:id",
    supplierController.details
);

module.exports = router;
