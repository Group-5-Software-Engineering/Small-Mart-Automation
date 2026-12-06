
const express = require("express");

const router = express.Router();

const customerController =
    require("../controllers/customerController");

const {

    isLoggedIn,

    authorize

} = require("../middleware/auth");


// ========================================
// AUTHENTICATION AND AUTHORIZATION
// ========================================

router.use(

    isLoggedIn,

    authorize("manager", "cashier")

);


// ========================================
// CUSTOMER DASHBOARD
// ========================================

router.get(

    "/",

    customerController.index

);


// ========================================
// CUSTOMER REGISTRATION
// ========================================

router.get(

    "/new",

    customerController.showNewForm

);

router.post(

    "/",

    customerController.createCustomer

);


// ========================================
// POS CUSTOMER LOOKUP
// ========================================

router.get(

    "/lookup",

    customerController.lookup

);


// ========================================
// CUSTOMER EDITING
// ========================================

router.get(

    "/:id/edit",

    customerController.showEditForm

);

router.put(

    "/:id",

    customerController.updateCustomer

);


// ========================================
// MEMBERSHIP STATUS
// MANAGER ONLY
// ========================================

router.post(

    "/:id/status",

    authorize("manager"),

    customerController.toggleStatus

);


// ========================================
// CUSTOMER LOYALTY HISTORY
// ========================================

router.get(

    "/:id/history",

    customerController.history

);


// ========================================
// CUSTOMER DETAILS
// ========================================

router.get(

    "/:id",

    customerController.details

);


module.exports = router;
