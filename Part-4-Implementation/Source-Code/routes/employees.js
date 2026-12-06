const express = require("express");

const router = express.Router();

const employeeController = require(
    "../controllers/employeeController"
);

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

// ==========================================
// EMPLOYEE MANAGEMENT AUTHORIZATION
// ==========================================

// All employee management routes require
// authentication and the manager role.

router.use(
    isLoggedIn,
    authorize("manager")
);

// ==========================================
// EMPLOYEE DASHBOARD
// ==========================================

router.get(
    "/",
    employeeController.index
);

// ==========================================
// REGISTER EMPLOYEE
// ==========================================

router.get(
    "/new",
    employeeController.showNewForm
);

router.post(
    "/",
    employeeController.createEmployee
);

// ==========================================
// EDIT EMPLOYEE
// ==========================================

router.get(
    "/:id/edit",
    employeeController.showEditForm
);

router.put(
    "/:id",
    employeeController.updateEmployee
);

// ==========================================
// EMPLOYEE ACCOUNT STATUS
// ==========================================

router.post(
    "/:id/status",
    employeeController.toggleStatus
);

// ==========================================
// RESET EMPLOYEE PASSWORD
// ==========================================

router.get(
    "/:id/password",
    employeeController.showPasswordForm
);

router.post(
    "/:id/password",
    employeeController.resetPassword
);

// ==========================================
// EMPLOYEE DETAILS
// ==========================================

router.get(
    "/:id",
    employeeController.details
);

// ==========================================
// EXPORT ROUTER
// ==========================================

module.exports = router;
