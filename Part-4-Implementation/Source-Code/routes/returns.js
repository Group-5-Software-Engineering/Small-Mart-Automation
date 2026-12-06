
const express = require("express");

const router = express.Router();

const returnController = require(
    "../controllers/returnController"
);

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");


// ==========================================
// AUTHENTICATION AND AUTHORIZATION
// ==========================================

router.use(

    isLoggedIn,

    authorize("manager", "cashier")

);


// ==========================================
// RETURNS DASHBOARD
// ==========================================

router.get(

    "/",

    returnController.index

);


// ==========================================
// SEARCH ORIGINAL SALE
// ==========================================

router.get(

    "/search",

    returnController.searchSale

);


// ==========================================
// RETURN HISTORY
// ==========================================

router.get(

    "/history",

    returnController.history

);


// ==========================================
// PROCESS RETURN
// ==========================================

router.post(

    "/process",

    returnController.processReturn

);


// ==========================================
// PRINTABLE RETURN RECEIPT
// ==========================================

router.get(

    "/:id/receipt",

    returnController.receipt

);


// ==========================================
// RETURN DETAILS
// ==========================================

router.get(

    "/:id",

    returnController.details

);


module.exports = router;
