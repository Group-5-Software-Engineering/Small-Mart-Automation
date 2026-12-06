// ==============================================
// SMALL MART AUTOMATION
// REPORTS AND ANALYTICS SERVICE
// ==============================================

const { DateTime } = require("luxon");


// ==============================================
// REPORT CONFIGURATION
// ==============================================

const REPORT_TIME_ZONE = "America/Toronto";

const REPORT_CURRENCY = "CAD";

const REPORT_PERIODS = Object.freeze({

    today: "Today",

    yesterday: "Yesterday",

    last7days: "Last 7 Days",

    last30days: "Last 30 Days",

    thisMonth: "This Month",

    lastMonth: "Last Month",

    thisYear: "This Year",

    allTime: "All Time",

    custom: "Custom Range"

});


// ==============================================
// FINANCIAL UTILITIES
// ==============================================

// Convert a monetary amount to integer cents.

function toCents(value = 0) {

    const amount = Number(value);

    if (!Number.isFinite(amount)) {

        throw new Error(
            "Invalid monetary amount."
        );

    }

    const cents =
        Math.sign(amount) *
        Math.round(
            (Math.abs(amount) + Number.EPSILON) * 100
        );

    if (!Number.isSafeInteger(cents)) {

        throw new Error(
            "Monetary amount exceeds supported limits."
        );

    }

    return cents;

}


// Convert integer cents back to dollars.

function fromCents(cents = 0) {

    if (!Number.isSafeInteger(cents)) {

        throw new Error(
            "Invalid monetary cents."
        );

    }

    return cents / 100;

}


// Round monetary values to two decimal places.

function roundMoney(value = 0) {

    return fromCents(toCents(value));

}


// Safely add monetary values.

function sumMoney(values = []) {

    if (!Array.isArray(values)) {

        throw new Error(
            "Monetary values must be an array."
        );

    }

    const totalCents = values.reduce(

        (total, value) => {

            const result =
                total + toCents(value);

            if (!Number.isSafeInteger(result)) {

                throw new Error(
                    "Monetary total exceeds supported limits."
                );

            }

            return result;

        },

        0

    );

    return fromCents(totalCents);

}


// Subtract one monetary value from another.

function subtractMoney(first = 0, second = 0) {

    return fromCents(

        toCents(first) - toCents(second)

    );

}


// Calculate a percentage safely.

function calculatePercentage(value, total) {

    const numerator = Number(value);

    const denominator = Number(total);

    if (
        !Number.isFinite(numerator) ||
        !Number.isFinite(denominator)
    ) {

        throw new Error(
            "Invalid percentage calculation."
        );

    }

    if (denominator === 0) {

        return 0;

    }

    return roundMoney(

        (numerator / denominator) * 100

    );

}


// Format monetary values in Canadian dollars.

function formatCurrency(value = 0) {

    return new Intl.NumberFormat(

        "en-CA",

        {

            style: "currency",

            currency: REPORT_CURRENCY,

            minimumFractionDigits: 2,

            maximumFractionDigits: 2

        }

    ).format(roundMoney(value));

}


// ==============================================
// DATE VALIDATION
// ==============================================

function parseReportDate(value, fieldName = "Date") {

    if (

        typeof value !== "string" ||

        !/^\d{4}-\d{2}-\d{2}$/.test(value)

    ) {

        throw new Error(

            `${fieldName} must use YYYY-MM-DD format.`

        );

    }

    const date = DateTime.fromISO(

        value,

        {

            zone: REPORT_TIME_ZONE

        }

    );

    if (

        !date.isValid ||

        date.toISODate() !== value

    ) {

        throw new Error(

            `${fieldName} is invalid.`

        );

    }

    return date.startOf("day");

}


// ==============================================
// REPORT DATE RANGE
// ==============================================

function getDateRange(

    period = "thisMonth",

    customStart = "",

    customEnd = "",

    referenceDate = new Date()

) {

    if (

        !Object.prototype.hasOwnProperty.call(

            REPORT_PERIODS,

            period

        )

    ) {

        throw new Error(

            "Invalid reporting period."

        );

    }

    const now = DateTime.fromJSDate(

        referenceDate,

        {

            zone: REPORT_TIME_ZONE

        }

    );

    if (!now.isValid) {

        throw new Error(

            "Invalid reference date."

        );

    }

    const today = now.startOf("day");

    let start = null;

    let endExclusive = null;


    switch (period) {

        // Current business day.

        case "today":

            start = today;

            endExclusive =
                today.plus({ days: 1 });

            break;


        // Previous business day.

        case "yesterday":

            start =
                today.minus({ days: 1 });

            endExclusive = today;

            break;


        // Today and previous six days.

        case "last7days":

            start =
                today.minus({ days: 6 });

            endExclusive =
                today.plus({ days: 1 });

            break;


        // Today and previous 29 days.

        case "last30days":

            start =
                today.minus({ days: 29 });

            endExclusive =
                today.plus({ days: 1 });

            break;


        // Current calendar month.

        case "thisMonth":

            start =
                today.startOf("month");

            endExclusive =
                today.plus({ days: 1 });

            break;


        // Previous calendar month.

        case "lastMonth":

            start = today

                .minus({ months: 1 })

                .startOf("month");

            endExclusive =
                today.startOf("month");

            break;


        // Current calendar year.

        case "thisYear":

            start =
                today.startOf("year");

            endExclusive =
                today.plus({ days: 1 });

            break;


        // All available records.

        case "allTime":

            start = null;

            endExclusive = null;

            break;


        // Manager-selected dates.

        case "custom":

            start = parseReportDate(

                customStart,

                "Start date"

            );

            const selectedEnd = parseReportDate(

                customEnd,

                "End date"

            );

            if (start > selectedEnd) {

                throw new Error(

                    "Start date cannot be after end date."

                );

            }

            if (selectedEnd > today) {

                throw new Error(

                    "End date cannot be in the future."

                );

            }

            endExclusive =
                selectedEnd.plus({ days: 1 });

            break;

    }


    const displayStart = start

        ? start.toISODate()

        : "";


    const displayEnd = endExclusive

        ? endExclusive

            .minus({ days: 1 })

            .toISODate()

        : "";


    const totalDays = start && endExclusive

        ? Math.round(

            endExclusive.diff(start, "days").days

        )

        : null;


    return {

        period,

        label: REPORT_PERIODS[period],

        timeZone: REPORT_TIME_ZONE,

        startDate: start

            ? start.toUTC().toJSDate()

            : null,

        endDateExclusive: endExclusive

            ? endExclusive.toUTC().toJSDate()

            : null,

        displayStart,

        displayEnd,

        totalDays

    };

}


// ==============================================
// MONGODB DATE FILTER
// ==============================================

function buildDateFilter(

    dateRange,

    fieldName = "createdAt"

) {

    if (!dateRange) {

        throw new Error(

            "A reporting date range is required."

        );

    }

    if (

        typeof fieldName !== "string" ||

        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(fieldName)

    ) {

        throw new Error(

            "Invalid date field."

        );

    }

    const filter = {};

    if (dateRange.startDate) {

        filter.$gte =
            dateRange.startDate;

    }

    if (dateRange.endDateExclusive) {

        filter.$lt =
            dateRange.endDateExclusive;

    }

    if (Object.keys(filter).length === 0) {

        return {};

    }

    return {

        [fieldName]: filter

    };

}


// ==============================================
// REPORT DATE FORMATTING
// ==============================================

function formatReportDate(value) {

    if (!value) {

        return "N/A";

    }

    const date = DateTime.fromJSDate(

        new Date(value),

        {

            zone: REPORT_TIME_ZONE

        }

    );

    if (!date.isValid) {

        return "N/A";

    }

    return date.toFormat(

        "MMM dd, yyyy"

    );

}


// ==============================================
// GENERATE DAILY CHART LABELS
// ==============================================

function generateDateLabels(dateRange) {

    if (

        !dateRange.startDate ||

        !dateRange.endDateExclusive

    ) {

        return [];

    }

    let current = DateTime.fromJSDate(

        dateRange.startDate,

        {

            zone: REPORT_TIME_ZONE

        }

    ).startOf("day");


    const end = DateTime.fromJSDate(

        dateRange.endDateExclusive,

        {

            zone: REPORT_TIME_ZONE

        }

    );


    // Prevent extremely large daily chart datasets.

    if (end.diff(current, "days").days > 366) {

        throw new Error(

            "Daily charts support a maximum of 366 days."

        );

    }


    const labels = [];


    while (current < end) {

        labels.push({

            date: current.toISODate(),

            label: current.toFormat("MMM dd")

        });

        current =
            current.plus({ days: 1 });

    }

    return labels;

}


// ==============================================
// FINANCIAL SUMMARY CALCULATION
// ==============================================

function calculateFinancialSummary(data = {}) {

    const grossSales =
        roundMoney(data.grossSales ?? 0);

    const totalDiscounts =
        roundMoney(data.totalDiscounts ?? 0);

    const salesTax =
        roundMoney(data.salesTax ?? 0);

    const refundSubtotal =
        roundMoney(data.refundSubtotal ?? 0);

    const refundTax =
        roundMoney(data.refundTax ?? 0);

    const totalTransactions =
        Number(data.totalTransactions ?? 0);


    const monetaryValues = [

        grossSales,

        totalDiscounts,

        salesTax,

        refundSubtotal,

        refundTax

    ];


    if (monetaryValues.some(value => value < 0)) {

        throw new Error(

            "Financial summary inputs cannot be negative."

        );

    }


    if (totalDiscounts > grossSales) {

        throw new Error(

            "Discounts cannot exceed gross sales."

        );

    }


    if (

        !Number.isSafeInteger(totalTransactions) ||

        totalTransactions < 0

    ) {

        throw new Error(

            "Invalid transaction count."

        );

    }


    // Sales revenue after loyalty discounts.

    const salesAfterDiscounts = subtractMoney(

        grossSales,

        totalDiscounts

    );


    // Total customer payments before refunds.

    const totalSalesAmount = sumMoney([

        salesAfterDiscounts,

        salesTax

    ]);


    // Total refunds including refunded tax.

    const totalRefunds = sumMoney([

        refundSubtotal,

        refundTax

    ]);


    // Net sales excluding sales tax.

    const netSales = subtractMoney(

        salesAfterDiscounts,

        refundSubtotal

    );


    // Tax collected after tax refunds.

    const netTax = subtractMoney(

        salesTax,

        refundTax

    );


    // Net transaction amount including tax.

    const netTransactionAmount = sumMoney([

        netSales,

        netTax

    ]);


    // Average original sale transaction value.

    const averageTransactionValue =

        totalTransactions > 0

            ? roundMoney(

                totalSalesAmount /
                totalTransactions

            )

            : 0;


    return {

        grossSales,

        totalDiscounts,

        salesAfterDiscounts,

        salesTax,

        totalSalesAmount,

        refundSubtotal,

        refundTax,

        totalRefunds,

        netSales,

        netTax,

        netTransactionAmount,

        totalTransactions,

        averageTransactionValue

    };

}


// ==============================================
// MODULE EXPORTS
// ==============================================

