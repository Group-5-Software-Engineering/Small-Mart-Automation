const auditService = require(
    "../services/auditService"
);

async function index(req, res) {

    try {

        const search =
            typeof req.query.search === "string"
                ? req.query.search
                : "";

        const moduleName =
            typeof req.query.module === "string"
                ? req.query.module
                : "";

        const outcome =
            typeof req.query.outcome === "string"
                ? req.query.outcome
                : "";

        const page =
            typeof req.query.page === "string"
                ? req.query.page
                : "1";

        const [
            result,
            stats,
            modules
        ] = await Promise.all([

            auditService.getAuditLogs(
                search,
                moduleName,
                outcome,
                page
            ),

            auditService.getAuditStats(),

            auditService.getAuditModules()

        ]);

        return res.render("audit/index", {

            user: req.user,

            activePage: "audit",

            pageTitle: "Audit Logs",

            logs: result.logs,

            totalRecords: result.totalRecords,

            currentPage: result.currentPage,

            totalPages: result.totalPages,

            stats,

            modules,

            search,

            moduleName,

            outcome

        });

    } catch (error) {

        console.error(
            "[AUDIT CONTROLLER]",
            error.message
        );

        return res.status(500).send(
            "Unable to load audit logs."
        );

    }

}

module.exports = {
    index
};
