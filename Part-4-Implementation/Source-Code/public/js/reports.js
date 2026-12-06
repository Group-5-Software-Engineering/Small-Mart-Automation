// ==============================================
// SMALL MART AUTOMATION
// REPORTS AND ANALYTICS FRONTEND
// ==============================================

"use strict";

document.addEventListener("DOMContentLoaded", () => {

    initializeReportFilters();
    initializeReportCharts();

});


// ==============================================
// REPORT DATE FILTERS
// ==============================================

function initializeReportFilters() {

    const form = document.getElementById("reportFilterForm");
    const period = document.getElementById("reportPeriod");
    const customFields = document.getElementById("customDateFields");
    const startDate = document.getElementById("reportStartDate");
    const endDate = document.getElementById("reportEndDate");

    if (!form || !period || !customFields ||
        !startDate || !endDate) {
        return;
    }

    // Use Toronto's current calendar date.

    const dateParts = new Intl.DateTimeFormat("en-CA", {

        timeZone: "America/Toronto",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"

    }).formatToParts(new Date());

    const parts = Object.fromEntries(

        dateParts.map(part => [
            part.type,
            part.value
        ])

    );

    const today =
        `${parts.year}-${parts.month}-${parts.day}`;

    startDate.max = today;
    endDate.max = today;


    function validateDateRange() {

        startDate.setCustomValidity("");
        endDate.setCustomValidity("");

        if (period.value !== "custom") {
            return true;
        }

        if (
            startDate.value &&
            endDate.value &&
            startDate.value > endDate.value
        ) {

            endDate.setCustomValidity(
                "End date must be on or after the start date."
            );

            return false;

        }

        if (
            startDate.value > today ||
            endDate.value > today
        ) {

            endDate.setCustomValidity(
                "Reporting dates cannot be in the future."
            );

            return false;

        }

        return true;

    }


    function updateCustomFields() {

        const isCustom =
            period.value === "custom";

        customFields.hidden = !isCustom;

        startDate.disabled = !isCustom;
        endDate.disabled = !isCustom;

        startDate.required = isCustom;
        endDate.required = isCustom;

        validateDateRange();

    }


    period.addEventListener(
        "change",
        updateCustomFields
    );

    startDate.addEventListener(
        "change",
        validateDateRange
    );

    endDate.addEventListener(
        "change",
        validateDateRange
    );

    form.addEventListener("submit", event => {

        if (!validateDateRange()) {

            event.preventDefault();
            form.reportValidity();

        }

    });

    updateCustomFields();

}


// ==============================================
// CHART COLORS AND FORMATTING
// ==============================================

const reportColors = [

    "#247849",
    "#2563eb",
    "#eab308",
    "#9333ea",
    "#f97316",
    "#0891b2",
    "#94a3b8",
    "#db2777",
    "#64748b",
    "#65a30d"

];

const reportCurrencyFormatter =
    new Intl.NumberFormat("en-CA", {

        style: "currency",
        currency: "CAD"

    });

function formatChartCurrency(value) {

    return reportCurrencyFormatter.format(
        Number(value) || 0
    );

}

function getChartColors(labels) {

    return labels.map(

        (_, index) =>
            reportColors[index % reportColors.length]

    );

}

function hasChartData(...arrays) {

    return arrays.some(array =>

        Array.isArray(array) &&
        array.some(value =>
            Number.isFinite(Number(value)) &&
            Number(value) !== 0
        )

    );

}


// ==============================================
// EMPTY CHART MESSAGE
// ==============================================

function showEmptyChart(canvas, message) {

    if (!canvas) return;

    canvas.hidden = true;

    const container = canvas.parentElement;

    if (!container) return;

    let emptyMessage = container.querySelector(
        ".report-chart-empty"
    );

    if (!emptyMessage) {

        emptyMessage = document.createElement("div");

        emptyMessage.className =
            "report-chart-empty";

        container.appendChild(emptyMessage);

    }

    emptyMessage.textContent =
        message || "No data available for this period.";

}


