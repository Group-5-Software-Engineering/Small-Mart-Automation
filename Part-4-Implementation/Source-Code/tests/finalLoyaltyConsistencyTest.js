
const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("../models/role");
require("../models/employee");
require("../models/product");
require("../models/customer");
require("../models/sale");
require("../models/return");
require("../models/stockBatch");
require("../models/stockMovement");
require("../models/loyaltyTransaction");


// ==========================================
// DATABASE CONFIGURATION
// ==========================================

const BASE_URI = "mongodb://127.0.0.1:27017/";

const TEST_DATABASE = "smallMartAutomationTest";

const ORIGINAL_DATABASE = "smallMartAutomation";

let passed = 0;


// ==========================================
// ASSERTION HELPERS
// ==========================================

function check(description, actual, expected) {

    assert.equal(actual, expected, description);

    passed++;

    console.log(`PASS: ${description}`);

}

function checkMoney(description, actual, expected) {

    check(
        description,
        Math.round(actual * 100),
        Math.round(expected * 100)
    );

}

function heading(message) {

    console.log("\n==========================================");
    console.log(message);
    console.log("==========================================\n");

}

function sameId(first, second) {

    return String(first) === String(second);

}


// ==========================================
// READ-ONLY DATABASE CONNECTION
// ==========================================

async function openDatabase(databaseName) {

    const connection = mongoose.createConnection(

        BASE_URI +
        databaseName +
        "?replicaSet=rs0",

        {
            autoIndex: false,
            autoCreate: false
        }

    );

    await connection.asPromise();

    check(
        "Connected to " + databaseName,
        connection.name,
        databaseName
    );

    return connection;

}


// ==========================================
// REGISTER MODELS ON EACH CONNECTION
// ==========================================

function getModels(connection) {

    const names = [

        "Role",
        "Employee",
        "Product",
        "Customer",
        "Sale",
        "Return",
        "StockBatch",
        "StockMovement",
        "LoyaltyTransaction"

    ];

    const models = {};

    for (const name of names) {

        const original = mongoose.model(name);

        models[name] = connection.model(

            name,

            original.schema,

            original.collection.name

        );

    }

    return models;

}


// ==========================================
// READ ALL BUSINESS RECORDS
// ==========================================

async function getRecords(models) {

    return {

        products: await models.Product.find().lean(),

        employees: await models.Employee.find()
            .select("_id role status").lean(),

        customers: await models.Customer.find().lean(),

        sales: await models.Sale.find().lean(),

        returns: await models.Return.find().lean(),

        loyaltyTransactions:
            await models.LoyaltyTransaction.find().lean(),

        stockBatches:
            await models.StockBatch.find().lean(),

        stockMovements:
            await models.StockMovement.find().lean()

    };

}

function getCounts(records) {

    const counts = {};

    for (const key of Object.keys(records)) {

        counts[key] = records[key].length;

    }

    counts.totalInventory = records.products.reduce(

        (sum, product) => sum + product.quantity,

        0

    );

    return counts;

}


// ==========================================
// VERIFY EXPECTED RECORD COUNTS
// ==========================================

function verifyCounts(records, expected) {

    const counts = getCounts(records);

    for (const key of Object.keys(expected)) {

        check(

            key + " count",

            counts[key],

            expected[key]

        );

    }

    console.table(counts);

    return counts;

}


// ==========================================
// VERIFY INVENTORY AND STOCK BATCHES
// ==========================================

function verifyInventory(records) {

    heading("INVENTORY AND STOCK BATCH CONSISTENCY");

    for (const product of records.products) {

        const batches = records.stockBatches.filter(

            batch => sameId(batch.product, product._id)

        );

        const batchQuantity = batches.reduce(

            (sum, batch) => sum + batch.quantity,

            0

        );

        check(

            product.name + " batch consistency",

            batchQuantity,

            product.quantity

        );

        check(

            product.name + " non-negative inventory",

            product.quantity >= 0,

            true

        );

        const movements = records.stockMovements.filter(

            movement => sameId(
                movement.product,
                product._id
            )

        );

        const netMovement = movements.reduce(

            (sum, movement) =>
                sum + movement.quantityDelta,

            0

        );

        check(

            product.name + " stock movement consistency",

            netMovement,

            product.quantity

        );

    }

    for (const movement of records.stockMovements) {

        check(

            "Stock movement arithmetic",

            movement.previousQuantity +
                movement.quantityDelta,

            movement.newQuantity

        );

    }

}


// ==========================================
// VERIFY SALE AND REFUND CONSISTENCY
// ==========================================

