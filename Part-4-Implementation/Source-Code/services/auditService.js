const AuditLog = require("../models/auditLog");

// ==========================================
// RECORD AUDIT ACTIVITY
// ==========================================

async function recordAudit(data) {

    return AuditLog.create(data);

}

// ==========================================
// ESCAPE SEARCH EXPRESSION
// ==========================================

function escapeRegex(value) {

    return String(value).replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

}

// ==========================================
// GET AUDIT LOGS
// ==========================================

async function getAuditLogs(
    search = "",
    moduleName = "",
    outcome = "",
    page = 1
) {

    const filter = {};

    const pageSize = 25;

    const currentPage = Math.max(
        1,
        Math.min(
            100000,
            parseInt(page, 10) || 1
        )
    );

    if (search.trim()) {

        const expression = new RegExp(
            escapeRegex(search.trim().slice(0, 100)),
            "i"
        );

        filter.$or = [
            { employeeName: expression },
            { employeeRole: expression },
            { action: expression },
            { module: expression },
            { resource: expression }
        ];

    }

    if (moduleName) {
        filter.module = moduleName;
    }

    if (
        ["success", "failed", "redirected"]
            .includes(outcome)
    ) {
        filter.outcome = outcome;
    }

    const [logs, totalRecords] =
        await Promise.all([

            AuditLog.find(filter)
                .sort({
                    createdAt: -1,
                    _id: -1
                })
                .skip(
                    (currentPage - 1) * pageSize
                )
                .limit(pageSize)
                .lean(),

            AuditLog.countDocuments(filter)

        ]);

    return {
        logs,
        totalRecords,
        currentPage,
        totalPages: Math.max(
            1,
            Math.ceil(totalRecords / pageSize)
        ),
        pageSize
    };

}

// ==========================================
// AUDIT DASHBOARD STATISTICS
// ==========================================

async function getAuditStats() {

    const [
        totalLogs,
        successfulActivities,
        failedActivities,
        redirectedActivities,
        employees
    ] = await Promise.all([

        AuditLog.countDocuments(),

        AuditLog.countDocuments({
            outcome: "success"
        }),

        AuditLog.countDocuments({
            outcome: "failed"
        }),

        AuditLog.countDocuments({
            outcome: "redirected"
        }),

        AuditLog.distinct("employee", {
            employee: { $ne: null }
        })

    ]);

    return {
        totalLogs,
        successfulActivities,
        failedActivities,
        redirectedActivities,
        activeEmployees: employees.length
    };

}

// ==========================================
// GET AVAILABLE MODULES
// ==========================================

async function getAuditModules() {

    const modules =
        await AuditLog.distinct("module");

    return modules.sort();

}

module.exports = {
    recordAudit,
    getAuditLogs,
    getAuditStats,
    getAuditModules
};