// ==============================================
// SAFE CHART CREATION
// ==============================================

function createReportChart(
    canvasId,
    configuration,
    hasData = true
) {

    const canvas =
        document.getElementById(canvasId);

    if (!canvas) return;

    try {

        const existingChart =
            Chart.getChart(canvas);

        if (existingChart) {
            existingChart.destroy();
        }

        if (!hasData) {

            showEmptyChart(canvas);
            return;

        }

        const container = canvas.parentElement;

        if (container) {

            const emptyMessage =
                container.querySelector(
                    ".report-chart-empty"
                );

            if (emptyMessage) {
                emptyMessage.remove();
            }

        }

        canvas.hidden = false;

        new Chart(canvas, configuration);

    } catch (error) {

        console.error(
            `[REPORT CHART ERROR] ${canvasId}`,
            error
        );

        showEmptyChart(
            canvas,
            "Unable to display this chart."
        );

    }

}


// ==============================================
// REUSABLE BAR CHART CONFIGURATION
// ==============================================

function renderReportBarChart(
    canvasId,
    labels,
    datasets,
    settings = {}
) {

    const horizontal =
        settings.horizontal === true;

    const currency =
        settings.currency === true;

    const unit =
        settings.unit || "units";

    const valueAxis =
        horizontal ? "x" : "y";

    const categoryAxis =
        horizontal ? "y" : "x";

    const chartDatasets = datasets.map(dataset => ({

        borderRadius: 5,
        maxBarThickness: 45,

        ...dataset

    }));

    createReportChart(

        canvasId,

        {

            type: "bar",

            data: {

                labels,
                datasets: chartDatasets

            },

            options: {

                indexAxis: horizontal ? "y" : "x",

                responsive: true,

                maintainAspectRatio: false,

                interaction: {

                    mode: "index",
                    intersect: false

                },

                plugins: {

                    legend: {

                        display:
                            settings.legend ??
                            datasets.length > 1,

                        position: "bottom"

                    },

                    tooltip: {

                        callbacks: {

                            label: context => {

                                const value =
                                    context.parsed[valueAxis];

                                const formatted = currency

                                    ? formatChartCurrency(value)

                                    : `${value} ${unit}`;

                                return context.dataset.label

                                    ? `${context.dataset.label}: ${formatted}`

                                    : formatted;

                            }

                        }

                    }

                },

                scales: {

                    [valueAxis]: {

                        beginAtZero: true,

                        ticks: currency

                            ? {
                                callback: value =>
                                    formatChartCurrency(value)
                            }

                            : {
                                precision: 0
                            },

                        title: {

                            display: Boolean(settings.axisTitle),

                            text: settings.axisTitle || ""

                        }

                    },

                    [categoryAxis]: {

                        grid: {
                            display: false
                        }

                    }

                }

            }

        },

        hasChartData(
            ...datasets.map(dataset => dataset.data)
        )

    );

}


// ==============================================
// REUSABLE DOUGHNUT CHART CONFIGURATION
// ==============================================

function renderReportDoughnutChart(
    canvasId,
    data,
    settings = {}
) {

    const currency =
        settings.currency === true;

    const unit =
        settings.unit || "units";

    const colors =
        settings.colors ||
        getChartColors(data.labels);

    createReportChart(

        canvasId,

        {

            type: "doughnut",

            data: {

                labels: data.labels,

                datasets: [

                    {

                        data: data.values,

                        backgroundColor: colors,

                        borderColor: "#ffffff",

                        borderWidth: 2

                    }

                ]

            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                cutout: "65%",

                plugins: {

                    legend: {
                        position: "bottom"
                    },

                    tooltip: {

                        callbacks: {

                            label: context => {

                                const value =
                                    Number(context.parsed);

                                const total =
                                    data.values.reduce(

                                        (sum, item) =>
                                            sum + Number(item),

                                        0

                                    );

                                const percentage = total > 0

                                    ? (
                                        value / total * 100
                                    ).toFixed(1)

                                    : "0.0";

                                const formatted = currency

                                    ? formatChartCurrency(value)

                                    : `${value} ${unit}`;

                                return `${context.label}: ` +
                                    `${formatted} (${percentage}%)`;

                            }

                        }

                    }

                }

            }

        },

        hasChartData(data.values)

    );

}


