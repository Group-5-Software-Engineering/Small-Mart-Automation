const express = require("express");

const router = express.Router();

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

const reportExportController = require(
    "../controllers/reportExportController"
);

// Only managers can export business reports.

router.use(
    isLoggedIn,
    authorize("manager")
);

router.get(
    "/:reportType/csv",
    reportExportController.downloadCSV
);

module.exports = router;