module.exports = {

    REPORT_TIME_ZONE,

    REPORT_CURRENCY,

    REPORT_PERIODS,

    toCents,

    fromCents,

    roundMoney,

    sumMoney,

    subtractMoney,

    calculatePercentage,

    formatCurrency,

    parseReportDate,

    getDateRange,

    buildDateFilter,

    formatReportDate,

    generateDateLabels,

    calculateFinancialSummary

};
// ==============================================
// SALES AND REVENUE REPORTS
// ==============================================

// ==============================================
// REPORT DATABASE MODELS
// ==============================================

const Sale = require("../models/sale");

const Return = require("../models/return");

const Employee = require("../models/employee");

const Role = require("../models/role");


// ==============================================
// VALID SALE STATUSES
// ==============================================

const REPORT_SALE_STATUSES = [

    "completed",

    "partiallyReturned",

    "returned"

];


// ==============================================
// RETRIEVE SALES RECORDS
// ==============================================

async function getReportSales(dateRange) {

    return Sale.find({

        ...buildDateFilter(dateRange),

        status: {

            $in: REPORT_SALE_STATUSES

        }

    })

        .populate("cashier", "name email")

        .sort({ createdAt: 1 })

        .lean();

}


// ==============================================
// RETRIEVE RETURN RECORDS
// ==============================================

async function getReportReturns(dateRange) {

    return Return.find({

        ...buildDateFilter(dateRange),

        status: "completed"

    })

        .sort({ createdAt: 1 })

        .lean();

}


// ==============================================
// CALCULATE SALES SUMMARY
// ==============================================

function summarizeSalesRecords(sales, returns) {

    const grossSales = sumMoney(

        sales.map(sale => sale.subtotal ?? 0)

    );

    const totalDiscounts = sumMoney(

        sales.map(sale => sale.loyaltyDiscount ?? 0)

    );

    const salesTax = sumMoney(

        sales.map(sale => sale.tax ?? 0)

    );

    const refundSubtotal = sumMoney(

        returns.map(record => record.refundSubtotal ?? 0)

    );

    const refundTax = sumMoney(

        returns.map(record => record.refundTax ?? 0)

    );

    const totalItemsSold = sales.reduce(

        (total, sale) => {

            return total + sale.items.reduce(

                (quantity, item) =>
                    quantity + Number(item.quantity || 0),

                0

            );

        },

        0

    );

    const totalItemsReturned = returns.reduce(

        (total, record) => {

            return total + record.items.reduce(

                (quantity, item) =>
                    quantity + Number(item.quantity || 0),

                0

            );

        },

        0

    );

    const financialSummary = calculateFinancialSummary({

        grossSales,

        totalDiscounts,

        salesTax,

        refundSubtotal,

        refundTax,

        totalTransactions: sales.length

    });

    return {

        ...financialSummary,

        totalItemsSold,

        totalItemsReturned,

        netItemsSold:
            totalItemsSold - totalItemsReturned,

        totalReturnTransactions:
            returns.length,

        completedSales: sales.filter(

            sale => sale.status === "completed"

        ).length,

        partiallyReturnedSales: sales.filter(

            sale => sale.status === "partiallyReturned"

        ).length,

        fullyReturnedSales: sales.filter(

            sale => sale.status === "returned"

        ).length

    };

}


// ==============================================
// MAIN SALES SUMMARY
// ==============================================

async function getSalesSummary(dateRange) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizeSalesRecords(sales, returns);

}


// ==============================================
// PAYMENT METHOD SUMMARY
// ==============================================

function summarizePaymentMethods(sales, returns) {

    const methods = {

        cash: {

            method: "cash",

            label: "Cash",

            transactions: 0,

            salesAmount: 0,

            refundTransactions: 0,

            refundAmount: 0

        },

        card: {

            method: "card",

            label: "Card",

            transactions: 0,

            salesAmount: 0,

            refundTransactions: 0,

            refundAmount: 0

        }

    };

    for (const sale of sales) {

        const method = methods[sale.paymentMethod];

        if (!method) continue;

        method.transactions += 1;

        method.salesAmount = sumMoney([

            method.salesAmount,

            sale.total ?? 0

        ]);

    }

    for (const record of returns) {

        const method = methods[record.refundMethod];

        if (!method) continue;

        method.refundTransactions += 1;

        method.refundAmount = sumMoney([

            method.refundAmount,

            record.refundTotal ?? 0

        ]);

    }

    const totalPayments = sumMoney(

        Object.values(methods).map(

            method => method.salesAmount

        )

    );

    return Object.values(methods).map(method => ({

        ...method,

        netAmount: subtractMoney(

            method.salesAmount,

            method.refundAmount

        ),

        percentage: calculatePercentage(

            method.salesAmount,

            totalPayments

        )

    }));

}


async function getPaymentMethodSummary(dateRange) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizePaymentMethods(sales, returns);

}


// ==============================================
// PRODUCT SALES PERFORMANCE
// ==============================================

function summarizeProductPerformance(

    sales,

    returns,

    limit = 10

) {

    if (!Number.isSafeInteger(limit) || limit < 1) {

        throw new Error("Invalid product report limit.");

    }

    const products = new Map();

    function getProduct(item) {

        const key = String(

            item.product || item.sku

        );

        if (!products.has(key)) {

            products.set(key, {

                productId: item.product
                    ? String(item.product)
                    : null,

                sku: item.sku || "N/A",

                productName:
                    item.productName || "Unknown Product",

                quantitySold: 0,

                quantityReturned: 0,

                grossRevenue: 0,

                discounts: 0,

                refundAmount: 0

            });

        }

        return products.get(key);

    }

    // Process original sales.

    for (const sale of sales) {

        for (const item of sale.items) {

            const product = getProduct(item);

            product.quantitySold +=
                Number(item.quantity || 0);

            product.grossRevenue = sumMoney([

                product.grossRevenue,

                item.lineTotal ?? 0

            ]);

            product.discounts = sumMoney([

                product.discounts,

                item.discountAmount ?? 0

            ]);

        }

    }

    // Process returns recorded during the period.

    for (const record of returns) {

        for (const item of record.items) {

            const product = getProduct(item);

            product.quantityReturned +=
                Number(item.quantity || 0);

            product.refundAmount = sumMoney([

                product.refundAmount,

                item.refundSubtotal ?? 0

            ]);

        }

    }

    return Array.from(products.values())

        .map(product => {

            const revenueAfterDiscounts = subtractMoney(

                product.grossRevenue,

                product.discounts

            );

            return {

                ...product,

                revenueAfterDiscounts,

                netQuantity:

                    product.quantitySold -

                    product.quantityReturned,

                netRevenue: subtractMoney(

                    revenueAfterDiscounts,

                    product.refundAmount

                )

            };

        })

        .sort((a, b) =>

            b.quantitySold - a.quantitySold ||

            b.netRevenue - a.netRevenue ||

            a.productName.localeCompare(b.productName)

        )

        .slice(0, limit);

}


async function getBestSellingProducts(

    dateRange,

    limit = 10

) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizeProductPerformance(

        sales,

        returns,

        limit

    );

}


// ==============================================
// SALES TREND BUCKETS
// ==============================================

function createTrendBucket(date, label) {

    return {

        date,

        label,

        transactions: 0,

        grossSales: 0,

        discounts: 0,

        salesTax: 0,

        refundSubtotal: 0,

        refundTax: 0,

        returnTransactions: 0

    };

}


// ==============================================
// DAILY AND MONTHLY SALES TRENDS
// ==============================================

function summarizeSalesTrend(

    sales,

    returns,

    dateRange

) {

    const useMonthly =

        dateRange.period === "allTime" ||

        dateRange.totalDays > 366;

    const granularity = useMonthly

        ? "monthly"

        : "daily";

    const buckets = new Map();

    function getBucket(value) {

        const date = DateTime.fromJSDate(

            new Date(value),

            { zone: REPORT_TIME_ZONE }

        );

        if (!date.isValid) {

            throw new Error(

                "Invalid transaction date."

            );

        }

        const key = useMonthly

            ? date.toFormat("yyyy-MM")

            : date.toISODate();

        const label = useMonthly

            ? date.toFormat("MMM yyyy")

            : date.toFormat("MMM dd");

        if (!buckets.has(key)) {

            buckets.set(

                key,

                createTrendBucket(key, label)

            );

        }

        return buckets.get(key);

    }

    // Include dates without transactions.

    if (!useMonthly) {

        for (const entry of generateDateLabels(dateRange)) {

            buckets.set(

                entry.date,

                createTrendBucket(

                    entry.date,

                    entry.label

                )

            );

        }

    }

    // Aggregate original sales.

    for (const sale of sales) {

        const bucket = getBucket(sale.createdAt);

        bucket.transactions += 1;

        bucket.grossSales = sumMoney([

            bucket.grossSales,

            sale.subtotal ?? 0

        ]);

        bucket.discounts = sumMoney([

            bucket.discounts,

            sale.loyaltyDiscount ?? 0

        ]);

        bucket.salesTax = sumMoney([

            bucket.salesTax,

            sale.tax ?? 0

        ]);

    }

    // Aggregate refunds using their own transaction dates.

    for (const record of returns) {

        const bucket = getBucket(record.createdAt);

        bucket.returnTransactions += 1;

        bucket.refundSubtotal = sumMoney([

            bucket.refundSubtotal,

            record.refundSubtotal ?? 0

        ]);

        bucket.refundTax = sumMoney([

            bucket.refundTax,

            record.refundTax ?? 0

        ]);

    }

    const data = Array.from(buckets.values())

        .sort((a, b) => a.date.localeCompare(b.date))

        .map(bucket => {

            const summary = calculateFinancialSummary({

                grossSales: bucket.grossSales,

                totalDiscounts: bucket.discounts,

                salesTax: bucket.salesTax,

                refundSubtotal: bucket.refundSubtotal,

                refundTax: bucket.refundTax,

                totalTransactions: bucket.transactions

            });

            return {

                ...bucket,

                ...summary

            };

        });

    return {

        granularity,

        data

    };

}


async function getSalesTrend(dateRange) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizeSalesTrend(

        sales,

        returns,

        dateRange

    );

}


// ==============================================
// DETAILED SALES REPORT
// ==============================================

async function getSalesReport(dateRange) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    const summary = summarizeSalesRecords(

        sales,

        returns

    );

    const paymentMethods = summarizePaymentMethods(

        sales,

        returns

    );

    const bestSellingProducts = summarizeProductPerformance(

        sales,

        returns,

        10

    );

    const salesTrend = summarizeSalesTrend(

        sales,

        returns,

        dateRange

    );

    const transactions = sales

        .map(sale => ({

            id: String(sale._id),

            saleId: sale.saleId,

            date: sale.createdAt,

            cashier: sale.cashier?.name || "Unknown",

            customer: sale.customerName || "Guest",

            items: sale.items.reduce(

                (total, item) =>
                    total + Number(item.quantity || 0),

                0

            ),

            subtotal: roundMoney(sale.subtotal ?? 0),

            discount: roundMoney(sale.loyaltyDiscount ?? 0),

            tax: roundMoney(sale.tax ?? 0),

            total: roundMoney(sale.total ?? 0),

            paymentMethod: sale.paymentMethod,

            status: sale.status

        }))

        .reverse();

    return {

        dateRange,

        summary,

        paymentMethods,

        bestSellingProducts,

        salesTrend,

        transactions

    };

}