// ==============================================
// INITIALIZE ALL REPORT CHARTS
// ==============================================

function initializeReportCharts() {

    const dataElement =
        document.getElementById("reportChartData");

    if (!dataElement) return;

    if (typeof Chart === "undefined") {

        console.error(
            "Chart.js library could not be loaded."
        );

        document.querySelectorAll(
            ".report-chart-container canvas"
        ).forEach(canvas => {

            showEmptyChart(
                canvas,
                "Chart library unavailable."
            );

        });

        return;

    }

    let data;

    try {

        data = JSON.parse(
            dataElement.textContent
        );

    } catch (error) {

        console.error(
            "Invalid report chart data.",
            error
        );

        return;

    }

    if (!data || typeof data !== "object") {
        return;
    }

    Chart.defaults.font.family =
        "Arial, sans-serif";

    Chart.defaults.font.size = 12;

    Chart.defaults.color = "#64748b";


    // All supported reporting charts.
const chartRenderers = {

    // =====================================
    // REPORTS OVERVIEW
    // =====================================

    financial:
        renderFinancialChart,

    salesTrend:
        renderSalesTrendChart,

    inventory:
        renderInventoryChart,

    paymentMethods:
        renderPaymentMethodsChart,

    loyalty:
        renderLoyaltyChart,


    // =====================================
    // SALES AND REVENUE REPORT
    // =====================================

    bestSellingProducts:
        renderBestSellingProductsChart,


    // =====================================
    // RETURNS AND REFUNDS REPORT
    // =====================================

    returnTrend:
        renderReturnTrendChart,

    returnConditions:
        renderReturnConditionsChart,

    returnReasons:
        renderReturnReasonsChart,

    returnedProducts:
        renderReturnedProductsChart,

    refundMethods:
        renderRefundMethodsChart,


    // =====================================
    // INVENTORY ANALYSIS REPORT
    // =====================================

    inventoryValuation:
        renderInventoryValuationChart,

    inventoryStockStatus:
        renderInventoryStockStatusChart,

    inventoryExpiry:
        renderInventoryExpiryChart,

    inventoryProductStock:
        renderInventoryProductStockChart,

    inventoryMovements:
        renderInventoryMovementsChart,


    // =====================================
    // SUPPLIERS AND PURCHASES REPORT
    // =====================================

    purchaseStatuses:
        renderPurchaseStatusesChart,

    purchaseCosts:
        renderPurchaseCostsChart,

    purchaseTrend:
        renderPurchaseTrendChart,

    supplierPerformance:
        renderSupplierPerformanceChart,

    purchasedProducts:
        renderPurchasedProductsChart,

    purchaseDelivery:
        renderPurchaseDeliveryChart

};
  
    Object.entries(chartRenderers).forEach(
        ([key, renderer]) => {

            if (!data[key]) return;

            try {

                renderer(data[key]);

            } catch (error) {

                console.error(
                    `[REPORT INITIALIZATION ERROR] ${key}`,
                    error
                );

                showEmptyChart(
                    document.getElementById(`${key}Chart`),
                    "Unable to display this chart."
                );

            }

        }
    );

}


// ==============================================
// 1. FINANCIAL OVERVIEW CHART
// ==============================================

function renderFinancialChart(data) {

    renderReportBarChart(

        "financialChart",

        data.labels,

        [

            {

                label: "Amount",

                data: data.values,

                backgroundColor: [

                    "#247849",
                    "#16a34a",
                    "#dc2626",
                    "#2563eb"

                ],

                maxBarThickness: 65

            }

        ],

        {

            currency: true,
            legend: false

        }

    );

}


