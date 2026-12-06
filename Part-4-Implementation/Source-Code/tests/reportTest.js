// ==============================================
// SMALL MART AUTOMATION
// AUTOMATED REPORT SERVICE TESTS
// ==============================================

require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const reportService = require("../services/reportService");

let passed = 0;
let failed = 0;

const failures = [];
const startedAt = Date.now();


// ==============================================
// TEST RUNNER UTILITIES
// ==============================================

function section(title) {

    console.log("\n" + "=".repeat(65));
    console.log(title);
    console.log("=".repeat(65));

}

async function test(name, callback) {

    try {

        await callback();

        passed++;

        console.log(`[PASS] ${name}`);

    } catch (error) {

        failed++;

        failures.push({
            name,
            message: error.message
        });

        console.error(`[FAIL] ${name}`);
        console.error(error.message);

    }

}

function total(rows, field) {

    return rows.reduce(
        (sum, row) => sum + Number(row[field] ?? 0),
        0
    );

}

function moneyTotal(rows, field) {

    return reportService.sumMoney(
        rows.map(row => row[field] ?? 0)
    );

}


// ==============================================
// MAIN TEST FUNCTION
// ==============================================

async function runTests() {

    if (!process.env.MONGO_URI) {

        throw new Error("MONGO_URI is missing from .env");

    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("\nSMALL MART AUTOMATION");
    console.log("REPORT SERVICE AUTOMATED TESTING");
    console.log("Database:", mongoose.connection.name);
    console.log("Mode: READ-ONLY");
    console.log("Started:", new Date().toISOString());

    const s = reportService;

    const allTime = s.getDateRange("allTime");

    const emptyRange = s.getDateRange(
        "custom",
        "2020-01-01",
        "2020-01-03"
    );

    const fixedDate = new Date(
        "2026-12-04T12:00:00.000Z"
    );


// ==============================================
// SECTION 1: DATE UTILITIES
// ==============================================

    section("1. DATE AND TIME UTILITIES");

    await test("Reporting time zone is Toronto", () => {

        assert.equal(
            s.REPORT_TIME_ZONE,
            "America/Toronto"
        );

    });

    await test("Reporting currency is CAD", () => {

        assert.equal(s.REPORT_CURRENCY, "CAD");

    });

    await test("All-time range has no date restriction", () => {

        assert.equal(allTime.startDate, null);
        assert.equal(allTime.endDateExclusive, null);

    });

    await test("All-time database filter is empty", () => {

        assert.deepEqual(
            s.buildDateFilter(allTime),
            {}
        );

    });

    await test("Custom range includes three calendar days", () => {

        assert.equal(emptyRange.totalDays, 3);

    });

    await test("Custom range start uses Toronto time", () => {

        assert.equal(
            emptyRange.startDate.toISOString(),
            "2020-01-01T05:00:00.000Z"
        );

    });

    await test("Custom end date is exclusive", () => {

        assert.equal(
            emptyRange.endDateExclusive.toISOString(),
            "2020-01-04T05:00:00.000Z"
        );

    });

    await test("Today range contains one calendar day", () => {

        const range = s.getDateRange(
            "today", "", "", fixedDate
        );

        assert.equal(range.totalDays, 1);

    });

    await test("Last seven days contains seven days", () => {

        const range = s.getDateRange(
            "last7days", "", "", fixedDate
        );

        assert.equal(range.totalDays, 7);

    });

    await test("Last thirty days contains thirty days", () => {

        const range = s.getDateRange(
            "last30days", "", "", fixedDate
        );

        assert.equal(range.totalDays, 30);

    });

    await test("Reversed custom dates are rejected", () => {

        assert.throws(() => {

            s.getDateRange(
                "custom",
                "2020-01-05",
                "2020-01-01"
            );

        });

    });

    await test("Invalid calendar date is rejected", () => {

        assert.throws(() => {

            s.getDateRange(
                "custom",
                "2020-02-30",
                "2020-03-02"
            );

        });

    });

    await test("Future custom end date is rejected", () => {

        assert.throws(() => {

            s.getDateRange(
                "custom",
                "2026-12-01",
                "2026-12-10",
                fixedDate
            );

        });

    });

    await test("Date labels include all selected days", () => {

        assert.equal(
            s.generateDateLabels(emptyRange).length,
            3
        );

    });

    await test("Toronto daylight saving transition is handled", () => {

        const range = s.getDateRange(
            "custom",
            "2026-03-08",
            "2026-03-08",
            fixedDate
        );

        const hours = (
            range.endDateExclusive -
            range.startDate
        ) / 3600000;

        assert.equal(range.totalDays, 1);
        assert.equal(hours, 23);

    });


// ==============================================
// SECTION 2: FINANCIAL UTILITIES
// ==============================================

    section("2. FINANCIAL CALCULATIONS");

    await test("Convert dollars to cents", () => {

        assert.equal(s.toCents(12.99), 1299);

    });

    await test("Convert cents to dollars", () => {

        assert.equal(s.fromCents(1299), 12.99);

    });

    await test("Round monetary values correctly", () => {

        assert.equal(s.roundMoney(12.345), 12.35);

    });

    await test("Add monetary values accurately", () => {

        assert.equal(s.sumMoney([0.1, 0.2]), 0.3);

    });

    await test("Subtract monetary values accurately", () => {

        assert.equal(s.subtractMoney(10, 3.45), 6.55);

    });

    await test("Negative monetary results are supported", () => {

        assert.equal(s.subtractMoney(5, 10), -5);

    });

    await test("Percentage calculation is correct", () => {

        assert.equal(s.calculatePercentage(4, 5), 80);

    });

    await test("Zero denominator does not cause division error", () => {

        assert.equal(s.calculatePercentage(0, 0), 0);

    });

    await test("Non-finite monetary input is rejected", () => {

        assert.throws(() => s.toCents(Infinity));

    });

    await test("Financial summary calculates net sales", () => {

        const result = s.calculateFinancialSummary({

            grossSales: 200,
            totalDiscounts: 5,
            salesTax: 10,
            refundSubtotal: 20,
            refundTax: 2,
            totalTransactions: 10

        });

        assert.equal(result.netSales, 175);
        assert.equal(result.netTax, 8);
        assert.equal(result.netTransactionAmount, 183);
        assert.equal(result.averageTransactionValue, 20.5);

    });

    await test("Empty financial summary returns zero", () => {

        const result = s.calculateFinancialSummary({});

        assert.equal(result.grossSales, 0);
        assert.equal(result.netSales, 0);
        assert.equal(result.totalTransactions, 0);
        assert.equal(result.averageTransactionValue, 0);

    });


// ==============================================
// LOAD REPORT DATA
// ==============================================

    section("LOADING DATABASE REPORTS");

    const [

        salesReport,
        returnReport,
        inventoryReport,
        purchaseReport,
        customerReport

    ] = await Promise.all([

        s.getSalesReport(allTime),
        s.getReturnReport(allTime),
        s.getInventoryReport(allTime),
        s.getPurchaseReport(allTime),
        s.getCustomerReport(allTime)

    ]);

    console.log("All five reports loaded successfully.");

    const sales = salesReport.summary;
    const returns = returnReport.summary;
    const inventory = inventoryReport.summary;
    const purchases = purchaseReport.summary;
    const customers = customerReport.summary;
    const loyalty = customerReport.loyaltySummary;


// ==============================================
// SECTION 3: SALES REPORTS
// ==============================================

    section("3. SALES AND REVENUE REPORTS");

    await test("Sales transaction count matches history", () => {

        assert.equal(
            sales.totalTransactions,
            salesReport.transactions.length
        );

    });

    await test("Sales statuses reconcile", () => {

        assert.equal(

            sales.totalTransactions,

            sales.completedSales +
            sales.partiallyReturnedSales +
            sales.fullyReturnedSales

        );

    });

    await test("Gross sales minus discounts equals adjusted sales", () => {

        assert.equal(

            sales.salesAfterDiscounts,

            s.subtractMoney(
                sales.grossSales,
                sales.totalDiscounts
            )

        );

    });

    await test("Sales amount includes tax", () => {

        assert.equal(

            sales.totalSalesAmount,

            s.sumMoney([
                sales.salesAfterDiscounts,
                sales.salesTax
            ])

        );

    });

    await test("Net sales subtract pre-tax refunds", () => {

        assert.equal(

            sales.netSales,

            s.subtractMoney(
                sales.salesAfterDiscounts,
                sales.refundSubtotal
            )

        );

    });

    await test("Net tax subtracts refunded tax", () => {

        assert.equal(

            sales.netTax,

            s.subtractMoney(
                sales.salesTax,
                sales.refundTax
            )

        );

    });

    await test("Net transaction amount is correct", () => {

        assert.equal(

            sales.netTransactionAmount,

            s.subtractMoney(
                sales.totalSalesAmount,
                sales.totalRefunds
            )

        );

    });

    await test("Payment method counts match sales", () => {

        assert.equal(

            total(
                salesReport.paymentMethods,
                "transactions"
            ),

            sales.totalTransactions

        );

    });

    await test("Payment method amounts match total sales", () => {

        assert.equal(

            moneyTotal(
                salesReport.paymentMethods,
                "salesAmount"
            ),

            sales.totalSalesAmount

        );

    });

    await test("Sales trend matches total transactions", () => {

        assert.equal(

            total(
                salesReport.salesTrend.data,
                "totalTransactions"
            ),

            sales.totalTransactions

        );

    });

    await test("Sales trend matches net transaction amount", () => {

        assert.equal(

            moneyTotal(
                salesReport.salesTrend.data,
                "netTransactionAmount"
            ),

            sales.netTransactionAmount

        );

    });

    await test("Net items sold subtract returned items", () => {

        assert.equal(

            sales.netItemsSold,

            sales.totalItemsSold -
            sales.totalItemsReturned

        );

    });


// ==============================================
// SECTION 4: RETURNS REPORTS
// ==============================================

    section("4. RETURNS AND REFUND REPORTS");

    await test("Return count matches return history", () => {

        assert.equal(

            returns.totalReturnTransactions,

            returnReport.transactions.length

        );

    });

    await test("Refund total includes refunded tax", () => {

        assert.equal(

            returns.totalRefunds,

            s.sumMoney([
                returns.refundSubtotal,
                returns.refundTax
            ])

        );

    });

    await test("Returned quantities reconcile", () => {

        assert.equal(

            returns.totalReturnedUnits,

            returns.totalRestockedUnits +
            returns.totalNonRestockedUnits

        );

    });

    await test("Return conditions match returned quantities", () => {

        assert.equal(

            total(
                returnReport.conditions,
                "returnedUnits"
            ),

            returns.totalReturnedUnits

        );

    });

    await test("Return reasons match returned quantities", () => {

        assert.equal(

            total(
                returnReport.reasons,
                "returnedUnits"
            ),

            returns.totalReturnedUnits

        );

    });

    await test("Refund methods match total refunds", () => {

        assert.equal(

            moneyTotal(
                returnReport.refundMethods,
                "refundAmount"
            ),

            returns.totalRefunds

        );

    });

    await test("Refund methods match transaction count", () => {

        assert.equal(

            total(
                returnReport.refundMethods,
                "transactions"
            ),

            returns.totalReturnTransactions

        );

    });

    await test("Return trend matches total refunds", () => {

        assert.equal(

            moneyTotal(
                returnReport.returnTrend.data,
                "totalRefunds"
            ),

            returns.totalRefunds

        );

    });

    await test("Restocking rate is correct", () => {

        assert.equal(

            returns.restockingRate,

            s.calculatePercentage(
                returns.totalRestockedUnits,
                returns.totalReturnedUnits
            )

        );

    });

    await test("Return loyalty adjustment is correct", () => {

        assert.equal(

            returns.netLoyaltyAdjustment,

            returns.totalPointsRestored -
            returns.totalPointsReversed

        );

    });


// ==============================================
// SECTION 5: INVENTORY REPORTS
// ==============================================

    section("5. INVENTORY REPORTS");

    await test("Product status counts reconcile", () => {

        assert.equal(

            inventory.totalProducts,

            inventory.activeProducts +
            inventory.inactiveProducts

        );

    });

    await test("Inventory stock counts reconcile", () => {

        assert.equal(

            inventory.allStock,

            inventory.totalStock +
            inventory.inactiveStock

        );

    });

    await test("Category stock equals active inventory", () => {

        assert.equal(

            total(
                inventoryReport.categories,
                "totalStock"
            ),

            inventory.totalStock

        );

    });

    await test("Category retail values reconcile", () => {

        assert.equal(

            moneyTotal(
                inventoryReport.categories,
                "retailValue"
            ),

            inventory.inventoryRetailValue

        );

    });

    await test("Low-stock list matches summary", () => {

        assert.equal(

            inventory.lowStockProducts,

            inventoryReport.lowStockProducts.length

        );

    });

    await test("Product quantities match batch quantities", () => {

        assert.equal(

            inventory.allStock,

            inventoryReport.expiry.summary.totalBatchUnits

        );

    });

    await test("Inventory consistency check passes", () => {

        assert.equal(

            inventoryReport.consistency.isConsistent,

            true

        );

    });

    await test("No inconsistent product quantities", () => {

        assert.equal(

            inventoryReport.consistency.inconsistentProducts,

            0

        );

    });

    await test("Expiry classifications reconcile", () => {

        const expiry = inventoryReport.expiry.summary;

        assert.equal(

            expiry.totalBatchUnits,

            expiry.expiredUnits +
            expiry.expiringSoonUnits +
            expiry.futureUnits +
            expiry.noExpiryUnits +
            expiry.invalidExpiryUnits

        );

    });

    await test("Stock movement quantities reconcile", () => {

        const movements = inventoryReport.movements;

        assert.equal(

            movements.netStockChange,

            movements.totalUnitsIn -
            movements.totalUnitsOut

        );

    });

    await test("Movement counts match movement history", () => {

        assert.equal(

            inventoryReport.movements.totalMovements,

            inventoryReport.movementHistory.length

        );

    });

    await test("Movement type counts reconcile", () => {

        assert.equal(

            total(
                inventoryReport.movements.byType,
                "transactions"
            ),

            inventoryReport.movements.totalMovements

        );

    });


// ==============================================
// SECTION 6: SUPPLIER AND PURCHASE REPORTS
// ==============================================

    section("6. SUPPLIER AND PURCHASE REPORTS");

    await test("Supplier status counts reconcile", () => {

        const summary = purchaseReport.supplierSummary;

        assert.equal(

            summary.totalSuppliers,

            summary.activeSuppliers +
            summary.inactiveSuppliers

        );

    });

    await test("Purchase order statuses reconcile", () => {

        assert.equal(

            total(purchaseReport.statuses, "orders"),

            purchases.totalOrders

        );

    });

    await test("Purchase order history count matches summary", () => {

        assert.equal(

            purchaseReport.transactions.length,

            purchases.totalOrders

        );

    });

    await test("Ordered and received quantities reconcile", () => {

        assert.equal(

            purchases.totalOrderedUnits,

            purchases.totalReceivedUnits +
            purchases.totalOutstandingUnits

        );

    });

    await test("Purchased product ordered quantities reconcile", () => {

        assert.equal(

            total(
                purchaseReport.purchasedProducts,
                "orderedUnits"
            ),

            purchases.totalOrderedUnits

        );

    });

    await test("Purchased product received quantities reconcile", () => {

        assert.equal(

            total(
                purchaseReport.purchasedProducts,
                "receivedUnits"
            ),

            purchases.totalReceivedUnits

        );

    });

    await test("Completed supplier costs reconcile", () => {

        assert.equal(

            moneyTotal(
                purchaseReport.supplierPerformance,
                "completedPurchaseCost"
            ),

            purchases.completedPurchaseCost

        );

    });

    await test("Purchase order financial totals reconcile", () => {

        assert.equal(

            purchases.totalPurchaseOrderValue,

            s.sumMoney([
                purchases.completedPurchaseCost,
                purchases.openOrderValue
            ])

        );

    });

    await test("Overdue order list matches summary", () => {

        assert.equal(

            purchaseReport.overdueOrders.length,

            purchases.overdueOrders

        );

    });

    await test("Delivery performance counts reconcile", () => {

        const delivery = purchaseReport.delivery;

        assert.equal(

            delivery.completedDeliveries,

            delivery.onTimeDeliveries +
            delivery.lateDeliveries +
            delivery.unmeasurableDeliveries

        );

    });

    await test("Completed deliveries match received orders", () => {

        assert.equal(

            purchaseReport.delivery.completedDeliveries,

            purchases.receivedOrders

        );

    });

    await test("Purchase trend matches total order count", () => {

        assert.equal(

            total(
                purchaseReport.purchaseTrend.data,
                "totalOrders"
            ),

            purchases.totalOrders

        );

    });


// ==============================================
// SECTION 7: CUSTOMER REPORTS
// ==============================================

    section("7. CUSTOMER REPORTS");

    await test("Customer status counts reconcile", () => {

        assert.equal(

            customers.totalCustomers,

            customers.activeCustomers +
            customers.inactiveCustomers

        );

    });

    await test("Customer directory matches summary", () => {

        assert.equal(

            customerReport.customers.length,

            customers.totalCustomers

        );

    });

    await test("Positive points and point debt reconcile", () => {

        assert.equal(

            customers.totalLoyaltyPoints,

            customers.positiveLoyaltyPoints -
            customers.loyaltyPointDebt

        );

    });

    await test("Customer point balances reconcile", () => {

        assert.equal(

            total(
                customerReport.customers,
                "loyaltyPoints"
            ),

            customers.totalLoyaltyPoints

        );

    });

    await test("Available reward values reconcile", () => {

        assert.equal(

            moneyTotal(
                customerReport.customers,
                "availableRewardValue"
            ),

            customers.totalAvailableRewards

        );

    });

    await test("Customer lifetime spending reconciles", () => {

        assert.equal(

            moneyTotal(
                customerReport.customers,
                "lifetimeSpending"
            ),

            customers.totalCustomerSpending

        );

    });

    await test("Customer lifetime purchase counts reconcile", () => {

        assert.equal(

            total(
                customerReport.customers,
                "lifetimePurchases"
            ),

            customers.totalCustomerPurchases

        );

    });

    await test("Top customer list is correctly ranked", () => {

        const rows = customerReport.topCustomers;

        for (let i = 1; i < rows.length; i++) {

            assert.ok(
                rows[i - 1].netSpending >=
                rows[i].netSpending
            );

        }

    });


// ==============================================
// SECTION 8: LOYALTY REPORTS
// ==============================================

    section("8. LOYALTY REPORTS");

    const rewardCases = [

        [-50, 0],
        [0, 0],
        [70, 0],
        [99, 0],
        [100, 5],
        [150, 5],
        [200, 10],
        [250, 10],
        [500, 25],
        [1000, 50]

    ];

    for (const [points, expected] of rewardCases) {

        await test(
            `Reward calculation: ${points} points = $${expected}`,
            () => {

                assert.equal(

                    s.calculateCustomerRewardValue(points),

                    expected

                );

            }
        );

    }

    await test("Loyalty transaction count matches history", () => {

        assert.equal(

            customerReport.loyaltyHistory.length,

            loyalty.totalLoyaltyTransactions

        );

    });

    await test("Loyalty transaction types reconcile", () => {

        assert.equal(

            total(
                customerReport.loyaltyTypes,
                "transactions"
            ),

            loyalty.totalLoyaltyTransactions

        );

    });

    await test("Net loyalty point changes reconcile", () => {

        assert.equal(

            loyalty.netPointsChange,

            loyalty.earnedPoints -
            loyalty.redeemedPoints -
            loyalty.reversedPoints +
            loyalty.restoredPoints +
            loyalty.adjustedPoints

        );

    });

    await test("Loyalty ledger matches customer balances", () => {

        assert.equal(

            loyalty.netPointsChange,

            customers.totalLoyaltyPoints

        );

    });

    await test("Loyalty consistency report passes", () => {

        assert.equal(

            customerReport.consistency.isConsistent,

            true

        );

    });

    await test("No orphan loyalty transactions", () => {

        assert.equal(

            customerReport.consistency.orphanTransactions,

            0

        );

    });

    await test("No inconsistent customer balances", () => {

        assert.equal(

            customerReport.consistency.inconsistentCustomers,

            0

        );

    });

    await test("Loyalty trend matches net point changes", () => {

        assert.equal(

            total(
                customerReport.customerTrend.data,
                "netPointsChange"
            ),

            loyalty.netPointsChange

        );

    });


// ==============================================
// SECTION 9: CROSS-MODULE CONSISTENCY
// ==============================================

    section("9. CROSS-MODULE CONSISTENCY");

    await test("Sales and returns report refund totals match", () => {

        assert.equal(

            sales.totalRefunds,

            returns.totalRefunds

        );

    });

    await test("Sales and returns report quantities match", () => {

        assert.equal(

            sales.totalItemsReturned,

            returns.totalReturnedUnits

        );

    });

    await test("Sales and returns transaction counts match", () => {

        assert.equal(

            sales.totalReturnTransactions,

            returns.totalReturnTransactions

        );

    });

    await test("Member and guest sales counts reconcile", () => {

        assert.equal(

            total(
                customerReport.customerSales,
                "transactions"
            ),

            sales.totalTransactions

        );

    });

    await test("Member and guest sales amounts reconcile", () => {

        assert.equal(

            moneyTotal(
                customerReport.customerSales,
                "salesAmount"
            ),

            sales.totalSalesAmount

        );

    });

    await test("Member and guest refunds reconcile", () => {

        assert.equal(

            moneyTotal(
                customerReport.customerSales,
                "refunds"
            ),

            returns.totalRefunds

        );

    });

    await test("Member and guest net spending reconciles", () => {

        assert.equal(

            moneyTotal(
                customerReport.customerSales,
                "netSpending"
            ),

            sales.netTransactionAmount

        );

    });

    await test("Sales discounts match loyalty redemptions", () => {

        assert.equal(

            sales.totalDiscounts,

            loyalty.totalRedemptionDiscounts

        );

    });

    await test("Returned loyalty points match return report", () => {

        assert.equal(

            returns.totalPointsReversed,

            loyalty.reversedPoints

        );

    });

    await test("Restored loyalty points match return report", () => {

        assert.equal(

            returns.totalPointsRestored,

            loyalty.restoredPoints

        );

    });

    await test("Inventory sale movements match sold quantities", () => {

        const movement = inventoryReport.movements.byType.find(

            row => row.movementType === "SALE"

        );

        assert.equal(

            movement.unitsOut,

            sales.totalItemsSold

        );

    });

    await test("Inventory return movements match restocked quantities", () => {

        const movement = inventoryReport.movements.byType.find(

            row => row.movementType === "RETURN"

        );

        assert.equal(

            movement.unitsIn,

            returns.totalRestockedUnits

        );

    });


// ==============================================
// SECTION 10: EMPTY REPORTING PERIOD
// ==============================================

    section("10. EMPTY REPORTING PERIOD");

    const [

        emptySales,
        emptyReturns,
        emptyInventory,
        emptyPurchases,
        emptyCustomers

    ] = await Promise.all([

        s.getSalesReport(emptyRange),
        s.getReturnReport(emptyRange),
        s.getInventoryReport(emptyRange),
        s.getPurchaseReport(emptyRange),
        s.getCustomerReport(emptyRange)

    ]);

    await test("Empty sales period returns zero transactions", () => {

        assert.equal(
            emptySales.summary.totalTransactions,
            0
        );

    });

    await test("Empty sales period returns zero revenue", () => {

        assert.equal(
            emptySales.summary.totalSalesAmount,
            0
        );

    });

    await test("Empty sales trend contains three days", () => {

        assert.equal(
            emptySales.salesTrend.data.length,
            3
        );

    });

    await test("Empty return period returns zero refunds", () => {

        assert.equal(
            emptyReturns.summary.totalRefunds,
            0
        );

    });

    await test("Empty return trend contains three days", () => {

        assert.equal(
            emptyReturns.returnTrend.data.length,
            3
        );

    });

    await test("Empty inventory movement period returns zero movements", () => {

        assert.equal(
            emptyInventory.movements.totalMovements,
            0
        );

    });

    await test("Inventory snapshot remains available", () => {

        assert.equal(

            emptyInventory.summary.allStock,

            inventory.allStock

        );

    });

    await test("Empty purchase period returns zero orders", () => {

        assert.equal(
            emptyPurchases.summary.totalOrders,
            0
        );

    });

    await test("Empty purchase trend contains three days", () => {

        assert.equal(
            emptyPurchases.purchaseTrend.data.length,
            3
        );

    });

    await test("Empty delivery performance returns N/A", () => {

        assert.equal(
            emptyPurchases.delivery.onTimeDeliveryRate,
            null
        );

    });

    await test("Current supplier directory remains available", () => {

        assert.equal(

            emptyPurchases.supplierSummary.totalSuppliers,

            purchaseReport.supplierSummary.totalSuppliers

        );

    });

    await test("Empty customer period has zero registrations", () => {

        assert.equal(
            emptyCustomers.summary.newCustomers,
            0
        );

    });

    await test("Empty loyalty period has zero transactions", () => {

        assert.equal(

            emptyCustomers.loyaltySummary.totalLoyaltyTransactions,

            0

        );

    });

    await test("Empty customer trend contains three days", () => {

        assert.equal(
            emptyCustomers.customerTrend.data.length,
            3
        );

    });

    await test("Current customer balances remain available", () => {

        assert.equal(

            emptyCustomers.summary.totalLoyaltyPoints,

            customers.totalLoyaltyPoints

        );

    });

    await test("Loyalty consistency remains available", () => {

        assert.equal(

            emptyCustomers.consistency.isConsistent,

            true

        );

    });


// ==============================================
// SECTION 11: DATABASE SNAPSHOT
// ==============================================

    section("11. VERIFIED DATABASE SNAPSHOT");

    console.table({

        SalesTransactions:
            sales.totalTransactions,

        GrossSales:
            sales.grossSales,

        NetSalesBeforeTax:
            sales.netSales,

        NetTransactionAmount:
            sales.netTransactionAmount,

        ReturnTransactions:
            returns.totalReturnTransactions,

        TotalRefunds:
            returns.totalRefunds,

        TotalProducts:
            inventory.totalProducts,

        TotalStock:
            inventory.allStock,

        InventoryRetailValue:
            inventory.inventoryRetailValue,

        TotalSuppliers:
            purchaseReport.supplierSummary.totalSuppliers,

        PurchaseOrders:
            purchases.totalOrders,

        CompletedPurchaseCost:
            purchases.completedPurchaseCost,

        TotalCustomers:
            customers.totalCustomers,

        CurrentLoyaltyPoints:
            customers.totalLoyaltyPoints

    });

}


// ==============================================
// FINAL TEST SUMMARY
// ==============================================

async function main() {

    try {

        await runTests();

    } catch (error) {

        failed++;

        failures.push({

            name: "Test execution",

            message: error.message

        });

        console.error("\nTEST EXECUTION ERROR:");
        console.error(error);

    } finally {

        await mongoose.disconnect();

        section("FINAL TEST SUMMARY");

        const totalTests = passed + failed;

        console.table({

            TotalTests: totalTests,

            Passed: passed,

            Failed: failed,

            SuccessRate: totalTests > 0

                ? (
                    passed / totalTests * 100
                ).toFixed(2) + "%"

                : "0%",

            ExecutionTimeSeconds:

                (
                    (Date.now() - startedAt) / 1000
                ).toFixed(2)

        });

        if (failures.length > 0) {

            console.log("\nFAILED TEST DETAILS:");

            console.table(failures);

        }

        if (failed === 0 && passed > 0) {

            console.log(
                "\nALL REPORT SERVICE TESTS PASSED"
            );

        } else {

            console.error(
                "\nREPORT SERVICE TESTING FAILED"
            );

            process.exitCode = 1;

        }

        console.log("\nMongoDB connection closed.");

    }

}

main();