// ==============================================
// EXPORT SALES REPORT FUNCTIONS
// ==============================================

Object.assign(module.exports, {

    getReportSales,

    getReportReturns,

    getSalesSummary,

    getPaymentMethodSummary,

    getBestSellingProducts,

    getSalesTrend,

    getSalesReport

});
// ==============================================
// RETURNS AND REFUND REPORTS
// ==============================================


// ==============================================
// RETRIEVE DETAILED RETURN RECORDS
// ==============================================

async function getDetailedReturnRecords(dateRange) {

    return Return.find({

        ...buildDateFilter(dateRange),

        status: "completed"

    })

        .populate("processedBy", "name email")

        .sort({ createdAt: 1 })

        .lean();

}


// ==============================================
// RETURN FINANCIAL SUMMARY
// ==============================================

function summarizeReturnRecords(records) {

    let totalReturnedUnits = 0;

    let totalRestockedUnits = 0;

    let totalPointsReversed = 0;

    let totalPointsRestored = 0;


    for (const record of records) {

        totalPointsReversed += Number(

            record.loyaltyPointsReversed ?? 0

        );

        totalPointsRestored += Number(

            record.loyaltyPointsRestored ?? 0

        );


        for (const item of record.items) {

            totalReturnedUnits += Number(

                item.quantity ?? 0

            );

            totalRestockedUnits += Number(

                item.restockedQuantity ?? 0

            );

        }

    }


    const refundSubtotal = sumMoney(

        records.map(

            record => record.refundSubtotal ?? 0

        )

    );


    const refundTax = sumMoney(

        records.map(

            record => record.refundTax ?? 0

        )

    );


    const totalRefunds = sumMoney([

        refundSubtotal,

        refundTax

    ]);


    const totalReturnTransactions = records.length;


    const totalNonRestockedUnits =

        totalReturnedUnits -

        totalRestockedUnits;


    const averageRefund =

        totalReturnTransactions > 0

            ? roundMoney(

                totalRefunds /

                totalReturnTransactions

            )

            : 0;


    const restockingRate = calculatePercentage(

        totalRestockedUnits,

        totalReturnedUnits

    );


    const loyaltyDiscountReturned = sumMoney(

        records.map(

            record =>

                record.loyaltyDiscountReturned ?? 0

        )

    );


    return {

        totalReturnTransactions,

        refundSubtotal,

        refundTax,

        totalRefunds,

        averageRefund,

        totalReturnedUnits,

        totalRestockedUnits,

        totalNonRestockedUnits,

        restockingRate,

        loyaltyDiscountReturned,

        totalPointsReversed,

        totalPointsRestored,

        netLoyaltyAdjustment:

            totalPointsRestored -

            totalPointsReversed

    };

}


// ==============================================
// MAIN RETURN SUMMARY
// ==============================================

async function getReturnSummary(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeReturnRecords(records);

}


// ==============================================
// RETURN CONDITION ANALYSIS
// ==============================================

function summarizeReturnConditions(records) {

    const conditions = new Map();


    for (const condition of [

        "sellable",

        "damaged",

        "expired"

    ]) {

        conditions.set(condition, {

            condition,

            label:

                condition.charAt(0).toUpperCase() +

                condition.slice(1),

            returnedUnits: 0,

            restockedUnits: 0,

            nonRestockedUnits: 0,

            refundAmount: 0

        });

    }


    let totalUnits = 0;


    for (const record of records) {

        for (const item of record.items) {

            const key = item.condition || "unknown";


            if (!conditions.has(key)) {

                conditions.set(key, {

                    condition: key,

                    label: key,

                    returnedUnits: 0,

                    restockedUnits: 0,

                    nonRestockedUnits: 0,

                    refundAmount: 0

                });

            }


            const condition = conditions.get(key);


            const quantity = Number(

                item.quantity ?? 0

            );


            const restocked = Number(

                item.restockedQuantity ?? 0

            );


            condition.returnedUnits += quantity;

            condition.restockedUnits += restocked;

            condition.nonRestockedUnits +=

                quantity - restocked;


            condition.refundAmount = sumMoney([

                condition.refundAmount,

                item.refundTotal ?? 0

            ]);


            totalUnits += quantity;

        }

    }


    return Array.from(conditions.values())

        .map(condition => ({

            ...condition,

            percentage: calculatePercentage(

                condition.returnedUnits,

                totalUnits

            )

        }));

}


async function getReturnConditionSummary(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeReturnConditions(records);

}


// ==============================================
// RETURN REASON ANALYSIS
// ==============================================

function summarizeReturnReasons(records) {

    const reasons = new Map();


    for (const record of records) {

        for (const item of record.items) {

            const reason = String(

                item.reason || "Not specified"

            ).trim() || "Not specified";


            const key = reason

                .toLowerCase()

                .replace(/\s+/g, " ");


            if (!reasons.has(key)) {

                reasons.set(key, {

                    reason,

                    occurrences: 0,

                    returnedUnits: 0,

                    refundAmount: 0

                });

            }


            const entry = reasons.get(key);


            entry.occurrences += 1;


            entry.returnedUnits += Number(

                item.quantity ?? 0

            );


            entry.refundAmount = sumMoney([

                entry.refundAmount,

                item.refundTotal ?? 0

            ]);

        }

    }


    const results = Array.from(reasons.values());


    const totalUnits = results.reduce(

        (total, entry) =>

            total + entry.returnedUnits,

        0

    );


    return results

        .map(entry => ({

            ...entry,

            percentage: calculatePercentage(

                entry.returnedUnits,

                totalUnits

            )

        }))

        .sort((a, b) =>

            b.returnedUnits - a.returnedUnits ||

            a.reason.localeCompare(b.reason)

        );

}


async function getReturnReasonSummary(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeReturnReasons(records);

}


// ==============================================
// MOST FREQUENTLY RETURNED PRODUCTS
// ==============================================

function summarizeReturnedProducts(

    records,

    limit = 10

) {

    if (!Number.isSafeInteger(limit) || limit < 1) {

        throw new Error(

            "Invalid returned product report limit."

        );

    }


    const products = new Map();


    for (const record of records) {

        for (const item of record.items) {

            const key = String(

                item.product || item.sku

            );


            if (!products.has(key)) {

                products.set(key, {

                    productId: item.product

                        ? String(item.product)

                        : null,

                    sku: item.sku || "N/A",

                    productName:

                        item.productName ||

                        "Unknown Product",

                    returnedUnits: 0,

                    restockedUnits: 0,

                    nonRestockedUnits: 0,

                    sellableUnits: 0,

                    damagedUnits: 0,

                    expiredUnits: 0,

                    refundSubtotal: 0,

                    refundTax: 0,

                    totalRefunds: 0

                });

            }


            const product = products.get(key);


            const quantity = Number(

                item.quantity ?? 0

            );


            const restocked = Number(

                item.restockedQuantity ?? 0

            );


            product.returnedUnits += quantity;

            product.restockedUnits += restocked;

            product.nonRestockedUnits +=

                quantity - restocked;


            if (item.condition === "sellable") {

                product.sellableUnits += quantity;

            }


            if (item.condition === "damaged") {

                product.damagedUnits += quantity;

            }


            if (item.condition === "expired") {

                product.expiredUnits += quantity;

            }


            product.refundSubtotal = sumMoney([

                product.refundSubtotal,

                item.refundSubtotal ?? 0

            ]);


            product.refundTax = sumMoney([

                product.refundTax,

                item.refundTax ?? 0

            ]);


            product.totalRefunds = sumMoney([

                product.totalRefunds,

                item.refundTotal ?? 0

            ]);

        }

    }


    return Array.from(products.values())

        .sort((a, b) =>

            b.returnedUnits - a.returnedUnits ||

            b.totalRefunds - a.totalRefunds ||

            a.productName.localeCompare(b.productName)

        )

        .slice(0, limit);

}


async function getMostReturnedProducts(

    dateRange,

    limit = 10

) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeReturnedProducts(

        records,

        limit

    );

}


// ==============================================
// REFUND PAYMENT METHODS
// ==============================================

function summarizeRefundMethods(records) {

    const methods = new Map();


    for (const method of ["cash", "card"]) {

        methods.set(method, {

            method,

            label:

                method.charAt(0).toUpperCase() +

                method.slice(1),

            transactions: 0,

            refundAmount: 0

        });

    }


    for (const record of records) {

        const key = record.refundMethod || "unknown";


        if (!methods.has(key)) {

            methods.set(key, {

                method: key,

                label: key,

                transactions: 0,

                refundAmount: 0

            });

        }


        const method = methods.get(key);


        method.transactions += 1;


        method.refundAmount = sumMoney([

            method.refundAmount,

            record.refundTotal ?? 0

        ]);

    }


    const totalRefunds = sumMoney(

        Array.from(methods.values())

            .map(method => method.refundAmount)

    );


    return Array.from(methods.values())

        .map(method => ({

            ...method,

            percentage: calculatePercentage(

                method.refundAmount,

                totalRefunds

            )

        }));

}


async function getRefundMethodSummary(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeRefundMethods(records);

}


// ==============================================
// RETURN AND REFUND TRENDS
// ==============================================

function summarizeReturnTrend(records, dateRange) {

    const useMonthly =

        dateRange.period === "allTime" ||

        dateRange.totalDays > 366;


    const buckets = new Map();


    function createBucket(date, label) {

        return {

            date,

            label,

            transactions: 0,

            returnedUnits: 0,

            restockedUnits: 0,

            refundSubtotal: 0,

            refundTax: 0,

            totalRefunds: 0

        };

    }


    // Include days without return transactions.

    if (!useMonthly) {

        for (const entry of generateDateLabels(dateRange)) {

            buckets.set(

                entry.date,

                createBucket(

                    entry.date,

                    entry.label

                )

            );

        }

    }


    for (const record of records) {

        const date = DateTime.fromJSDate(

            new Date(record.createdAt),

            { zone: REPORT_TIME_ZONE }

        );


        if (!date.isValid) {

            throw new Error(

                "Invalid return transaction date."

            );

        }


        const key = useMonthly

            ? date.toFormat("yyyy-MM")

            : date.toISODate();


        const label = useMonthly

            ? date.toFormat("MMM yyyy")

            : date.toFormat("MMM dd");


        if (!buckets.has(key)) {

            buckets.set(

                key,

                createBucket(key, label)

            );

        }


        const bucket = buckets.get(key);


        bucket.transactions += 1;


        bucket.refundSubtotal = sumMoney([

            bucket.refundSubtotal,

            record.refundSubtotal ?? 0

        ]);


        bucket.refundTax = sumMoney([

            bucket.refundTax,

            record.refundTax ?? 0

        ]);


        bucket.totalRefunds = sumMoney([

            bucket.refundSubtotal,

            bucket.refundTax

        ]);


        for (const item of record.items) {

            bucket.returnedUnits += Number(

                item.quantity ?? 0

            );


            bucket.restockedUnits += Number(

                item.restockedQuantity ?? 0

            );

        }

    }


    return {

        granularity: useMonthly

            ? "monthly"

            : "daily",

        data: Array.from(buckets.values())

            .sort((a, b) =>

                a.date.localeCompare(b.date)

            )

    };

}