// ==============================================
// 2. SALES PERFORMANCE TREND CHART
// ==============================================

function renderSalesTrendChart(data) {

    createReportChart(

        "salesTrendChart",

        {

            type: "line",

            data: {

                labels: data.labels,

                datasets: [

                    {

                        label: "Sales Including Tax",

                        data: data.sales,

                        borderColor: "#247849",

                        backgroundColor:
                            "rgba(36, 120, 73, 0.12)",

                        fill: true,

                        tension: 0.3,

                        pointRadius: 3

                    },

                    {

                        label: "Refunds",

                        data: data.refunds,

                        borderColor: "#dc2626",

                        backgroundColor: "#dc2626",

                        tension: 0.3,

                        pointRadius: 3

                    },

                    {

                        label: "Net Transaction Amount",

                        data: data.net,

                        borderColor: "#2563eb",

                        backgroundColor: "#2563eb",

                        tension: 0.3,

                        pointRadius: 3

                    }

                ]

            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                interaction: {

                    mode: "index",

                    intersect: false

                },

                plugins: {

                    legend: {
                        position: "bottom"
                    },

                    tooltip: {

                        callbacks: {

                            label: context =>

                                `${context.dataset.label}: ` +
                                formatChartCurrency(
                                    context.parsed.y
                                )

                        }

                    }

                },

                scales: {

                    y: {

                        beginAtZero: true,

                        ticks: {

                            callback: value =>
                                formatChartCurrency(value)

                        }

                    },

                    x: {

                        grid: {
                            display: false
                        }

                    }

                }

            }

        },

        hasChartData(
            data.sales,
            data.refunds,
            data.net
        )

    );

}


// ==============================================
// 3. INVENTORY CATEGORY CHART
// ==============================================

function renderInventoryChart(data) {

    renderReportDoughnutChart(

        "inventoryChart",

        data,

        {
            unit: "units"
        }

    );

}


// ==============================================
// 4. PAYMENT METHOD CHART
// ==============================================

function renderPaymentMethodsChart(data) {

    renderReportDoughnutChart(

        "paymentMethodsChart",

        data,

        {

            currency: true,

            colors: [

                "#247849",
                "#2563eb",
                "#94a3b8"

            ]

        }

    );

}


// ==============================================
// 5. LOYALTY POINTS CHART
// ==============================================

function renderLoyaltyChart(data) {

    renderReportBarChart(

        "loyaltyChart",

        data.labels,

        [

            {

                label: "Loyalty Points",

                data: data.values,

                backgroundColor: [

                    "#247849",
                    "#f59e0b",
                    "#dc2626",
                    "#2563eb"

                ],

                maxBarThickness: 65

            }

        ],

        {

            unit: "points",
            legend: false

        }

    );

}


// ==============================================
// 6. BEST-SELLING PRODUCTS CHART
// ==============================================

function renderBestSellingProductsChart(data) {

    renderReportBarChart(

        "bestSellingProductsChart",

        data.labels,

        [

            {

                label: "Units Sold",

                data: data.sold,

                backgroundColor: "#247849",

                maxBarThickness: 28

            },

            {

                label: "Returned Units",

                data: data.returned,

                backgroundColor: "#dc2626",

                maxBarThickness: 28

            },

            {

                label: "Net Units Sold",

                data: data.net,

                backgroundColor: "#2563eb",

                maxBarThickness: 28

            }

        ],

        {

            horizontal: true,
            axisTitle: "Product Units"

        }

    );

}


// ==============================================
// 7. REFUND PERFORMANCE TREND CHART
// ==============================================

