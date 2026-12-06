const mongoose = require("mongoose");

const employeeService = require(
    "../services/employeeService"
);

// ==========================================
// CONSTANTS
// ==========================================

const ROLE_LABELS = {
    manager: "Manager",
    cashier: "Cashier",
    inventoryClerk: "Inventory Clerk"
};

const SUCCESS_MESSAGES = {
    created: "Employee registered successfully.",
    updated: "Employee information updated successfully.",
    activated: "Employee account activated successfully.",
    deactivated: "Employee account deactivated successfully.",
    password: "Employee password reset successfully."
};

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function getSuccessMessage(req) {

    const key = req.query.success;

    if (
        typeof key === "string" &&
        Object.hasOwn(SUCCESS_MESSAGES, key)
    ) {
        return SUCCESS_MESSAGES[key];
    }

    return null;
}

function getErrorMessage(error) {

    if (error.code === 11000) {
        return "This email address is already registered.";
    }

    if (error.name === "ValidationError") {
        return "Please check the employee information.";
    }

    if (
        error.name === "MongoServerError" ||
        error.name === "MongoNetworkError" ||
        error.name === "MongooseServerSelectionError"
    ) {
        console.error(error.message);

        return "A database error occurred. Please try again.";
    }

    return error.message ||
        "An unexpected error occurred.";
}

function getString(value) {

    return typeof value === "string"
        ? value
        : "";
}

function normalizeEmployeeData(body) {

    return {
        name: getString(body.name),
        email: getString(body.email),
        phone: getString(body.phone),
        roleId: getString(body.roleId),
        password: getString(body.password),
        confirmPassword: getString(body.confirmPassword)
    };
}

function safeFormData(data) {

    // Never send passwords back to the EJS page.

    return {
        name: data.name || "",
        email: data.email || "",
        phone: data.phone || "",
        roleId: data.roleId || ""
    };
}

function isValidId(id) {

    return mongoose.isObjectIdOrHexString(id);
}

// ==========================================
// EMPLOYEE DASHBOARD
// GET /employees
// ==========================================

exports.index = async (req, res, next) => {

    try {

        const search = getString(req.query.search)
            .trim()
            .slice(0, 200);

        const requestedRole = getString(
            req.query.role
        );

        const requestedStatus = getString(
            req.query.status
        );

        const role = Object.hasOwn(
            ROLE_LABELS,
            requestedRole
        ) ? requestedRole : "";

        const status = [
            "active",
            "inactive"
        ].includes(requestedStatus)
            ? requestedStatus
            : "";

        const [employees, stats, roles] =
            await Promise.all([

                employeeService.getEmployees(
                    search,
                    role,
                    status
                ),

                employeeService.getEmployeeStats(),

                employeeService.getRoles()

            ]);

        res.render("employees/index", {

            user: req.user,

            activePage: "employees",

            employees,

            stats,

            roles,

            roleLabels: ROLE_LABELS,

            search,

            role,

            status,

            success: getSuccessMessage(req),

            error: null
        });

    } catch (error) {

        next(error);
    }
};

// ==========================================
// RENDER REGISTER EMPLOYEE FORM
// ==========================================

async function renderNewForm(
    req,
    res,
    formData = {},
    error = null,
    statusCode = 200
) {

    const roles = await employeeService.getRoles();

    return res.status(statusCode).render(
        "employees/new",
        {
            user: req.user,

            activePage: "employees",

            roles,

            roleLabels: ROLE_LABELS,

            formData: safeFormData(formData),

            error
        }
    );
}

// ==========================================
// SHOW REGISTER EMPLOYEE FORM
// GET /employees/new
// ==========================================

exports.showNewForm = async (req, res, next) => {

    try {

        await renderNewForm(req, res);

    } catch (error) {

        next(error);
    }
};

// ==========================================
// REGISTER EMPLOYEE
// POST /employees
// ==========================================