async function getReturnTrend(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );

    return summarizeReturnTrend(

        records,

        dateRange

    );

}


// ==============================================
// COMPLETE RETURNS AND REFUNDS REPORT
// ==============================================

async function getReturnReport(dateRange) {

    const records = await getDetailedReturnRecords(

        dateRange

    );


    const summary = summarizeReturnRecords(

        records

    );


    const conditions = summarizeReturnConditions(

        records

    );


    const reasons = summarizeReturnReasons(

        records

    );


    const mostReturnedProducts =

        summarizeReturnedProducts(records, 10);


    const refundMethods = summarizeRefundMethods(

        records

    );


    const returnTrend = summarizeReturnTrend(

        records,

        dateRange

    );


    const transactions = records.map(record => ({

        id: String(record._id),

        returnId: record.returnId,

        saleId: record.saleId,

        date: record.createdAt,

        processedBy:

            record.processedBy?.name || "Unknown",

        customer:

            record.customerName || "Guest",

        returnedUnits: record.items.reduce(

            (total, item) =>

                total + Number(item.quantity ?? 0),

            0

        ),

        restockedUnits: record.items.reduce(

            (total, item) =>

                total +

                Number(item.restockedQuantity ?? 0),

            0

        ),

        refundSubtotal: roundMoney(

            record.refundSubtotal ?? 0

        ),

        refundTax: roundMoney(

            record.refundTax ?? 0

        ),

        refundTotal: roundMoney(

            record.refundTotal ?? 0

        ),

        refundMethod: record.refundMethod,

        pointsReversed: Number(

            record.loyaltyPointsReversed ?? 0

        ),

        pointsRestored: Number(

            record.loyaltyPointsRestored ?? 0

        ),

        status: record.status

    })).reverse();


    return {

        dateRange,

        summary,

        conditions,

        reasons,

        mostReturnedProducts,

        refundMethods,

        returnTrend,

        transactions

    };

}


// ==============================================
// EXPORT RETURN REPORT FUNCTIONS
// ==============================================

Object.assign(module.exports, {

    getDetailedReturnRecords,

    getReturnSummary,

    getReturnConditionSummary,

    getReturnReasonSummary,

    getMostReturnedProducts,

    getRefundMethodSummary,

    getReturnTrend,

    getReturnReport

});
// ==============================================
// INVENTORY REPORTS AND ANALYTICS
// ==============================================

const Product = require("../models/product");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");


// ==============================================
// RETRIEVE CURRENT INVENTORY
// ==============================================

async function getReportInventory() {

    return Product.find({})

        .sort({ name: 1 })

        .lean();

}


// ==============================================
// RETRIEVE AVAILABLE STOCK BATCHES
// ==============================================

async function getReportStockBatches() {

    return StockBatch.find({

        quantity: { $gt: 0 }

    })

        .populate(
            "product",
            "name sku category price status"
        )

        .populate("receivedBy", "name")

        .sort({ expiryDate: 1 })

        .lean();

}


// ==============================================
// CURRENT INVENTORY SUMMARY
// ==============================================

function summarizeInventory(products) {

    const activeProducts = products.filter(

        product => product.status === "active"

    );

    const inactiveProducts = products.filter(

        product => product.status === "inactive"

    );

    const totalStock = activeProducts.reduce(

        (total, product) =>
            total + Number(product.quantity ?? 0),

        0

    );

    const lowStockProducts = activeProducts.filter(

        product =>
            product.quantity <= product.reorderThreshold

    );

    const outOfStockProducts = activeProducts.filter(

        product => product.quantity === 0

    );

    const inventoryRetailValue = sumMoney(

        activeProducts.map(product =>

            roundMoney(
                product.quantity * product.price
            )

        )

    );

    const inactiveStock = inactiveProducts.reduce(

        (total, product) =>
            total + Number(product.quantity ?? 0),

        0

    );

    return {

        totalProducts: products.length,

        activeProducts: activeProducts.length,

        inactiveProducts: inactiveProducts.length,

        totalStock,

        inactiveStock,

        allStock: totalStock + inactiveStock,

        lowStockProducts: lowStockProducts.length,

        outOfStockProducts: outOfStockProducts.length,

        healthyStockProducts:

            activeProducts.length -
            lowStockProducts.length,

        inventoryRetailValue,

        averageStockPerProduct:

            activeProducts.length > 0

                ? roundMoney(
                    totalStock / activeProducts.length
                )

                : 0

    };

}


async function getInventorySummary() {

    const products = await getReportInventory();

    return summarizeInventory(products);

}


// ==============================================
// INVENTORY CATEGORY ANALYSIS
// ==============================================

function summarizeInventoryCategories(products) {

    const categories = new Map();

    const activeProducts = products.filter(

        product => product.status === "active"

    );

    for (const product of activeProducts) {

        const key = product.category || "Uncategorized";

        if (!categories.has(key)) {

            categories.set(key, {

                category: key,

                products: 0,

                totalStock: 0,

                lowStockProducts: 0,

                outOfStockProducts: 0,

                retailValue: 0

            });

        }

        const category = categories.get(key);

        category.products += 1;

        category.totalStock += product.quantity;

        category.retailValue = sumMoney([

            category.retailValue,

            roundMoney(
                product.quantity * product.price
            )

        ]);

        if (

            product.quantity <= product.reorderThreshold

        ) {

            category.lowStockProducts += 1;

        }

        if (product.quantity === 0) {

            category.outOfStockProducts += 1;

        }

    }

    const results = Array.from(categories.values());

    const totalStock = results.reduce(

        (total, category) =>
            total + category.totalStock,

        0

    );

    return results

        .map(category => ({

            ...category,

            stockPercentage: calculatePercentage(

                category.totalStock,

                totalStock

            )

        }))

        .sort((a, b) =>

            b.totalStock - a.totalStock ||

            a.category.localeCompare(b.category)

        );

}


async function getInventoryCategorySummary() {

    const products = await getReportInventory();

    return summarizeInventoryCategories(products);

}


// ==============================================
// PRODUCT INVENTORY DETAILS
// ==============================================

function summarizeInventoryProducts(products) {

    return products.map(product => {

        let stockStatus = "inStock";

        if (product.status === "inactive") {

            stockStatus = "inactive";

        } else if (product.quantity === 0) {

            stockStatus = "outOfStock";

        } else if (

            product.quantity <= product.reorderThreshold

        ) {

            stockStatus = "lowStock";

        }

        return {

            id: String(product._id),

            sku: product.sku,

            productName: product.name,

            category: product.category,

            image: product.image || "",

            quantity: product.quantity,

            reorderThreshold: product.reorderThreshold,

            price: roundMoney(product.price),

            retailValue: roundMoney(

                product.quantity * product.price

            ),

            stockStatus,

            status: product.status

        };

    }).sort((a, b) =>

        b.quantity - a.quantity ||

        a.productName.localeCompare(b.productName)

    );

}


async function getInventoryProductDetails() {

    const products = await getReportInventory();

    return summarizeInventoryProducts(products);

}


// ==============================================
// LOW STOCK AND OUT OF STOCK REPORT
// ==============================================

async function getInventoryLowStockReport() {

    const products = await getReportInventory();

    return summarizeInventoryProducts(products)

        .filter(product =>

            product.stockStatus === "lowStock" ||

            product.stockStatus === "outOfStock"

        )

        .sort((a, b) =>

            a.quantity - b.quantity ||

            a.productName.localeCompare(b.productName)

        );

}


// ==============================================
// PRODUCT EXPIRY ANALYSIS
// ==============================================

function summarizeInventoryExpiry(

    batches,

    referenceDate = new Date()

) {

    // Expiry dates are stored as UTC calendar dates.
    // Compare against today's Toronto calendar date.

    const localToday = DateTime.fromJSDate(

        referenceDate,

        { zone: REPORT_TIME_ZONE }

    );

    if (!localToday.isValid) {

        throw new Error("Invalid expiry reference date.");

    }

    const today = DateTime.fromISO(

        localToday.toISODate(),

        { zone: "utc" }

    ).startOf("day");

    const upcomingLimit = today.plus({ days: 30 });

    const expiredBatches = [];

    const expiringSoonBatches = [];

    const futureBatches = [];

    const noExpiryBatches = [];

    const invalidExpiryBatches = [];


    for (const batch of batches) {

        const product = batch.product;

        const entry = {

            id: String(batch._id),

            batchId: batch.batchId,

            productId: product?._id

                ? String(product._id)

                : null,

            productName:

                product?.name || "Unknown Product",

            sku: product?.sku || "N/A",

            productStatus: product?.status || "unknown",

            quantity: batch.quantity,

            expiryDate: null,

            daysUntilExpiry: null,

            receivedDate: batch.receivedDate,

            receivedBy:

                batch.receivedBy?.name || "Unknown",

            retailValue: roundMoney(

                batch.quantity * (product?.price ?? 0)

            )

        };

        if (!batch.expiryDate) {

            noExpiryBatches.push({

                ...entry,

                expiryStatus: "noExpiry"

            });

            continue;

        }

        const expiry = DateTime.fromJSDate(

            new Date(batch.expiryDate),

            { zone: "utc" }

        ).startOf("day");

        if (!expiry.isValid) {

            invalidExpiryBatches.push({

                ...entry,

                expiryStatus: "invalid"

            });

            continue;

        }

        entry.expiryDate = expiry.toISODate();

        entry.daysUntilExpiry = Math.round(

            expiry.diff(today, "days").days

        );

        if (expiry < today) {

            expiredBatches.push({

                ...entry,

                expiryStatus: "expired"

            });

        } else if (expiry <= upcomingLimit) {

            expiringSoonBatches.push({

                ...entry,

                expiryStatus: "expiringSoon"

            });

        } else {

            futureBatches.push({

                ...entry,

                expiryStatus: "valid"

            });

        }

    }

    const countUnits = entries => entries.reduce(

        (total, entry) => total + entry.quantity,

        0

    );

    const calculateValue = entries => sumMoney(

        entries.map(entry => entry.retailValue)

    );

    return {

        asOfDate: today.toISODate(),

        upcomingUntil: upcomingLimit.toISODate(),

        summary: {

            totalBatches: batches.length,

            totalBatchUnits: countUnits(batches),

            expiredBatches: expiredBatches.length,

            expiredUnits: countUnits(expiredBatches),

            expiredRetailValue:

                calculateValue(expiredBatches),

            expiringSoonBatches:

                expiringSoonBatches.length,

            expiringSoonUnits:

                countUnits(expiringSoonBatches),

            expiringSoonRetailValue:

                calculateValue(expiringSoonBatches),

            futureBatches: futureBatches.length,

            futureUnits: countUnits(futureBatches),

            noExpiryBatches: noExpiryBatches.length,

            noExpiryUnits: countUnits(noExpiryBatches),

            invalidExpiryBatches:

                invalidExpiryBatches.length,

            invalidExpiryUnits:

                countUnits(invalidExpiryBatches)

        },

        expiredBatches,

        expiringSoonBatches,

        futureBatches,

        noExpiryBatches,

        invalidExpiryBatches

    };

}