function renderReturnTrendChart(data) {

    createReportChart(

        "returnTrendChart",

        {

            type: "line",

            data: {

                labels: data.labels,

                datasets: [

                    {

                        label: "Refund Amount",

                        data: data.refunds,

                        borderColor: "#dc2626",

                        backgroundColor:
                            "rgba(220, 38, 38, 0.10)",

                        fill: true,

                        tension: 0.3,

                        pointRadius: 4,

                        yAxisID: "y"

                    },

                    {

                        label: "Return Transactions",

                        data: data.transactions,

                        borderColor: "#2563eb",

                        backgroundColor: "#2563eb",

                        tension: 0.3,

                        pointRadius: 4,

                        yAxisID: "y1"

                    }

                ]

            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                interaction: {

                    mode: "index",

                    intersect: false

                },

                plugins: {

                    legend: {
                        position: "bottom"
                    },

                    tooltip: {

                        callbacks: {

                            label: context => {

                                const value =
                                    context.parsed.y;

                                const formatted =
                                    context.dataset.yAxisID === "y"

                                        ? formatChartCurrency(value)

                                        : value;

                                return `${context.dataset.label}: ` +
                                    formatted;

                            }

                        }

                    }

                },

                scales: {

                    y: {

                        beginAtZero: true,

                        position: "left",

                        ticks: {

                            callback: value =>
                                formatChartCurrency(value)

                        },

                        title: {

                            display: true,

                            text: "Refund Amount (CAD)"

                        }

                    },

                    y1: {

                        beginAtZero: true,

                        position: "right",

                        ticks: {
                            precision: 0
                        },

                        grid: {
                            drawOnChartArea: false
                        },

                        title: {

                            display: true,

                            text: "Return Transactions"

                        }

                    },

                    x: {

                        grid: {
                            display: false
                        }

                    }

                }

            }

        },

        hasChartData(
            data.refunds,
            data.transactions
        )

    );

}


// ==============================================
// 8. RETURN CONDITIONS CHART
// ==============================================

function renderReturnConditionsChart(data) {

    const conditionColors = {

        sellable: "#247849",

        damaged: "#dc2626",

        expired: "#eab308",

        unknown: "#94a3b8"

    };

    renderReportDoughnutChart(

        "returnConditionsChart",

        data,

        {

            colors: data.labels.map(label =>

                conditionColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            ),

            unit: "units"

        }

    );

}


// ==============================================
// 9. RETURN REASONS CHART
// ==============================================

function renderReturnReasonsChart(data) {

    renderReportBarChart(

        "returnReasonsChart",

        data.labels,

        [

            {

                label: "Returned Units",

                data: data.values,

                backgroundColor:
                    getChartColors(data.labels)

            }

        ],

        {

            horizontal: true,

            legend: false,

            axisTitle: "Returned Units"

        }

    );

}


// ==============================================
// 10. RETURNED PRODUCTS PERFORMANCE CHART
// ==============================================

function renderReturnedProductsChart(data) {

    renderReportBarChart(

        "returnedProductsChart",

        data.labels,

        [

            {

                label: "Returned Units",

                data: data.returned,

                backgroundColor: "#2563eb",

                maxBarThickness: 28

            },

            {

                label: "Restocked Units",

                data: data.restocked,

                backgroundColor: "#247849",

                maxBarThickness: 28

            },

            {

                label: "Non-Restocked Units",

                data: data.nonRestocked,

                backgroundColor: "#dc2626",

                maxBarThickness: 28

            }

        ],

        {

            horizontal: true,

            axisTitle: "Product Units"

        }

    );

}


// ==============================================
// 11. REFUND PAYMENT METHODS CHART
// ==============================================