function verifySalesAndReturns(records) {

    heading("SALES AND RETURNS CONSISTENCY");

    for (const sale of records.sales) {

        checkMoney(

            "Sale payment calculation",

            sale.subtotal -
                (sale.loyaltyDiscount || 0) +
                sale.tax,

            sale.total

        );

        const relatedReturns = records.returns.filter(

            record =>
                sameId(record.sale, sale._id) &&
                record.status === "completed"

        );

        const refunded = relatedReturns.reduce(

            (sum, record) => sum + record.refundTotal,

            0

        );

        check(

            "Refund does not exceed original payment",

            Math.round(refunded * 100) <=
                Math.round(sale.total * 100),

            true

        );

        for (const item of sale.items) {

            const returnedQuantity = relatedReturns

                .flatMap(record => record.items)

                .filter(returnItem =>

                    sameId(
                        returnItem.saleItemId,
                        item._id
                    )

                )

                .reduce(

                    (sum, returnItem) =>
                        sum + returnItem.quantity,

                    0

                );

            check(

                item.productName +
                    " returned quantity consistency",

                returnedQuantity,

                item.returnedQuantity || 0

            );

            check(

                "Returned quantity within purchased quantity",

                returnedQuantity <= item.quantity,

                true

            );

        }

        const fullyReturned = sale.items.every(

            item =>
                (item.returnedQuantity || 0) ===
                item.quantity

        );

        const partiallyReturned = sale.items.some(

            item => (item.returnedQuantity || 0) > 0

        );

        const expectedStatus = fullyReturned

            ? "returned"

            : partiallyReturned

                ? "partiallyReturned"

                : "completed";

        check(

            "Sale status consistency",

            sale.status,

            expectedStatus

        );

        if (fullyReturned) {

            checkMoney(

                "Fully returned sale refund consistency",

                refunded,

                sale.total

            );

        }

        if (sale.customer) {

            check(

                "Member sale loyalty processed",

                sale.loyaltyProcessed,

                true

            );

            check(

                "Member sale loyalty balance arithmetic",

                sale.loyaltyBalanceBefore -
                    sale.loyaltyPointsRedeemed +
                    sale.loyaltyPointsEarned,

                sale.loyaltyBalanceAfter

            );

        }

    }

    for (const record of records.returns) {

        checkMoney(

            "Return refund calculation",

            record.refundSubtotal + record.refundTax,

            record.refundTotal

        );

        const originalSale = records.sales.find(

            sale => sameId(sale._id, record.sale)

        );

        check(

            "Return references an existing sale",

            Boolean(originalSale),

            true

        );

        if (record.customer) {

            check(

                "Member return loyalty processed",

                record.loyaltyProcessed,

                true

            );

            check(

                "Member return balance arithmetic",

                record.loyaltyBalanceBefore -
                    record.loyaltyPointsReversed +
                    record.loyaltyPointsRestored,

                record.loyaltyBalanceAfter

            );

        }

    }

}


// ==========================================
// VERIFY CUSTOMER LOYALTY ACCOUNTS
// ==========================================

function verifyCustomers(records) {

    heading("CUSTOMER LOYALTY CONSISTENCY");

    for (const customer of records.customers) {

        const transactions =
            records.loyaltyTransactions.filter(

                transaction => sameId(

                    transaction.customer,

                    customer._id

                )

            );

        const customerSales = records.sales.filter(

            sale => sameId(sale.customer, customer._id)

        );

        const customerReturns = records.returns.filter(

            record =>
                sameId(record.customer, customer._id) &&
                record.status === "completed"

        );

        const ledgerBalance = transactions.reduce(

            (sum, transaction) =>
                sum + transaction.pointsChange,

            0

        );

        const lifetimePoints = transactions

            .filter(transaction =>
                transaction.transactionType === "EARN"
            )

            .reduce(

                (sum, transaction) =>
                    sum + transaction.pointsChange,

                0

            );

        const grossEligibleSpending = customerSales.reduce(

            (sum, sale) =>
                sum +
                sale.subtotal -
                (sale.loyaltyDiscount || 0),

            0

        );

        const refundedEligibleSpending =
            customerReturns.reduce(

                (sum, record) =>
                    sum + record.refundSubtotal,

                0

            );

        check(

            customer.name + " ledger balance",

            ledgerBalance,

            customer.loyaltyPoints

        );

        check(

            customer.name + " lifetime points",

            lifetimePoints,

            customer.lifetimePoints

        );

        check(

            customer.name + " historical purchase count",

            customerSales.length,

            customer.totalPurchases

        );

        checkMoney(

            customer.name + " net eligible spending",

            grossEligibleSpending -
                refundedEligibleSpending,

            customer.totalSpent

        );

        console.table({

            customer: customer.name,

            balance: customer.loyaltyPoints,

            lifetimePoints: customer.lifetimePoints,

            totalSpent: customer.totalSpent,

            totalPurchases: customer.totalPurchases,

            ledgerTransactions: transactions.length

        });

    }

    for (const transaction of records.loyaltyTransactions) {

        check(

            "Loyalty ledger arithmetic",

            transaction.previousBalance +
                transaction.pointsChange,

            transaction.newBalance

        );

        check(

            "Loyalty customer reference",

            records.customers.some(

                customer => sameId(

                    customer._id,

                    transaction.customer

                )

            ),

            true

        );

        check(

            "Loyalty sale reference",

            records.sales.some(

                sale => sameId(

                    sale._id,

                    transaction.sale

                )

            ),

            true

        );

        if (transaction.returnRecord) {

            check(

                "Loyalty return reference",

                records.returns.some(

                    record => sameId(

                        record._id,

                        transaction.returnRecord

                    )

                ),

                true

            );

        }

    }

}


