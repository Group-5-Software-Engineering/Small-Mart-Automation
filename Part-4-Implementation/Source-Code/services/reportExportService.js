const reportService = require("./reportService");

// ==========================================
// CSV EXPORT CONFIGURATION
// ==========================================

const REPORT_NAMES = {
    overview: "Reports Overview",
    sales: "Sales and Revenue",
    returns: "Returns and Refunds",
    inventory: "Inventory Analysis",
    purchases: "Suppliers and Purchases",
    customers: "Customers and Loyalty"
};

// ==========================================
// CSV FORMATTING
// ==========================================

function escapeCSV(value) {

    if (value === null || value === undefined) {
        return '""';
    }

    if (value instanceof Date) {
        value = value.toISOString();
    }

    if (typeof value === "number") {
        return Number.isFinite(value)
            ? String(value)
            : '""';
    }

    let text = String(value);

    // Prevent spreadsheet formula injection.
    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) {
        text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
}

function formatLabel(key) {

    return key
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/^./, char => char.toUpperCase());
}

function formatValue(value) {

    if (value === null || value === undefined) {
        return "";
    }

    if (value instanceof Date) {
        return value.toISOString();
    }

    if (typeof value === "object") {
        return JSON.stringify(value);
    }

    return value;
}

function addSection(rows, title, data) {

    rows.push([]);
    rows.push([title]);

    if (!data) {
        rows.push(["No records available"]);
        return;
    }

    if (Array.isArray(data)) {

        if (data.length === 0) {
            rows.push(["No records available"]);
            return;
        }

        const columns = [
            ...new Set(
                data.flatMap(item => Object.keys(item))
            )
        ].filter(key =>
            !["_id", "id", "__v", "password"].includes(key)
        );

        rows.push(columns.map(formatLabel));

        data.forEach(item => {

            rows.push(
                columns.map(key => formatValue(item[key]))
            );

        });

        return;
    }

    rows.push(["Metric", "Value"]);

    Object.entries(data).forEach(([key, value]) => {

        if (
            value === null ||
            typeof value !== "object" ||
            value instanceof Date
        ) {
            rows.push([
                formatLabel(key),
                formatValue(value)
            ]);
        }

    });

}

function generateCSV(rows) {

    return "\uFEFF" + rows.map(row =>
        row.map(escapeCSV).join(",")
    ).join("\r\n");
}

// ==========================================
// REPORT EXPORT SECTIONS
// ==========================================

function addSalesSections(rows, report) {

    addSection(rows, "Sales Summary", report.summary);

    addSection(
        rows,
        "Payment Methods",
        report.paymentMethods
    );

    addSection(
        rows,
        "Best Selling Products",
        report.bestSellingProducts
    );

    addSection(
        rows,
        "Sales Trend",
        report.salesTrend.data
    );

    addSection(
        rows,
        "Sales Transactions",
        report.transactions
    );
}

function addReturnSections(rows, report) {

    addSection(rows, "Return Summary", report.summary);

    addSection(
        rows,
        "Return Conditions",
        report.conditions
    );

    addSection(
        rows,
        "Return Reasons",
        report.reasons
    );

    addSection(
        rows,
        "Most Returned Products",
        report.mostReturnedProducts
    );

    addSection(
        rows,
        "Refund Methods",
        report.refundMethods
    );

    addSection(
        rows,
        "Return Trend",
        report.returnTrend.data
    );

    addSection(
        rows,
        "Return Transactions",
        report.transactions
    );
}

function addInventorySections(rows, report) {

    addSection(
        rows,
        "Current Inventory Summary",
        report.summary
    );

    addSection(
        rows,
        "Inventory Categories",
        report.categories
    );

    addSection(
        rows,
        "Product Inventory",
        report.products
    );

    addSection(
        rows,
        "Low Stock Products",
        report.lowStockProducts
    );

    addSection(
        rows,
        "Expiry Summary",
        report.expiry.summary
    );

    addSection(
        rows,
        "Expired Batches",
        report.expiry.expiredBatches
    );

    addSection(
        rows,
        "Expiring Soon",
        report.expiry.expiringSoonBatches
    );

    addSection(
        rows,
        "Stock Movement Summary",
        report.movements
    );

    addSection(
        rows,
        "Stock Movement Types",
        report.movements.byType
    );

    addSection(
        rows,
        "Stock Movement History",
        report.movementHistory
    );

    addSection(
        rows,
        "Inventory Consistency",
        report.consistency
    );

    addSection(
        rows,
        "Inventory Consistency Details",
        report.consistency.results
    );
}