async function getInventoryExpiryReport() {

    const batches = await getReportStockBatches();

    return summarizeInventoryExpiry(batches);

}


// ==============================================
// STOCK MOVEMENT HISTORY
// ==============================================

async function getReportStockMovements(dateRange) {

    return StockMovement.find({

        ...buildDateFilter(dateRange)

    })

        .populate("product", "name sku category")

        .populate("performedBy", "name")

        .sort({ createdAt: -1 })

        .lean();

}


// ==============================================
// STOCK MOVEMENT SUMMARY
// ==============================================

function summarizeStockMovements(movements) {

    const types = new Map();

    for (const type of [

        "RECEIVE",

        "SALE",

        "RETURN",

        "ADJUSTMENT",

        "DAMAGED",

        "EXPIRED"

    ]) {

        types.set(type, {

            movementType: type,

            transactions: 0,

            unitsIn: 0,

            unitsOut: 0,

            netChange: 0

        });

    }

    let totalUnitsIn = 0;

    let totalUnitsOut = 0;

    let zeroQuantityMovements = 0;


    for (const movement of movements) {

        const type = movement.movementType;

        if (!types.has(type)) {

            types.set(type, {

                movementType: type,

                transactions: 0,

                unitsIn: 0,

                unitsOut: 0,

                netChange: 0

            });

        }

        const entry = types.get(type);

        const delta = Number(movement.quantityDelta ?? 0);

        entry.transactions += 1;

        entry.netChange += delta;

        if (delta > 0) {

            entry.unitsIn += delta;

            totalUnitsIn += delta;

        } else if (delta < 0) {

            entry.unitsOut += Math.abs(delta);

            totalUnitsOut += Math.abs(delta);

        } else {

            zeroQuantityMovements += 1;

        }

    }

    return {

        totalMovements: movements.length,

        totalUnitsIn,

        totalUnitsOut,

        netStockChange:

            totalUnitsIn - totalUnitsOut,

        zeroQuantityMovements,

        byType: Array.from(types.values())

    };

}


async function getStockMovementSummary(dateRange) {

    const movements = await getReportStockMovements(

        dateRange

    );

    return summarizeStockMovements(movements);

}


// ==============================================
// PRODUCT AND BATCH CONSISTENCY CHECK
// ==============================================

function checkInventoryConsistency(products, batches) {

    const batchTotals = new Map();

    const orphanBatches = [];

    for (const batch of batches) {

        if (!batch.product?._id) {

            orphanBatches.push({

                batchId: batch.batchId,

                quantity: batch.quantity

            });

            continue;

        }

        const key = String(batch.product._id);

        batchTotals.set(

            key,

            (batchTotals.get(key) || 0) +

            Number(batch.quantity ?? 0)

        );

    }

    const results = products.map(product => {

        const productQuantity = product.quantity;

        const batchQuantity =

            batchTotals.get(String(product._id)) || 0;

        return {

            productId: String(product._id),

            sku: product.sku,

            productName: product.name,

            productQuantity,

            batchQuantity,

            difference:

                productQuantity - batchQuantity,

            consistent:

                productQuantity === batchQuantity

        };

    });

    const discrepancies = results.filter(

        result => !result.consistent

    );

    return {

        totalProductsChecked: results.length,

        consistentProducts:

            results.length - discrepancies.length,

        inconsistentProducts: discrepancies.length,

        orphanBatches,

        isConsistent:

            discrepancies.length === 0 &&

            orphanBatches.length === 0,

        discrepancies,

        results

    };

}


async function getInventoryConsistencyReport() {

    const [products, batches] = await Promise.all([

        getReportInventory(),

        getReportStockBatches()

    ]);

    return checkInventoryConsistency(products, batches);

}


// ==============================================
// COMPLETE INVENTORY REPORT
// ==============================================

async function getInventoryReport(dateRange) {

    const [products, batches, movements] =

        await Promise.all([

            getReportInventory(),

            getReportStockBatches(),

            getReportStockMovements(dateRange)

        ]);

    const productDetails =

        summarizeInventoryProducts(products);

    const lowStockProducts = productDetails.filter(

        product =>

            product.stockStatus === "lowStock" ||

            product.stockStatus === "outOfStock"

    );

    const movementHistory = movements.map(movement => ({

        id: String(movement._id),

        date: movement.createdAt,

        productName:

            movement.product?.name || "Unknown Product",

        sku: movement.product?.sku || "N/A",

        movementType: movement.movementType,

        quantityDelta: movement.quantityDelta,

        previousQuantity: movement.previousQuantity,

        newQuantity: movement.newQuantity,

        reason: movement.reason,

        performedBy:

            movement.performedBy?.name || "Unknown",

        referenceId: movement.referenceId || ""

    }));

    return {

        dateRange,

        generatedAt: new Date(),

        summary: summarizeInventory(products),

        categories:

            summarizeInventoryCategories(products),

        products: productDetails,

        lowStockProducts,

        expiry: summarizeInventoryExpiry(batches),

        movements: summarizeStockMovements(movements),

        movementHistory,

        consistency:

            checkInventoryConsistency(products, batches)

    };

}


// ==============================================
// EXPORT INVENTORY REPORT FUNCTIONS
// ==============================================

Object.assign(module.exports, {

    getReportInventory,

    getReportStockBatches,

    getInventorySummary,

    getInventoryCategorySummary,

    getInventoryProductDetails,

    getInventoryLowStockReport,

    getInventoryExpiryReport,

    getReportStockMovements,

    getStockMovementSummary,

    getInventoryConsistencyReport,

    getInventoryReport

});

// ==============================================
// SUPPLIER AND PURCHASE REPORTS
// ==============================================

const Supplier = require("../models/supplier");
const PurchaseOrder = require("../models/purchaseOrder");

const PURCHASE_REPORT_STATUSES = [

    "draft",
    "approved",
    "ordered",
    "partiallyReceived",
    "received",
    "cancelled"

];

const OPEN_PURCHASE_STATUSES = [

    "draft",
    "approved",
    "ordered",
    "partiallyReceived"

];


// ==============================================
// RETRIEVE SUPPLIERS
// ==============================================

async function getReportSuppliers() {

    return Supplier.find({})

        .populate("products", "name sku status")

        .sort({ name: 1 })

        .lean();

}


// ==============================================
// RETRIEVE PURCHASE ORDERS
// ==============================================

async function getReportPurchaseOrders(dateRange) {

    return PurchaseOrder.find({

        ...buildDateFilter(dateRange)

    })

        .populate("supplier", "name supplierId status")

        .populate("createdBy", "name")

        .populate("approvedBy", "name")

        .sort({ createdAt: -1 })

        .lean();

}


// ==============================================
// PURCHASE QUANTITY CALCULATIONS
// ==============================================

function calculatePurchaseQuantities(order) {

    const orderedUnits = order.items.reduce(

        (total, item) =>

            total + Number(item.orderedQuantity ?? 0),

        0

    );

    const receivedUnits = order.items.reduce(

        (total, item) =>

            total + Number(item.receivedQuantity ?? 0),

        0

    );

    return {

        orderedUnits,

        receivedUnits,

        outstandingUnits:

            orderedUnits - receivedUnits

    };

}


// ==============================================
// EXPECTED DELIVERY DATE
// ==============================================

function getPurchaseExpectedDate(order) {

    if (!order.expectedDeliveryDate) {

        return null;

    }

    const date = DateTime.fromJSDate(

        new Date(order.expectedDeliveryDate),

        { zone: "utc" }

    );

    return date.isValid

        ? date.toISODate()

        : null;

}


// ==============================================
// CHECK OVERDUE PURCHASE ORDERS
// ==============================================

function isPurchaseOrderOverdue(

    order,

    referenceDate = new Date()

) {

    if (![

        "ordered",

        "partiallyReceived"

    ].includes(order.status)) {

        return false;

    }

    const expectedDate =

        getPurchaseExpectedDate(order);

    if (!expectedDate) {

        return false;

    }

    const today = DateTime.fromJSDate(

        referenceDate,

        { zone: REPORT_TIME_ZONE }

    ).toISODate();

    return expectedDate < today;

}


// ==============================================
// DELIVERY PERFORMANCE
// ==============================================

function summarizePurchaseDelivery(

    orders,

    referenceDate = new Date()

) {

    let onTimeDeliveries = 0;

    let lateDeliveries = 0;

    let unmeasurableDeliveries = 0;

    const completedOrders = orders.filter(

        order => order.status === "received"

    );

    for (const order of completedOrders) {

        const expectedDate =

            getPurchaseExpectedDate(order);

        if (!expectedDate || !order.receivedAt) {

            unmeasurableDeliveries += 1;

            continue;

        }

        const receivedDate = DateTime.fromJSDate(

            new Date(order.receivedAt),

            { zone: REPORT_TIME_ZONE }

        );

        if (!receivedDate.isValid) {

            unmeasurableDeliveries += 1;

            continue;

        }

        if (receivedDate.toISODate() <= expectedDate) {

            onTimeDeliveries += 1;

        } else {

            lateDeliveries += 1;

        }

    }

    const measuredDeliveries =

        onTimeDeliveries + lateDeliveries;

    return {

        completedDeliveries:

            completedOrders.length,

        measuredDeliveries,

        onTimeDeliveries,

        lateDeliveries,

        unmeasurableDeliveries,

        overdueOrders: orders.filter(

            order => isPurchaseOrderOverdue(

                order,

                referenceDate

            )

        ).length,

        onTimeDeliveryRate:

            measuredDeliveries > 0

                ? calculatePercentage(

                    onTimeDeliveries,

                    measuredDeliveries

                )

                : null

    };

}


// ==============================================
// SUPPLIER DIRECTORY SUMMARY
// ==============================================

function summarizeReportSuppliers(suppliers) {

    const activeSuppliers = suppliers.filter(

        supplier => supplier.status === "active"

    );

    const inactiveSuppliers = suppliers.filter(

        supplier => supplier.status === "inactive"

    );

    const suppliedProducts = new Set();

    for (const supplier of activeSuppliers) {

        for (const product of supplier.products || []) {

            if (product?.status === "active") {

                suppliedProducts.add(

                    String(product._id)

                );

            }

        }

    }

    return {

        totalSuppliers: suppliers.length,

        activeSuppliers: activeSuppliers.length,

        inactiveSuppliers: inactiveSuppliers.length,

        suppliedProducts: suppliedProducts.size,

        averageLeadTimeDays:

            activeSuppliers.length > 0

                ? roundMoney(

                    activeSuppliers.reduce(

                        (total, supplier) =>

                            total +

                            Number(

                                supplier.leadTimeDays ?? 0

                            ),

                        0

                    ) / activeSuppliers.length

                )

                : 0

    };

}


async function getSupplierReportSummary() {

    const suppliers = await getReportSuppliers();

    return summarizeReportSuppliers(suppliers);

}


