// ==============================================
// SMALL MART AUTOMATION
// REPORT ROUTES
// ==============================================

const express = require("express");

const router = express.Router();

const reportController = require(

    "../controllers/reportController"

);

const {

    isLoggedIn,

    authorize

} = require("../middleware/auth");


// ==============================================
// MANAGER-ONLY ACCESS
// ==============================================

router.use(

    isLoggedIn,

    authorize("manager")

);


// Prevent sensitive reports from being cached.

router.use((req, res, next) => {

    res.set("Cache-Control", "no-store");

    next();

});


// ==============================================
// REPORT HEALTH CHECK
// ==============================================

router.get(

    "/health",

    reportController.health

);


// ==============================================
// REPORT DASHBOARD
// ==============================================

router.get(

    "/",

    reportController.dashboard

);


// ==============================================
// SALES AND REVENUE REPORT
// ==============================================

router.get(

    "/sales",

    reportController.sales

);


// ==============================================
// RETURNS AND REFUNDS REPORT
// ==============================================

router.get(

    "/returns",

    reportController.returns

);


// ==============================================
// INVENTORY REPORT
// ==============================================

router.get(

    "/inventory",

    reportController.inventory

);


// ==============================================
// SUPPLIER AND PURCHASE REPORT
// ==============================================

router.get(

    "/purchases",

    reportController.purchases

);


// ==============================================
// CUSTOMER AND LOYALTY REPORT
// ==============================================

router.get(

    "/customers",

    reportController.customers

);


module.exports = router;