function addPurchaseSections(rows, report) {

    addSection(
        rows,
        "Supplier Summary",
        report.supplierSummary
    );

    addSection(
        rows,
        "Purchase Summary",
        report.summary
    );

    addSection(
        rows,
        "Purchase Order Status",
        report.statuses
    );

    addSection(
        rows,
        "Supplier Performance",
        report.supplierPerformance
    );

    addSection(
        rows,
        "Purchased Products",
        report.purchasedProducts
    );

    addSection(
        rows,
        "Delivery Performance",
        report.delivery
    );

    addSection(
        rows,
        "Overdue Orders",
        report.overdueOrders
    );

    addSection(
        rows,
        "Purchase Trend",
        report.purchaseTrend.data
    );

    addSection(
        rows,
        "Purchase Order History",
        report.transactions
    );
}

function addCustomerSections(rows, report) {

    addSection(
        rows,
        "Customer Summary",
        report.summary
    );

    addSection(
        rows,
        "Member and Guest Sales",
        report.customerSales
    );

    addSection(
        rows,
        "Customer Rankings",
        report.topCustomers
    );

    // Export only necessary membership fields.
    // Exclude phone numbers, email and addresses.

    const customers = report.customers.map(customer => ({

        membershipId: customer.customerId,

        customerName:
            customer.customerName || customer.name,

        status: customer.status,

        lifetimePurchases:
            customer.lifetimePurchases ??
            customer.totalPurchases,

        lifetimeSpending:
            customer.lifetimeSpending ??
            customer.totalSpent,

        lifetimePoints: customer.lifetimePoints,

        currentPoints: customer.loyaltyPoints

    }));

    addSection(
        rows,
        "Customer Membership Details",
        customers
    );

    addSection(
        rows,
        "Loyalty Summary",
        report.loyaltySummary
    );

    addSection(
        rows,
        "Loyalty Transaction Types",
        report.loyaltyTypes
    );

    addSection(
        rows,
        "Customer and Loyalty Trend",
        report.customerTrend.data
    );

    addSection(
        rows,
        "Loyalty Transaction History",
        report.loyaltyHistory
    );

    addSection(
        rows,
        "Loyalty Consistency",
        report.consistency
    );

    addSection(
        rows,
        "Loyalty Consistency Details",
        report.consistency.results
    );
}

// ==========================================
// MAIN EXPORT FUNCTION
// ==========================================

async function exportReport(
    reportType,
    period = "thisMonth",
    startDate = "",
    endDate = ""
) {

    if (!Object.hasOwn(REPORT_NAMES, reportType)) {
        throw new Error("Invalid report type.");
    }

    const range = reportService.getDateRange(
        period,
        startDate,
        endDate
    );

    const rows = [

        ["SMALL MART AUTOMATION"],

        [REPORT_NAMES[reportType]],

        ["Reporting Period", range.label],

        ["Start Date", range.displayStart || "All Time"],

        ["End Date", range.displayEnd || "All Time"],

        ["Currency", "CAD"],

        ["Time Zone", "America/Toronto"],

        ["Generated At", new Date().toISOString()],

        [
            "Reporting Note",
            "Inventory, supplier directory and current loyalty balances represent current snapshots. Transaction activity follows the selected reporting period."
        ]

    ];

    switch (reportType) {

        case "overview": {

            const [
                sales,
                returns,
                inventory,
                purchases,
                customers
            ] = await Promise.all([

                reportService.getSalesReport(range),

                reportService.getReturnReport(range),

                reportService.getInventoryReport(range),

                reportService.getPurchaseReport(range),

                reportService.getCustomerReport(range)

            ]);

            addSection(
                rows,
                "Sales Summary",
                sales.summary
            );

            addSection(
                rows,
                "Returns Summary",
                returns.summary
            );

            addSection(
                rows,
                "Inventory Summary",
                inventory.summary
            );

            addSection(
                rows,
                "Supplier Summary",
                purchases.supplierSummary
            );

            addSection(
                rows,
                "Purchase Summary",
                purchases.summary
            );

            addSection(
                rows,
                "Customer Summary",
                customers.summary
            );

            addSection(
                rows,
                "Loyalty Summary",
                customers.loyaltySummary
            );

            break;
        }

        case "sales":

            addSalesSections(
                rows,
                await reportService.getSalesReport(range)
            );

            break;

        case "returns":

            addReturnSections(
                rows,
                await reportService.getReturnReport(range)
            );

            break;

        case "inventory":

            addInventorySections(
                rows,
                await reportService.getInventoryReport(range)
            );

            break;

        case "purchases":

            addPurchaseSections(
                rows,
                await reportService.getPurchaseReport(range)
            );

            break;

        case "customers":

            addCustomerSections(
                rows,
                await reportService.getCustomerReport(range)
            );

            break;
    }

    const date = new Date()
        .toISOString()
        .slice(0, 10);

    return {

        filename:
            `small-mart-${reportType}-${date}.csv`,

        content: generateCSV(rows)

    };
}

module.exports = {
    REPORT_NAMES,
    escapeCSV,
    generateCSV,
    exportReport
};
