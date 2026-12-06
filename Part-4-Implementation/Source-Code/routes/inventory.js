
const express = require("express");

const router = express.Router();

const inventoryController =
    require("../controllers/inventoryController");

const {

    isLoggedIn,

    authorize

} = require("../middleware/auth");


// ==========================================
// AUTHENTICATION AND ROLE AUTHORIZATION
// ==========================================

router.use(

    isLoggedIn,

    authorize("manager", "inventoryClerk")

);


// ==========================================
// INVENTORY DASHBOARD
// ==========================================

router.get(

    "/",

    inventoryController.index

);


// ==========================================
// RECEIVE STOCK FORM
// ==========================================

router.get(

    "/receive",

    inventoryController.showReceiveForm

);


// ==========================================
// PROCESS RECEIVED STOCK
// ==========================================

router.post(

    "/receive",

    inventoryController.receiveStock

);


// ==========================================
// STOCK MOVEMENT HISTORY
// ==========================================

router.get(

    "/movements",

    inventoryController.movements

);


// ==========================================
// LOW STOCK ALERTS
// ==========================================

router.get(

    "/alerts",

    inventoryController.alerts

);


// ==========================================
// EXPIRY MONITORING
// ==========================================

router.get(

    "/expiry",

    inventoryController.expiry

);


module.exports = router;