exports.createEmployee = async (req, res, next) => {

    const data = normalizeEmployeeData(req.body);

    try {

        const employee =
            await employeeService.registerEmployee(
                data,
                req.user._id
            );

        res.redirect(
            `/employees/${employee._id}?success=created`
        );

    } catch (error) {

        try {

            await renderNewForm(
                req,
                res,
                data,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {

            next(renderError);
        }
    }
};

// ==========================================
// RENDER EMPLOYEE DETAILS
// ==========================================

async function renderDetails(
    req,
    res,
    error = null,
    statusCode = 200
) {

    if (!isValidId(req.params.id)) {

        return res.status(404).send(
            "Employee not found."
        );
    }

    const employee =
        await employeeService.getEmployeeById(
            req.params.id
        );

    const stats =
        await employeeService.getEmployeeStats();

    const isSelf =
        String(employee._id) ===
        String(req.user._id);

    const isLastActiveManager =
        employee.role?.name === "manager" &&
        employee.status === "active" &&
        stats.activeManagers <= 1;

    return res.status(statusCode).render(
        "employees/details",
        {
            user: req.user,

            activePage: "employees",

            employee,

            roleLabels: ROLE_LABELS,

            isSelf,

            isLastActiveManager,

            canEdit: true,

            canToggleStatus:
                !isSelf && !isLastActiveManager,

            canResetPassword: !isSelf,

            success: error
                ? null
                : getSuccessMessage(req),

            error
        }
    );
}

// ==========================================
// EMPLOYEE DETAILS
// GET /employees/:id
// ==========================================

exports.details = async (req, res, next) => {

    try {

        await renderDetails(req, res);

    } catch (error) {

        if (error.message === "Employee not found.") {

            return res.status(404).send(
                "Employee not found."
            );
        }

        next(error);
    }
};

// ==========================================
// RENDER EDIT EMPLOYEE FORM
// ==========================================

async function renderEditForm(
    req,
    res,
    submittedData = null,
    error = null,
    statusCode = 200
) {

    if (!isValidId(req.params.id)) {

        return res.status(404).send(
            "Employee not found."
        );
    }

    const [employee, roles] = await Promise.all([

        employeeService.getEmployeeById(
            req.params.id
        ),

        employeeService.getRoles()

    ]);

    const isSelf =
        String(employee._id) ===
        String(req.user._id);

    const formData = submittedData
        ? safeFormData(submittedData)
        : {
            name: employee.name,

            email: employee.email,

            phone: employee.phone || "",

            roleId: String(employee.role?._id || "")
        };

    return res.status(statusCode).render(
        "employees/edit",
        {
            user: req.user,

            activePage: "employees",

            employee,

            roles,

            roleLabels: ROLE_LABELS,

            formData,

            isSelf,

            error
        }
    );
}

// ==========================================
// SHOW EDIT EMPLOYEE FORM
// GET /employees/:id/edit
// ==========================================

exports.showEditForm = async (req, res, next) => {

    try {

        await renderEditForm(req, res);

    } catch (error) {

        if (error.message === "Employee not found.") {

            return res.status(404).send(
                "Employee not found."
            );
        }

        next(error);
    }
};

// ==========================================
// UPDATE EMPLOYEE
// PUT /employees/:id
// ==========================================

exports.updateEmployee = async (req, res, next) => {

    const data = normalizeEmployeeData(req.body);

    try {

        const employee =
            await employeeService.updateEmployee(
                req.params.id,
                data,
                req.user._id
            );

        res.redirect(
            `/employees/${employee._id}?success=updated`
        );

    } catch (error) {

        try {

            await renderEditForm(
                req,
                res,
                data,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {

            if (
                renderError.message ===
                "Employee not found."
            ) {

                return res.status(404).send(
                    "Employee not found."
                );
            }

            next(renderError);
        }
    }
};

// ==========================================
// ACTIVATE OR DEACTIVATE EMPLOYEE
// POST /employees/:id/status
// ==========================================

exports.toggleStatus = async (req, res, next) => {

    try {

        const employee =
            await employeeService.toggleEmployeeStatus(
                req.params.id,
                req.user._id
            );

        const success =
            employee.status === "active"
                ? "activated"
                : "deactivated";

        res.redirect(
            `/employees/${employee._id}?success=${success}`
        );

    } catch (error) {

        try {

            await renderDetails(
                req,
                res,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {

            if (
                renderError.message ===
                "Employee not found."
            ) {

                return res.status(404).send(
                    "Employee not found."
                );
            }

            next(renderError);
        }
    }
};

// ==========================================
// RENDER RESET PASSWORD FORM
// ==========================================

async function renderPasswordForm(
    req,
    res,
    error = null,
    statusCode = 200
) {

    if (!isValidId(req.params.id)) {

        return res.status(404).send(
            "Employee not found."
        );
    }

    const employee =
        await employeeService.getEmployeeById(
            req.params.id
        );

    if (
        String(employee._id) ===
        String(req.user._id)
    ) {

        return res.status(403).send(
            "You cannot reset your own password using this function."
        );
    }

    return res.status(statusCode).render(
        "employees/password",
        {
            user: req.user,

            activePage: "employees",

            employee,

            roleLabels: ROLE_LABELS,

            error
        }
    );
}

// ==========================================
// SHOW RESET PASSWORD FORM
// GET /employees/:id/password
// ==========================================

exports.showPasswordForm = async (req, res, next) => {

    try {

        await renderPasswordForm(req, res);

    } catch (error) {

        if (error.message === "Employee not found.") {

            return res.status(404).send(
                "Employee not found."
            );
        }

        next(error);
    }
};

// ==========================================
// RESET EMPLOYEE PASSWORD
// POST /employees/:id/password
// ==========================================

exports.resetPassword = async (req, res, next) => {

    try {

        const employee =
            await employeeService.resetEmployeePassword(
                req.params.id,
                {
                    password: getString(
                        req.body.password
                    ),

                    confirmPassword: getString(
                        req.body.confirmPassword
                    )
                },
                req.user._id
            );

        res.redirect(
            `/employees/${employee._id}?success=password`
        );

    } catch (error) {

        try {

            await renderPasswordForm(
                req,
                res,
                getErrorMessage(error),
                400
            );

        } catch (renderError) {

            if (
                renderError.message ===
                "Employee not found."
            ) {

                return res.status(404).send(
                    "Employee not found."
                );
            }

            next(renderError);
        }
    }
};
