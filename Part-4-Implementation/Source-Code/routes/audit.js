const express = require("express");

const router = express.Router();

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

const auditController = require(
    "../controllers/auditController"
);

// Only managers can access audit logs.

router.use(
    isLoggedIn,
    authorize("manager")
);

router.get(
    "/",
    auditController.index
);

module.exports = router;