// ==============================================
// PURCHASE ORDER FINANCIAL SUMMARY
// ==============================================

function summarizePurchaseOrders(orders) {

    const validOrders = orders.filter(

        order => order.status !== "cancelled"

    );

    const receivedOrders = orders.filter(

        order => order.status === "received"

    );

    const openOrders = orders.filter(

        order => OPEN_PURCHASE_STATUSES.includes(

            order.status

        )

    );

    let totalOrderedUnits = 0;

    let totalReceivedUnits = 0;

    let receivedMerchandiseValue = 0;

    for (const order of validOrders) {

        const quantities =

            calculatePurchaseQuantities(order);

        totalOrderedUnits += quantities.orderedUnits;

        totalReceivedUnits += quantities.receivedUnits;

        for (const item of order.items) {

            receivedMerchandiseValue = sumMoney([

                receivedMerchandiseValue,

                roundMoney(

                    item.receivedQuantity *

                    item.unitCost

                )

            ]);

        }

    }

    const completedPurchaseCost = sumMoney(

        receivedOrders.map(

            order => order.totalCost ?? 0

        )

    );

    const totalPurchaseOrderValue = sumMoney(

        validOrders.map(

            order => order.totalCost ?? 0

        )

    );

    const openOrderValue = sumMoney(

        openOrders.map(

            order => order.totalCost ?? 0

        )

    );

    const totalOutstandingUnits =

        totalOrderedUnits - totalReceivedUnits;

    return {

        totalOrders: orders.length,

        draftOrders: orders.filter(

            order => order.status === "draft"

        ).length,

        approvedOrders: orders.filter(

            order => order.status === "approved"

        ).length,

        orderedOrders: orders.filter(

            order => order.status === "ordered"

        ).length,

        partiallyReceivedOrders: orders.filter(

            order => order.status === "partiallyReceived"

        ).length,

        receivedOrders: receivedOrders.length,

        cancelledOrders: orders.filter(

            order => order.status === "cancelled"

        ).length,

        openOrders: openOrders.length,

        overdueOrders: orders.filter(

            order => isPurchaseOrderOverdue(order)

        ).length,

        totalOrderedUnits,

        totalReceivedUnits,

        totalOutstandingUnits,

        totalPurchaseOrderValue,

        completedPurchaseCost,

        openOrderValue,

        receivedMerchandiseValue,

        completedOrderTax: sumMoney(

            receivedOrders.map(

                order => order.tax ?? 0

            )

        ),

        completedShippingCost: sumMoney(

            receivedOrders.map(

                order => order.shippingCost ?? 0

            )

        ),

        averageCompletedOrderCost:

            receivedOrders.length > 0

                ? roundMoney(

                    completedPurchaseCost /

                    receivedOrders.length

                )

                : 0,

        fulfillmentRate: calculatePercentage(

            totalReceivedUnits,

            totalOrderedUnits

        )

    };

}


async function getPurchaseReportSummary(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchaseOrders(orders);

}


// ==============================================
// PURCHASE ORDER STATUS DISTRIBUTION
// ==============================================

function summarizePurchaseStatuses(orders) {

    const labels = {

        draft: "Draft",

        approved: "Approved",

        ordered: "Ordered",

        partiallyReceived: "Partially Received",

        received: "Received",

        cancelled: "Cancelled"

    };

    return PURCHASE_REPORT_STATUSES.map(status => {

        const matchingOrders = orders.filter(

            order => order.status === status

        );

        return {

            status,

            label: labels[status],

            orders: matchingOrders.length,

            orderValue: sumMoney(

                matchingOrders.map(

                    order => order.totalCost ?? 0

                )

            ),

            percentage: calculatePercentage(

                matchingOrders.length,

                orders.length

            )

        };

    });

}


async function getPurchaseStatusSummary(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchaseStatuses(orders);

}


// ==============================================
// SUPPLIER PERFORMANCE ANALYSIS
// ==============================================

function summarizeSupplierPerformance(

    suppliers,

    orders

) {

    return suppliers.map(supplier => {

        const supplierOrders = orders.filter(

            order =>

                String(order.supplier?._id) ===

                String(supplier._id)

        );

        const summary =

            summarizePurchaseOrders(supplierOrders);

        const delivery =

            summarizePurchaseDelivery(supplierOrders);

        return {

            id: String(supplier._id),

            supplierId: supplier.supplierId,

            supplierName: supplier.name,

            status: supplier.status,

            leadTimeDays: supplier.leadTimeDays,

            paymentTerms: supplier.paymentTerms,

            suppliedProducts:

                (supplier.products || []).length,

            totalOrders: summary.totalOrders,

            completedOrders: summary.receivedOrders,

            openOrders: summary.openOrders,

            cancelledOrders: summary.cancelledOrders,

            overdueOrders: summary.overdueOrders,

            orderedUnits: summary.totalOrderedUnits,

            receivedUnits: summary.totalReceivedUnits,

            outstandingUnits:

                summary.totalOutstandingUnits,

            completedPurchaseCost:

                summary.completedPurchaseCost,

            openOrderValue: summary.openOrderValue,

            fulfillmentRate:

                summary.totalOrderedUnits > 0

                    ? summary.fulfillmentRate

                    : null,

            onTimeDeliveries:

                delivery.onTimeDeliveries,

            lateDeliveries:

                delivery.lateDeliveries,

            onTimeDeliveryRate:

                delivery.onTimeDeliveryRate

        };

    }).sort((a, b) =>

        b.completedPurchaseCost -

        a.completedPurchaseCost ||

        a.supplierName.localeCompare(b.supplierName)

    );

}


async function getSupplierPerformanceReport(dateRange) {

    const [suppliers, orders] = await Promise.all([

        getReportSuppliers(),

        getReportPurchaseOrders(dateRange)

    ]);

    return summarizeSupplierPerformance(

        suppliers,

        orders

    );

}


// ==============================================
// PURCHASED PRODUCT ANALYSIS
// ==============================================

function summarizePurchasedProducts(orders) {

    const products = new Map();

    for (const order of orders) {

        if (order.status === "cancelled") {

            continue;

        }

        for (const item of order.items) {

            const key = String(

                item.product || item.sku

            );

            if (!products.has(key)) {

                products.set(key, {

                    productId: item.product

                        ? String(item.product)

                        : null,

                    sku: item.sku,

                    productName: item.productName,

                    orderedUnits: 0,

                    receivedUnits: 0,

                    outstandingUnits: 0,

                    orderedMerchandiseValue: 0,

                    receivedMerchandiseValue: 0

                });

            }

            const product = products.get(key);

            product.orderedUnits +=

                item.orderedQuantity;

            product.receivedUnits +=

                item.receivedQuantity;

            product.outstandingUnits +=

                item.orderedQuantity -

                item.receivedQuantity;

            product.orderedMerchandiseValue =

                sumMoney([

                    product.orderedMerchandiseValue,

                    roundMoney(

                        item.orderedQuantity *

                        item.unitCost

                    )

                ]);

            product.receivedMerchandiseValue =

                sumMoney([

                    product.receivedMerchandiseValue,

                    roundMoney(

                        item.receivedQuantity *

                        item.unitCost

                    )

                ]);

        }

    }

    return Array.from(products.values())

        .map(product => ({

            ...product,

            averageReceivedUnitCost:

                product.receivedUnits > 0

                    ? roundMoney(

                        product.receivedMerchandiseValue /

                        product.receivedUnits

                    )

                    : null,

            fulfillmentRate: calculatePercentage(

                product.receivedUnits,

                product.orderedUnits

            )

        }))

        .sort((a, b) =>

            b.receivedUnits - a.receivedUnits ||

            a.productName.localeCompare(b.productName)

        );

}


async function getPurchasedProductReport(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchasedProducts(orders);

}


// ==============================================
// PURCHASE ORDER TRANSACTION HISTORY
// ==============================================

function summarizePurchaseTransactions(orders) {

    return orders.map(order => {

        const quantities =

            calculatePurchaseQuantities(order);

        return {

            id: String(order._id),

            purchaseOrderId: order.purchaseOrderId,

            supplierName:

                order.supplierName ||

                order.supplier?.name ||

                "Unknown Supplier",

            date: order.createdAt,

            expectedDeliveryDate:

                getPurchaseExpectedDate(order),

            receivedAt: order.receivedAt || null,

            createdBy:

                order.createdBy?.name || "Unknown",

            approvedBy:

                order.approvedBy?.name || "N/A",

            orderedUnits: quantities.orderedUnits,

            receivedUnits: quantities.receivedUnits,

            outstandingUnits:

                order.status === "cancelled"

                    ? 0

                    : quantities.outstandingUnits,

            subtotal: roundMoney(order.subtotal ?? 0),

            tax: roundMoney(order.tax ?? 0),

            shippingCost:

                roundMoney(order.shippingCost ?? 0),

            totalCost:

                roundMoney(order.totalCost ?? 0),

            status: order.status,

            overdue: isPurchaseOrderOverdue(order)

        };

    });

}


// ==============================================
// OVERDUE PURCHASE ORDER REPORT
// ==============================================

async function getOverduePurchaseReport(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchaseTransactions(

        orders.filter(

            order => isPurchaseOrderOverdue(order)

        )

    );

}


// ==============================================
// PURCHASE ORDER TRENDS
// ==============================================

function summarizePurchaseTrend(orders, dateRange) {

    const useMonthly =

        dateRange.period === "allTime" ||

        dateRange.totalDays > 366;

    const buckets = new Map();

    function createBucket(date, label) {

        return {

            date,

            label,

            totalOrders: 0,

            completedOrders: 0,

            cancelledOrders: 0,

            orderedUnits: 0,

            receivedUnits: 0,

            orderValue: 0,

            completedPurchaseCost: 0

        };

    }

    if (!useMonthly) {

        for (const entry of generateDateLabels(dateRange)) {

            buckets.set(

                entry.date,

                createBucket(entry.date, entry.label)

            );

        }

    }

    for (const order of orders) {

        const date = DateTime.fromJSDate(

            new Date(order.createdAt),

            { zone: REPORT_TIME_ZONE }

        );

        if (!date.isValid) {

            throw new Error(

                "Invalid purchase order date."

            );

        }

        const key = useMonthly

            ? date.toFormat("yyyy-MM")

            : date.toISODate();

        const label = useMonthly

            ? date.toFormat("MMM yyyy")

            : date.toFormat("MMM dd");

        if (!buckets.has(key)) {

            buckets.set(

                key,

                createBucket(key, label)

            );

        }

        const bucket = buckets.get(key);

        bucket.totalOrders += 1;

        if (order.status === "cancelled") {

            bucket.cancelledOrders += 1;

            continue;

        }

        const quantities =

            calculatePurchaseQuantities(order);

        bucket.orderedUnits +=

            quantities.orderedUnits;

        bucket.receivedUnits +=

            quantities.receivedUnits;

        bucket.orderValue = sumMoney([

            bucket.orderValue,

            order.totalCost ?? 0

        ]);

        if (order.status === "received") {

            bucket.completedOrders += 1;

            bucket.completedPurchaseCost = sumMoney([

                bucket.completedPurchaseCost,

                order.totalCost ?? 0

            ]);

        }

    }

    return {

        granularity: useMonthly

            ? "monthly"

            : "daily",

        data: Array.from(buckets.values())

            .sort((a, b) =>

                a.date.localeCompare(b.date)

            )

    };

}


