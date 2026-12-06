// ==============================================
// SMALL MART AUTOMATION
// REPORT CONTROLLER
// ==============================================

const reportService = require("../services/reportService");


// ==============================================
// REPORT NAVIGATION
// ==============================================

const reportNavigation = [

    {
        key: "overview",
        title: "Overview",
        url: "/reports"
    },

    {
        key: "sales",
        title: "Sales & Revenue",
        url: "/reports/sales"
    },

    {
        key: "returns",
        title: "Returns & Refunds",
        url: "/reports/returns"
    },

    {
        key: "inventory",
        title: "Inventory",
        url: "/reports/inventory"
    },

    {
        key: "purchases",
        title: "Suppliers & Purchases",
        url: "/reports/purchases"
    },

    {
        key: "customers",
        title: "Customers & Loyalty",
        url: "/reports/customers"
    }

];


// ==============================================
// READ REPORT FILTERS
// ==============================================

function getReportFilters(req) {

    const period = req.query.period ?? "thisMonth";

    const startDate = req.query.startDate ?? "";

    const endDate = req.query.endDate ?? "";

    if (

        typeof period !== "string" ||

        typeof startDate !== "string" ||

        typeof endDate !== "string"

    ) {

        throw new Error("Invalid report filters.");

    }

    if (

        !Object.prototype.hasOwnProperty.call(

            reportService.REPORT_PERIODS,

            period

        )

    ) {

        throw new Error("Invalid reporting period.");

    }

    const dateRange = reportService.getDateRange(

        period,

        startDate,

        endDate

    );

    return {

        period,

        startDate,

        endDate,

        dateRange

    };

}


// ==============================================
// SHARED VIEW DATA
// ==============================================

function getViewData(req, filters, reportPage) {

    return {

        user: req.user,

        activePage: "reports",

        reportPage,

        reportNavigation,

        periods: reportService.REPORT_PERIODS,

        period: filters.period,

        startDate: filters.startDate,

        endDate: filters.endDate,

        dateRange: filters.dateRange,

        generatedAt: new Date(),

        currency: reportService.REPORT_CURRENCY,

        timeZone: reportService.REPORT_TIME_ZONE,

        formatCurrency: reportService.formatCurrency,

        formatReportDate: reportService.formatReportDate,

        error: null

    };

}


// ==============================================
// HANDLE REPORT ERRORS
// ==============================================

function handleReportError(res, error) {

    console.error("[REPORT ERROR]", error);

    return res.status(500).send(

        "Unable to generate the report. Please try again."

    );

}


// ==============================================
// VALIDATE FILTERS
// ==============================================

function validateFilters(req, res) {

    try {

        return getReportFilters(req);

    } catch (error) {

        res.status(400).type("text/plain").send(

            "Invalid reporting period or date range."

        );

        return null;

    }

}


// ==============================================
// MAIN REPORTING DASHBOARD
// ==============================================

async function dashboard(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const dateRange = filters.dateRange;

        const [

            salesReport,

            returnReport,

            inventoryReport,

            purchaseReport,

            customerReport

        ] = await Promise.all([

            reportService.getSalesReport(dateRange),

            reportService.getReturnReport(dateRange),

            reportService.getInventoryReport(dateRange),

            reportService.getPurchaseReport(dateRange),

            reportService.getCustomerReport(dateRange)

        ]);

        const overview = {

            sales: salesReport.summary,

            returns: returnReport.summary,

            inventory: inventoryReport.summary,

            purchases: purchaseReport.summary,

            suppliers: purchaseReport.supplierSummary,

            customers: customerReport.summary,

            loyalty: customerReport.loyaltySummary,

            inventoryConsistent:

                inventoryReport.consistency.isConsistent,

            loyaltyConsistent:

                customerReport.consistency.isConsistent

        };

        return res.render("reports/index", {

            ...getViewData(req, filters, "overview"),

            pageTitle: "Reports & Analytics",

            overview,

            salesReport,

            returnReport,

            inventoryReport,

            purchaseReport,

            customerReport

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// SALES AND REVENUE REPORT
// ==============================================

async function sales(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const report = await reportService.getSalesReport(

            filters.dateRange

        );

        return res.render("reports/sales", {

            ...getViewData(req, filters, "sales"),

            pageTitle: "Sales & Revenue Report",

            report

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// RETURNS AND REFUNDS REPORT
// ==============================================

async function returns(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const report = await reportService.getReturnReport(

            filters.dateRange

        );

        return res.render("reports/returns", {

            ...getViewData(req, filters, "returns"),

            pageTitle: "Returns & Refunds Report",

            report

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// INVENTORY REPORT
// ==============================================

async function inventory(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const report = await reportService.getInventoryReport(

            filters.dateRange

        );

        return res.render("reports/inventory", {

            ...getViewData(req, filters, "inventory"),

            pageTitle: "Inventory Report",

            report

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// SUPPLIER AND PURCHASE REPORT
// ==============================================

async function purchases(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const report = await reportService.getPurchaseReport(

            filters.dateRange

        );

        return res.render("reports/purchases", {

            ...getViewData(req, filters, "purchases"),

            pageTitle: "Suppliers & Purchases Report",

            report

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// CUSTOMER AND LOYALTY REPORT
// ==============================================

async function customers(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const report = await reportService.getCustomerReport(

            filters.dateRange

        );

        return res.render("reports/customers", {

            ...getViewData(req, filters, "customers"),

            pageTitle: "Customers & Loyalty Report",

            report

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// REPORT BACKEND HEALTH CHECK
// ==============================================

async function health(req, res) {

    const filters = validateFilters(req, res);

    if (!filters) return;

    try {

        const dateRange = filters.dateRange;

        const [

            salesReport,

            returnReport,

            inventoryReport,

            purchaseReport,

            customerReport

        ] = await Promise.all([

            reportService.getSalesReport(dateRange),

            reportService.getReturnReport(dateRange),

            reportService.getInventoryReport(dateRange),

            reportService.getPurchaseReport(dateRange),

            reportService.getCustomerReport(dateRange)

        ]);

        return res.json({

            success: true,

            message: "Reporting backend is working successfully.",

            period: filters.period,

            timeZone: reportService.REPORT_TIME_ZONE,

            currency: reportService.REPORT_CURRENCY,

            generatedAt: new Date(),

            reports: {

                sales: salesReport.summary,

                returns: returnReport.summary,

                inventory: inventoryReport.summary,

                purchases: purchaseReport.summary,

                suppliers: purchaseReport.supplierSummary,

                customers: customerReport.summary,

                loyalty: customerReport.loyaltySummary

            },

            consistency: {

                inventory:

                    inventoryReport.consistency.isConsistent,

                loyalty:

                    customerReport.consistency.isConsistent

            }

        });

    } catch (error) {

        return handleReportError(res, error);

    }

}


// ==============================================
// EXPORT CONTROLLER FUNCTIONS
// ==============================================

module.exports = {

    dashboard,

    sales,

    returns,

    inventory,

    purchases,

    customers,

    health

};
