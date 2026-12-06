
const express = require("express");

const router = express.Router();

const salesController =
    require("../controllers/salesController");

const {

    isLoggedIn,

    authorize

} = require("../middleware/auth");


// ==========================================
// REQUIRE AUTHENTICATION
// ==========================================

router.use(isLoggedIn);


// ==========================================
// POINT OF SALE
// Cashier only
// ==========================================

router.get(

    "/pos",

    authorize("cashier"),

    salesController.showPOS

);


// ==========================================
// PROCESS CHECKOUT
// Cashier only
// ==========================================

router.post(

    "/checkout",

    authorize("cashier"),

    salesController.checkout

);


// ==========================================
// SALES HISTORY
// Manager and Cashier
// ==========================================

router.get(

    "/",

    authorize("manager", "cashier"),

    salesController.history

);


// ==========================================
// PRINTABLE RECEIPT
// Manager and Cashier
// ==========================================

router.get(

    "/:id/receipt",

    authorize("manager", "cashier"),

    salesController.receipt

);


// ==========================================
// INDIVIDUAL SALE DETAILS
// Manager and Cashier
// ==========================================

router.get(

    "/:id",

    authorize("manager", "cashier"),

    salesController.details

);


module.exports = router;
