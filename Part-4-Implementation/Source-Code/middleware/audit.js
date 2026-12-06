const Employee = require("../models/employee");

const auditService = require(
    "../services/auditService"
);

const MODULE_NAMES = {

    products: "Product Management",
    inventory: "Inventory Management",
    sales: "Sales Management",
    returns: "Returns Management",
    customers: "Customer Management",
    suppliers: "Supplier Management",
    purchases: "Purchase Orders",
    employees: "Employee Management",
    reports: "Reports and Analytics",
    audit: "Audit Management",
    offline: "Offline Synchronization"

};

// ==========================================
// IDENTIFY MODULE
// ==========================================

function identifyModule(path) {

    if (
        path === "/login" ||
        path === "/logout"
    ) {
        return "Authentication";
    }

    const segment = path
        .split("/")
        .filter(Boolean)[0];

    return MODULE_NAMES[segment] ||
        "System";

}

// ==========================================
// IDENTIFY ACTIVITY
// ==========================================

function identifyAction(method, path) {

    if (path === "/login") {
        return "Login Attempt";
    }

    if (path === "/logout") {
        return "Logout";
    }

    if (path.includes("/reports/export/")) {
        return "Export Report";
    }

    if (path.includes("/checkout")) {
        return "Process Sale";
    }

    if (path.includes("/returns/process")) {
        return "Process Return";
    }

    if (path.includes("/receive")) {
        return "Receive Stock";
    }

    if (path.endsWith("/approve")) {
        return "Approve Purchase Order";
    }

    if (path.endsWith("/place")) {
        return "Place Purchase Order";
    }

    if (path.endsWith("/cancel")) {
        return "Cancel Purchase Order";
    }

    if (path.endsWith("/status")) {
        return "Change Record Status";
    }

    if (path.endsWith("/password")) {
        return "Password Reset Request";
    }

    switch (method) {

        case "POST":
            return "Create or Process Record";

        case "PUT":
        case "PATCH":
            return "Update Record";

        case "DELETE":
            return "Delete Record";

        default:
            return "Access Resource";

    }

}

// ==========================================
// IDENTIFY HTTP OUTCOME
// ==========================================

function identifyOutcome(statusCode) {

    if (statusCode >= 400) {
        return "failed";
    }

    if (statusCode >= 300) {
        return "redirected";
    }

    return "success";

}

// ==========================================
// AUDIT MIDDLEWARE
// ==========================================

async function auditMiddleware(req, res, next) {

    const startedAt = Date.now();

    const method = req.method.toUpperCase();

    // Exclude query parameters.
    const path = req.originalUrl
        .split("?")[0]
        .slice(0, 500);

    const isWriteRequest = [
        "POST",
        "PUT",
        "PATCH",
        "DELETE"
    ].includes(method);

    const isReportExport =
        path.startsWith("/reports/export/");

    const isProtectedResource =
        Object.keys(MODULE_NAMES).some(
            segment =>
                path === `/${segment}` ||
                path.startsWith(`/${segment}/`)
        );

    // Capture identity before logout destroys
    // the current session.

    const originalUserId =
        req.session?.userId || null;

    let originalEmployee = null;

    if (
        originalUserId &&
        (isWriteRequest || isReportExport)
    ) {

        try {

            originalEmployee = await Employee
                .findById(originalUserId)
                .select("name role")
                .populate("role", "name")
                .lean();

        } catch (error) {

            console.error(
                "[AUDIT IDENTITY]",
                error.message
            );

        }

    }

    res.once("finish", async () => {

        try {

            const deniedAccess =
                isProtectedResource &&
                [401, 403].includes(
                    res.statusCode
                );

            if (
                !isWriteRequest &&
                !isReportExport &&
                !deniedAccess
            ) {
                return;
            }

            let employee =
                req.user || originalEmployee;

            const employeeId =
                req.session?.userId ||
                originalUserId;

            // Capture identity following
            // a successful login.

            if (!employee && employeeId) {

                employee = await Employee
                    .findById(employeeId)
                    .select("name role")
                    .populate("role", "name")
                    .lean();

            }

            await auditService.recordAudit({

                employee: employee?._id || null,

                employeeName:
                    employee?.name ||
                    "Unauthenticated",

                employeeRole:
                    employee?.role?.name ||
                    "unknown",

                action: identifyAction(
                    method,
                    path
                ),

                module: identifyModule(path),

                method,

                resource: path,

                statusCode: res.statusCode,

                outcome: identifyOutcome(
                    res.statusCode
                ),

                durationMs:
                    Date.now() - startedAt

            });

        } catch (error) {

            console.error(
                "[AUDIT ERROR]",
                error.message
            );

        }

    });

    next();

}

module.exports = auditMiddleware;