async function getPurchaseTrend(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchaseTrend(

        orders,

        dateRange

    );

}


// ==============================================
// DELIVERY PERFORMANCE REPORT
// ==============================================

async function getPurchaseDeliveryReport(dateRange) {

    const orders = await getReportPurchaseOrders(

        dateRange

    );

    return summarizePurchaseDelivery(orders);

}


// ==============================================
// COMPLETE SUPPLIER AND PURCHASE REPORT
// ==============================================

async function getPurchaseReport(dateRange) {

    const [suppliers, orders] = await Promise.all([

        getReportSuppliers(),

        getReportPurchaseOrders(dateRange)

    ]);

    return {

        dateRange,

        generatedAt: new Date(),

        supplierSummary:

            summarizeReportSuppliers(suppliers),

        summary:

            summarizePurchaseOrders(orders),

        statuses:

            summarizePurchaseStatuses(orders),

        supplierPerformance:

            summarizeSupplierPerformance(

                suppliers,

                orders

            ),

        purchasedProducts:

            summarizePurchasedProducts(orders),

        delivery:

            summarizePurchaseDelivery(orders),

        overdueOrders:

            summarizePurchaseTransactions(

                orders.filter(

                    order => isPurchaseOrderOverdue(order)

                )

            ),

        purchaseTrend:

            summarizePurchaseTrend(

                orders,

                dateRange

            ),

        transactions:

            summarizePurchaseTransactions(orders)

    };

}


// ==============================================
// EXPORT PURCHASE REPORT FUNCTIONS
// ==============================================

Object.assign(module.exports, {

    getReportSuppliers,

    getReportPurchaseOrders,

    getSupplierReportSummary,

    getPurchaseReportSummary,

    getPurchaseStatusSummary,

    getSupplierPerformanceReport,

    getPurchasedProductReport,

    getOverduePurchaseReport,

    getPurchaseTrend,

    getPurchaseDeliveryReport,

    getPurchaseReport

});
// ==============================================
// CUSTOMER AND LOYALTY REPORTS
// ==============================================

const Customer = require("../models/customer");
const LoyaltyTransaction = require("../models/loyaltyTransaction");

const REPORT_REWARD_POINTS = 100;
const REPORT_REWARD_VALUE = 5;

const REPORT_LOYALTY_TYPES = [

    "EARN",
    "REDEEM",
    "RETURN_REVERSAL",
    "REDEMPTION_RESTORE",
    "ADJUSTMENT"

];


// ==============================================
// CALCULATE AVAILABLE CUSTOMER REWARDS
// ==============================================

function calculateCustomerRewardValue(points) {

    const availablePoints = Math.max(

        0,

        Number(points ?? 0)

    );

    return roundMoney(

        Math.floor(

            availablePoints / REPORT_REWARD_POINTS

        ) * REPORT_REWARD_VALUE

    );

}


// ==============================================
// RETRIEVE CUSTOMER RECORDS
// ==============================================

async function getReportCustomers() {

    return Customer.find({})

        .populate("registeredBy", "name")

        .sort({ name: 1 })

        .lean();

}


// ==============================================
// RETRIEVE LOYALTY TRANSACTIONS
// ==============================================

async function getReportLoyaltyTransactions(dateRange) {

    return LoyaltyTransaction.find({

        ...buildDateFilter(dateRange)

    })

        .populate("customer", "name customerId status")

        .populate("performedBy", "name")

        .populate("sale", "saleId")

        .populate("returnRecord", "returnId")

        .sort({ createdAt: 1, _id: 1 })

        .lean();

}


// ==============================================
// CUSTOMER DIRECTORY SUMMARY
// ==============================================

function summarizeReportCustomers(customers, dateRange) {

    const activeCustomers = customers.filter(

        customer => customer.status === "active"

    );

    const inactiveCustomers = customers.filter(

        customer => customer.status === "inactive"

    );

    const newCustomers = customers.filter(customer => {

        const date = new Date(customer.createdAt);

        if (

            dateRange.startDate &&

            date < dateRange.startDate

        ) {

            return false;

        }

        if (

            dateRange.endDateExclusive &&

            date >= dateRange.endDateExclusive

        ) {

            return false;

        }

        return true;

    });

    const totalLifetimePoints = customers.reduce(

        (total, customer) =>

            total + Number(customer.lifetimePoints ?? 0),

        0

    );

    const totalLoyaltyPoints = customers.reduce(

        (total, customer) =>

            total + Number(customer.loyaltyPoints ?? 0),

        0

    );

    const positiveLoyaltyPoints = customers.reduce(

        (total, customer) =>

            total + Math.max(

                0,

                Number(customer.loyaltyPoints ?? 0)

            ),

        0

    );

    const loyaltyPointDebt = customers.reduce(

        (total, customer) =>

            total + Math.max(

                0,

                -Number(customer.loyaltyPoints ?? 0)

            ),

        0

    );

    const totalAvailableRewards = sumMoney(

        activeCustomers.map(customer =>

            calculateCustomerRewardValue(

                customer.loyaltyPoints

            )

        )

    );

    const totalCustomerSpending = sumMoney(

        customers.map(

            customer => customer.totalSpent ?? 0

        )

    );

    const totalCustomerPurchases = customers.reduce(

        (total, customer) =>

            total + Number(customer.totalPurchases ?? 0),

        0

    );

    return {

        totalCustomers: customers.length,

        activeCustomers: activeCustomers.length,

        inactiveCustomers: inactiveCustomers.length,

        newCustomers: newCustomers.length,

        customersWithPurchases: customers.filter(

            customer => customer.totalPurchases > 0

        ).length,

        customersWithRewards: activeCustomers.filter(

            customer =>

                customer.loyaltyPoints >= REPORT_REWARD_POINTS

        ).length,

        customersWithNegativeBalance: customers.filter(

            customer => customer.loyaltyPoints < 0

        ).length,

        totalLifetimePoints,

        totalLoyaltyPoints,

        positiveLoyaltyPoints,

        loyaltyPointDebt,

        totalAvailableRewards,

        totalCustomerSpending,

        totalCustomerPurchases,

        averageCustomerSpending:

            customers.length > 0

                ? roundMoney(

                    totalCustomerSpending / customers.length

                )

                : 0

    };

}


async function getCustomerReportSummary(dateRange) {

    const customers = await getReportCustomers();

    return summarizeReportCustomers(

        customers,

        dateRange

    );

}


// ==============================================
// MEMBER AND GUEST SALES
// ==============================================

function summarizeCustomerSales(sales, returns) {

    const groups = [

        {

            type: "member",

            label: "Member",

            sales: sales.filter(sale => Boolean(sale.customer)),

            returns: returns.filter(record => Boolean(record.customer))

        },

        {

            type: "guest",

            label: "Guest",

            sales: sales.filter(sale => !sale.customer),

            returns: returns.filter(record => !record.customer)

        }

    ];

    return groups.map(group => {

        const summary = summarizeSalesRecords(

            group.sales,

            group.returns

        );

        return {

            type: group.type,

            label: group.label,

            transactions: summary.totalTransactions,

            returnTransactions:

                summary.totalReturnTransactions,

            grossSales: summary.grossSales,

            discounts: summary.totalDiscounts,

            salesAmount: summary.totalSalesAmount,

            refunds: summary.totalRefunds,

            netSales: summary.netSales,

            netSpending: summary.netTransactionAmount,

            averageTransactionValue:

                summary.averageTransactionValue,

            transactionPercentage:

                calculatePercentage(

                    group.sales.length,

                    sales.length

                )

        };

    });

}