// ==========================================
// VERIFY EXPECTED CUSTOMER STATE
// ==========================================

function verifyJohn(records, expected) {

    const john = records.customers.find(

        customer => customer.phone === "4165550101"

    );

    assert.ok(john, "John Smith not found");

    check("John loyalty balance", john.loyaltyPoints, 0);

    check(

        "John lifetime points",

        john.lifetimePoints,

        expected.lifetimePoints

    );

    check(

        "John purchase count",

        john.totalPurchases,

        expected.purchases

    );

    checkMoney(

        "John net eligible spending",

        john.totalSpent,

        0

    );

}


// ==========================================
// MAIN READ-ONLY CONSISTENCY TEST
// ==========================================

async function runTests() {

    let testConnection;

    let originalConnection;

    try {

        heading("FINAL LOYALTY DATABASE CONSISTENCY TEST");

        testConnection = await openDatabase(TEST_DATABASE);

        originalConnection =
            await openDatabase(ORIGINAL_DATABASE);

        const testModels = getModels(testConnection);

        const originalModels = getModels(originalConnection);


        // ======================================
        // VERIFY TEST DATABASE
        // ======================================

        heading("VERIFYING ISOLATED TEST DATABASE");

        const testRecords = await getRecords(testModels);

        const testCounts = verifyCounts(testRecords, {

            products: 10,

            employees: 3,

            customers: 3,

            sales: 7,

            returns: 9,

            loyaltyTransactions: 16,

            stockBatches: 10,

            stockMovements: 38,

            totalInventory: 450

        });

        verifyInventory(testRecords);

        verifySalesAndReturns(testRecords);

        verifyCustomers(testRecords);

        verifyJohn(testRecords, {

            lifetimePoints: 319,

            purchases: 5

        });


        // ======================================
        // VERIFY ORIGINAL DATABASE
        // ======================================

        heading("VERIFYING ORIGINAL APPLICATION DATABASE");

        const originalRecords =
            await getRecords(originalModels);

        const originalCounts = verifyCounts(originalRecords, {

            products: 10,

            employees: 3,

            customers: 3,

            sales: 2,

            returns: 3,

            loyaltyTransactions: 0,

            stockBatches: 10,

            stockMovements: 17,

            totalInventory: 450

        });

        verifyInventory(originalRecords);

        verifySalesAndReturns(originalRecords);

        verifyCustomers(originalRecords);

        verifyJohn(originalRecords, {

            lifetimePoints: 0,

            purchases: 0

        });


        // ======================================
        // COMPARE BOTH DATABASES
        // ======================================

        heading("FINAL DATABASE COMPARISON");

        const comparison = Object.keys(originalCounts).map(

            key => ({

                collection: key,

                original: originalCounts[key],

                test: testCounts[key]

            })

        );

        console.table(comparison);


        // ======================================
        // COMPARE PRODUCT INVENTORY
        // ======================================

        heading("PRODUCT INVENTORY COMPARISON");

        for (const product of originalRecords.products) {

            const testProduct = testRecords.products.find(

                item => item.sku === product.sku

            );

            assert.ok(testProduct, "Missing test product");

            check(

                product.name + " inventory restored",

                testProduct.quantity,

                product.quantity

            );

        }


        // ======================================
        // FINAL RESULTS
        // ======================================

        heading("FINAL LOYALTY CONSISTENCY TEST PASSED");

        console.log("Passed:", passed);

        console.log("Failed: 0");

        console.log("Original database baseline verified.");

        console.log("Test database consistency verified.");

        console.log("No business records modified.");

    } catch (error) {

        heading("FINAL CONSISTENCY TEST FAILED");

        console.error("Passed before failure:", passed);

        console.error(error.stack || error.message);

        process.exitCode = 1;

    } finally {

        if (testConnection) {

            await testConnection.close();

        }

        if (originalConnection) {

            await originalConnection.close();

        }

        console.log("\nDatabase connections closed.");

    }

}

runTests();
