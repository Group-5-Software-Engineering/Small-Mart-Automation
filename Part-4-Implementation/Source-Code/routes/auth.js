const express = require("express");

const router = express.Router();

const authController =
    require("../controllers/authController");

const dashboardController =
    require("../controllers/dashboardController");

const { isLoggedIn } =
    require("../middleware/auth");

router.get(
    "/login",
    authController.showLogin
);

router.post(
    "/login",
    authController.login
);

router.post(
    "/logout",
    isLoggedIn,
    authController.logout
);

router.get(
    "/dashboard",
    isLoggedIn,
    dashboardController.showDashboard
);

module.exports = router;