async function getCustomerSalesReport(dateRange) {

    const [sales, returns] = await Promise.all([

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizeCustomerSales(sales, returns);

}


// ==============================================
// CUSTOMER SPENDING AND RANKING
// ==============================================

function summarizeCustomerSpending(

    customers,

    sales,

    returns

) {

    return customers.map(customer => {

        const id = String(customer._id);

        const customerSales = sales.filter(

            sale => String(sale.customer) === id

        );

        const customerReturns = returns.filter(

            record => String(record.customer) === id

        );

        const summary = summarizeSalesRecords(

            customerSales,

            customerReturns

        );

        const points = Number(

            customer.loyaltyPoints ?? 0

        );

        return {

            id,

            customerId: customer.customerId,

            customerName: customer.name,

            status: customer.status,

            transactions: summary.totalTransactions,

            returnTransactions:

                summary.totalReturnTransactions,

            grossSales: summary.grossSales,

            discounts: summary.totalDiscounts,

            salesAmount: summary.totalSalesAmount,

            refunds: summary.totalRefunds,

            netSpending: summary.netTransactionAmount,

            lifetimeSpending: roundMoney(

                customer.totalSpent ?? 0

            ),

            lifetimePurchases:

                customer.totalPurchases ?? 0,

            loyaltyPoints: points,

            lifetimePoints:

                customer.lifetimePoints ?? 0,

            availableRewardValue:

                customer.status === "active"

                    ? calculateCustomerRewardValue(points)

                    : 0,

            registeredAt: customer.createdAt

        };

    }).sort((a, b) =>

        b.netSpending - a.netSpending ||

        b.transactions - a.transactions ||

        a.customerName.localeCompare(b.customerName)

    );

}


async function getTopCustomerReport(dateRange, limit = 10) {

    if (!Number.isInteger(limit) || limit < 1) {

        throw new Error("Invalid customer report limit.");

    }

    const [customers, sales, returns] = await Promise.all([

        getReportCustomers(),

        getReportSales(dateRange),

        getReportReturns(dateRange)

    ]);

    return summarizeCustomerSpending(

        customers,

        sales,

        returns

    ).slice(0, limit);

}


// ==============================================
// LOYALTY POINTS SUMMARY
// ==============================================

function summarizeLoyaltyTransactions(transactions) {

    const earnedPoints = transactions

        .filter(record => record.transactionType === "EARN")

        .reduce(

            (total, record) => total + record.pointsChange,

            0

        );

    const redeemedPoints = -transactions

        .filter(record => record.transactionType === "REDEEM")

        .reduce(

            (total, record) => total + record.pointsChange,

            0

        );

    const reversedPoints = -transactions

        .filter(record =>

            record.transactionType === "RETURN_REVERSAL"

        )

        .reduce(

            (total, record) => total + record.pointsChange,

            0

        );

    const restoredPoints = transactions

        .filter(record =>

            record.transactionType === "REDEMPTION_RESTORE"

        )

        .reduce(

            (total, record) => total + record.pointsChange,

            0

        );

    const adjustedPoints = transactions

        .filter(record =>

            record.transactionType === "ADJUSTMENT"

        )

        .reduce(

            (total, record) => total + record.pointsChange,

            0

        );

    const netPointsChange = transactions.reduce(

        (total, record) => total + record.pointsChange,

        0

    );

    const totalDiscounts = sumMoney(

        transactions

            .filter(record =>

                record.transactionType === "REDEEM"

            )

            .map(record => record.discountAmount ?? 0)

    );

    return {

        totalLoyaltyTransactions: transactions.length,

        earnedPoints: earnedPoints || 0,

        redeemedPoints: redeemedPoints || 0,

        reversedPoints: reversedPoints || 0,

        restoredPoints: restoredPoints || 0,

        adjustedPoints,

        netPointsChange,

        totalRedemptionDiscounts: totalDiscounts,

        participatingCustomers: new Set(

            transactions

                .filter(record => record.customer)

                .map(record => String(

                    record.customer._id || record.customer

                ))

        ).size

    };

}


async function getLoyaltyReportSummary(dateRange) {

    const transactions =

        await getReportLoyaltyTransactions(dateRange);

    return summarizeLoyaltyTransactions(transactions);

}


// ==============================================
// LOYALTY TRANSACTION TYPE DISTRIBUTION
// ==============================================

function summarizeLoyaltyTypes(transactions) {

    const labels = {

        EARN: "Points Earned",

        REDEEM: "Points Redeemed",

        RETURN_REVERSAL: "Points Reversed",

        REDEMPTION_RESTORE: "Points Restored",

        ADJUSTMENT: "Adjustments"

    };

    return REPORT_LOYALTY_TYPES.map(type => {

        const matching = transactions.filter(

            record => record.transactionType === type

        );

        const pointsChange = matching.reduce(

            (total, record) => total + record.pointsChange,

            0

        );

        return {

            type,

            label: labels[type],

            transactions: matching.length,

            pointsChange,

            points: matching.reduce(

                (total, record) =>

                    total + Math.abs(record.pointsChange),

                0

            ),

            discountAmount: sumMoney(

                matching.map(

                    record => record.discountAmount ?? 0

                )

            )

        };

    });

}


async function getLoyaltyTypeReport(dateRange) {

    const transactions =

        await getReportLoyaltyTransactions(dateRange);

    return summarizeLoyaltyTypes(transactions);

}


// ==============================================
// CUSTOMER AND LOYALTY TRENDS
// ==============================================

function summarizeCustomerTrend(

    customers,

    sales,

    returns,

    transactions,

    dateRange

) {

    const useMonthly =

        dateRange.period === "allTime" ||

        dateRange.totalDays > 366;

    const buckets = new Map();

    function createBucket(date, label) {

        return {

            date,

            label,

            registrations: 0,

            memberTransactions: 0,

            guestTransactions: 0,

            memberSalesAmount: 0,

            memberRefunds: 0,

            memberNetSpending: 0,

            earnedPoints: 0,

            redeemedPoints: 0,

            reversedPoints: 0,

            restoredPoints: 0,

            adjustedPoints: 0,

            netPointsChange: 0

        };

    }

    if (!useMonthly) {

        for (const entry of generateDateLabels(dateRange)) {

            buckets.set(

                entry.date,

                createBucket(entry.date, entry.label)

            );

        }

    }

    function getBucket(value) {

        const rawDate = new Date(value);

        if (

            dateRange.startDate &&

            rawDate < dateRange.startDate

        ) {

            return null;

        }

        if (

            dateRange.endDateExclusive &&

            rawDate >= dateRange.endDateExclusive

        ) {

            return null;

        }

        const date = DateTime.fromJSDate(

            rawDate,

            { zone: REPORT_TIME_ZONE }

        );

        if (!date.isValid) {

            throw new Error("Invalid customer report date.");

        }

        const key = useMonthly

            ? date.toFormat("yyyy-MM")

            : date.toISODate();

        const label = useMonthly

            ? date.toFormat("MMM yyyy")

            : date.toFormat("MMM dd");

        if (!buckets.has(key)) {

            buckets.set(

                key,

                createBucket(key, label)

            );

        }

        return buckets.get(key);

    }

    for (const customer of customers) {

        const bucket = getBucket(customer.createdAt);

        if (bucket) {

            bucket.registrations += 1;

        }

    }

    for (const sale of sales) {

        const bucket = getBucket(sale.createdAt);

        if (!bucket) continue;

        if (sale.customer) {

            bucket.memberTransactions += 1;

            bucket.memberSalesAmount = sumMoney([

                bucket.memberSalesAmount,

                sale.total ?? 0

            ]);

        } else {

            bucket.guestTransactions += 1;

        }

    }

    for (const record of returns) {

        if (!record.customer) continue;

        const bucket = getBucket(record.createdAt);

        if (!bucket) continue;

        bucket.memberRefunds = sumMoney([

            bucket.memberRefunds,

            record.refundTotal ?? 0

        ]);

    }

    for (const record of transactions) {

        const bucket = getBucket(record.createdAt);

        if (!bucket) continue;

        const points = record.pointsChange;

        switch (record.transactionType) {

            case "EARN":

                bucket.earnedPoints += points;

                break;

            case "REDEEM":

                bucket.redeemedPoints += Math.abs(points);

                break;

            case "RETURN_REVERSAL":

                bucket.reversedPoints += Math.abs(points);

                break;

            case "REDEMPTION_RESTORE":

                bucket.restoredPoints += points;

                break;

            case "ADJUSTMENT":

                bucket.adjustedPoints += points;

                break;

        }

        bucket.netPointsChange += points;

    }

    return {

        granularity: useMonthly ? "monthly" : "daily",

        data: Array.from(buckets.values())

            .map(bucket => ({

                ...bucket,

                memberNetSpending: subtractMoney(

                    bucket.memberSalesAmount,

                    bucket.memberRefunds

                )

            }))

            .sort((a, b) =>

                a.date.localeCompare(b.date)

            )

    };

}


async function getCustomerTrend(dateRange) {

    const [customers, sales, returns, transactions] =

        await Promise.all([

            getReportCustomers(),

            getReportSales(dateRange),

            getReportReturns(dateRange),

            getReportLoyaltyTransactions(dateRange)

        ]);

    return summarizeCustomerTrend(

        customers,

        sales,

        returns,

        transactions,

        dateRange

    );

}


// ==============================================
// LOYALTY TRANSACTION HISTORY
// ==============================================

function summarizeLoyaltyHistory(transactions) {

    return [...transactions]

        .reverse()

        .map(record => ({

            id: String(record._id),

            transactionId: record.transactionId,

            date: record.createdAt,

            customerName:

                record.customer?.name || "Unknown",

            customerId:

                record.customer?.customerId || "N/A",

            transactionType: record.transactionType,

            pointsChange: record.pointsChange,

            previousBalance: record.previousBalance,

            newBalance: record.newBalance,

            discountAmount: roundMoney(

                record.discountAmount ?? 0

            ),

            saleId: record.sale?.saleId || null,

            returnId:

                record.returnRecord?.returnId || null,

            description: record.description,

            performedBy:

                record.performedBy?.name || "Unknown"

        }));

}


async function getLoyaltyHistoryReport(dateRange) {

    const transactions =

        await getReportLoyaltyTransactions(dateRange);

    return summarizeLoyaltyHistory(transactions);

}


// ==============================================
// LOYALTY BALANCE CONSISTENCY
// ==============================================

function summarizeLoyaltyConsistency(

    customers,

    transactions

) {

    const results = customers.map(customer => {

        const id = String(customer._id);

        const records = transactions.filter(record =>

            String(

                record.customer?._id || record.customer

            ) === id

        );

        const ledgerBalance = records.reduce(

            (total, record) => total + record.pointsChange,

            0

        );

        let invalidTransactions = 0;

        let runningBalance = 0;

        for (const record of records) {

            if (

                record.previousBalance !== runningBalance ||

                record.previousBalance + record.pointsChange

                    !== record.newBalance

            ) {

                invalidTransactions += 1;

            }

            runningBalance += record.pointsChange;

        }

        const actualBalance = Number(

            customer.loyaltyPoints ?? 0

        );

        return {

            customerId: customer.customerId,

            customerName: customer.name,

            actualBalance,

            ledgerBalance,

            difference: actualBalance - ledgerBalance,

            transactions: records.length,

            invalidTransactions,

            consistent:

                actualBalance === ledgerBalance &&

                invalidTransactions === 0

        };

    });

    const knownCustomers = new Set(

        customers.map(customer => String(customer._id))

    );

    const orphanTransactions = transactions.filter(record =>

        !knownCustomers.has(

            String(record.customer?._id || record.customer)

        )

    ).length;

    return {

        totalCustomers: results.length,

        consistentCustomers: results.filter(

            record => record.consistent

        ).length,

        inconsistentCustomers: results.filter(

            record => !record.consistent

        ).length,

        orphanTransactions,

        isConsistent:

            orphanTransactions === 0 &&

            results.every(record => record.consistent),

        results

    };

}


async function getLoyaltyConsistencyReport() {

    const [customers, transactions] = await Promise.all([

        getReportCustomers(),

        getReportLoyaltyTransactions(

            getDateRange("allTime")

        )

    ]);

    return summarizeLoyaltyConsistency(

        customers,

        transactions

    );

}


// ==============================================
// COMPLETE CUSTOMER AND LOYALTY REPORT
// ==============================================

async function getCustomerReport(dateRange) {

    const [customers, sales, returns, allTransactions] =

        await Promise.all([

            getReportCustomers(),

            getReportSales(dateRange),

            getReportReturns(dateRange),

            getReportLoyaltyTransactions(

                getDateRange("allTime")

            )

        ]);

    const transactions = allTransactions.filter(record => {

        const date = new Date(record.createdAt);

        if (

            dateRange.startDate &&

            date < dateRange.startDate

        ) {

            return false;

        }

        if (

            dateRange.endDateExclusive &&

            date >= dateRange.endDateExclusive

        ) {

            return false;

        }

        return true;

    });

    const customerSpending = summarizeCustomerSpending(

        customers,

        sales,

        returns

    );

    return {

        dateRange,

        generatedAt: new Date(),

        summary: summarizeReportCustomers(

            customers,

            dateRange

        ),

        customerSales: summarizeCustomerSales(

            sales,

            returns

        ),

        topCustomers: customerSpending.slice(0, 10),

        customers: customerSpending,

        loyaltySummary:

            summarizeLoyaltyTransactions(transactions),

        loyaltyTypes:

            summarizeLoyaltyTypes(transactions),

        customerTrend: summarizeCustomerTrend(

            customers,

            sales,

            returns,

            transactions,

            dateRange

        ),

        loyaltyHistory:

            summarizeLoyaltyHistory(transactions),

        consistency: summarizeLoyaltyConsistency(

            customers,

            allTransactions

        )

    };

}


// ==============================================
// EXPORT CUSTOMER REPORT FUNCTIONS
// ==============================================

Object.assign(module.exports, {

    calculateCustomerRewardValue,

    getReportCustomers,

    getReportLoyaltyTransactions,

    getCustomerReportSummary,

    getCustomerSalesReport,

    getTopCustomerReport,

    getLoyaltyReportSummary,

    getLoyaltyTypeReport,

    getCustomerTrend,

    getLoyaltyHistoryReport,

    getLoyaltyConsistencyReport,

    getCustomerReport

});