function renderRefundMethodsChart(data) {

    const methodColors = {

        cash: "#247849",

        card: "#2563eb",

        unknown: "#94a3b8"

    };

    renderReportDoughnutChart(

        "refundMethodsChart",

        data,

        {

            currency: true,

            colors: data.labels.map(label =>

                methodColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// INVENTORY ANALYSIS REPORT CHARTS
// ==============================================


// ==============================================
// 12. INVENTORY RETAIL VALUATION CHART
// ==============================================

function renderInventoryValuationChart(data) {

    renderReportBarChart(

        "inventoryValuationChart",

        data.labels,

        [

            {

                label: "Inventory Retail Value",

                data: data.values,

                backgroundColor:
                    getChartColors(data.labels),

                maxBarThickness: 38

            }

        ],

        {

            horizontal: true,

            currency: true,

            legend: false,

            axisTitle: "Retail Value (CAD)"

        }

    );

}


// ==============================================
// 13. PRODUCT STOCK STATUS CHART
// ==============================================

function renderInventoryStockStatusChart(data) {

    const statusColors = {

        "healthy stock": "#247849",

        "low stock": "#f59e0b",

        "out of stock": "#dc2626"

    };

    renderReportDoughnutChart(

        "inventoryStockStatusChart",

        data,

        {

            unit: "products",

            colors: data.labels.map(label =>

                statusColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// 14. STOCK EXPIRY DISTRIBUTION CHART
// ==============================================

function renderInventoryExpiryChart(data) {

    const expiryColors = {

        "expired": "#dc2626",

        "expiring soon": "#eab308",

        "future expiry": "#247849",

        "no expiry": "#94a3b8",

        "invalid expiry": "#9333ea"

    };

    renderReportDoughnutChart(

        "inventoryExpiryChart",

        data,

        {

            unit: "units",

            colors: data.labels.map(label =>

                expiryColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// 15. PRODUCT STOCK LEVELS CHART
// ==============================================

function renderInventoryProductStockChart(data) {

    // Color current quantities according to
    // their individual reorder thresholds.

    const quantityColors =
        data.quantities.map((quantity, index) => {

            const threshold =
                data.thresholds[index];

            if (quantity === 0) {

                return "#dc2626";

            }

            if (quantity <= threshold) {

                return "#f59e0b";

            }

            return "#247849";

        });

    renderReportBarChart(

        "inventoryProductStockChart",

        data.labels,

        [

            {

                label: "Current Stock",

                data: data.quantities,

                backgroundColor: quantityColors,

                maxBarThickness: 25

            },

            {

                label: "Reorder Threshold",

                data: data.thresholds,

                backgroundColor: "#94a3b8",

                maxBarThickness: 25

            }

        ],

        {

            horizontal: true,

            axisTitle: "Product Units"

        }

    );

}


// ==============================================
// 16. STOCK MOVEMENTS BY TYPE CHART
// ==============================================

function renderInventoryMovementsChart(data) {

    renderReportBarChart(

        "inventoryMovementsChart",

        data.labels,

        [

            {

                label: "Units In",

                data: data.unitsIn,

                backgroundColor: "#247849",

                maxBarThickness: 40

            },

            {

                label: "Units Out",

                data: data.unitsOut,

                backgroundColor: "#dc2626",

                maxBarThickness: 40

            }

        ],

        {

            axisTitle: "Stock Units",

            legend: true

        }

    );

}


// ==============================================
// END OF REPORTS AND ANALYTICS FRONTEND
// ==============================================

// ==============================================
// SUPPLIERS AND PURCHASES REPORT CHARTS
// ==============================================


// ==============================================
// 17. PURCHASE ORDER STATUS CHART
// ==============================================

function renderPurchaseStatusesChart(data) {

    const statusColors = {

        "draft": "#94a3b8",

        "approved": "#2563eb",

        "ordered": "#9333ea",

        "partially received": "#f59e0b",

        "received": "#247849",

        "cancelled": "#dc2626"

    };

    renderReportDoughnutChart(

        "purchaseStatusesChart",

        data,

        {

            unit: "orders",

            colors: data.labels.map(label =>

                statusColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// 18. COMPLETED PURCHASE COST BREAKDOWN
// ==============================================

function renderPurchaseCostsChart(data) {

    const costColors = {

        "merchandise": "#247849",

        "tax": "#f59e0b",

        "shipping": "#2563eb"

    };

    renderReportDoughnutChart(

        "purchaseCostsChart",

        data,

        {

            currency: true,

            colors: data.labels.map(label =>

                costColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// 19. PURCHASE PERFORMANCE TREND
// ==============================================

function renderPurchaseTrendChart(data) {

    createReportChart(

        "purchaseTrendChart",

        {

            type: "line",

            data: {

                labels: data.labels,

                datasets: [

                    {

                        label: "Purchase Order Value",

                        data: data.orderValues,

                        borderColor: "#2563eb",

                        backgroundColor:
                            "rgba(37, 99, 235, 0.10)",

                        borderWidth: 2,

                        tension: 0.3,

                        fill: true,

                        pointRadius: 4,

                        pointHoverRadius: 6

                    },

                    {

                        label: "Completed Purchase Cost",

                        data: data.completedCosts,

                        borderColor: "#247849",

                        backgroundColor: "#247849",

                        borderWidth: 3,

                        tension: 0.3,

                        fill: false,

                        borderDash: [6, 4],

                        pointRadius: 4,

                        pointHoverRadius: 6

                    }

                ]

            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                interaction: {

                    mode: "index",

                    intersect: false

                },

                plugins: {

                    legend: {

                        display: true,

                        position: "bottom"

                    },

                    tooltip: {

                        callbacks: {

                            label: context =>

                                `${context.dataset.label}: ` +
                                formatChartCurrency(
                                    context.parsed.y
                                )

                        }

                    }

                },

                scales: {

                    y: {

                        beginAtZero: true,

                        ticks: {

                            callback: value =>
                                formatChartCurrency(value)

                        },

                        title: {

                            display: true,

                            text: "Purchase Value (CAD)"

                        }

                    },

                    x: {

                        grid: {

                            display: false

                        }

                    }

                }

            }

        },

        hasChartData(

            data.orderValues,

            data.completedCosts

        )

    );

}


// ==============================================
// 20. SUPPLIER PURCHASE PERFORMANCE
// ==============================================

function renderSupplierPerformanceChart(data) {

    renderReportBarChart(

        "supplierPerformanceChart",

        data.labels,

        [

            {

                label: "Completed Purchase Cost",

                data: data.completedCosts,

                backgroundColor: "#247849",

                maxBarThickness: 32

            },

            {

                label: "Open Order Value",

                data: data.openValues,

                backgroundColor: "#f59e0b",

                maxBarThickness: 32

            }

        ],

        {

            horizontal: true,

            currency: true,

            legend: true,

            axisTitle: "Purchase Value (CAD)"

        }

    );

}


// ==============================================
// 21. PURCHASED PRODUCT FULFILLMENT
// ==============================================

function renderPurchasedProductsChart(data) {

    renderReportBarChart(

        "purchasedProductsChart",

        data.labels,

        [

            {

                label: "Ordered Units",

                data: data.ordered,

                backgroundColor: "#2563eb",

                maxBarThickness: 30

            },

            {

                label: "Received Units",

                data: data.received,

                backgroundColor: "#247849",

                maxBarThickness: 30

            },

            {

                label: "Outstanding Units",

                data: data.outstanding,

                backgroundColor: "#f59e0b",

                maxBarThickness: 30

            }

        ],

        {

            horizontal: true,

            legend: true,

            unit: "units",

            axisTitle: "Product Units"

        }

    );

}


// ==============================================
// 22. DELIVERY PERFORMANCE CHART
// ==============================================

function renderPurchaseDeliveryChart(data) {

    const deliveryColors = {

        "on time": "#247849",

        "late": "#dc2626",

        "unmeasurable": "#94a3b8"

    };

    renderReportDoughnutChart(

        "purchaseDeliveryChart",

        data,

        {

            unit: "deliveries",

            colors: data.labels.map(label =>

                deliveryColors[
                    String(label).toLowerCase()
                ] || "#94a3b8"

            )

        }

    );

}


// ==============================================
// END OF SUPPLIERS AND PURCHASES REPORT CHARTS
// ==============================================

