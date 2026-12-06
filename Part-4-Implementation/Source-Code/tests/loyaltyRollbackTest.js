
const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("../models/role");

const Employee = require("../models/employee");
const Product = require("../models/product");
const Customer = require("../models/customer");
const Sale = require("../models/sale");
const Return = require("../models/return");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

const LoyaltyTransaction =
    require("../models/loyaltyTransaction");

const stockSubject =
    require("../patterns/stockObserver");

const salesService =
    require("../services/salesService");

const returnService =
    require("../services/returnService");


// ==========================================
// ISOLATED DATABASE CONFIGURATION
// ==========================================

const TEST_DATABASE = "smallMartAutomationTest";

const TEST_URI =
    "mongodb://127.0.0.1:27017/" +
    TEST_DATABASE +
    "?replicaSet=rs0";

let passed = 0;


// ==========================================
// ASSERTION HELPERS
// ==========================================

function check(description, actual, expected) {

    assert.equal(actual, expected, description);

    passed++;

    console.log(`PASS: ${description}`);

}

function heading(message) {

    console.log("\n==========================================");
    console.log(message);
    console.log("==========================================\n");

}


// ==========================================
// CAPTURE BUSINESS RECORDS
// ==========================================

async function getSnapshot() {

    return {

        products: await Product.find()
            .sort({ _id: 1 }).lean(),

        customers: await Customer.find()
            .sort({ _id: 1 }).lean(),

        sales: await Sale.find()
            .sort({ _id: 1 }).lean(),

        returns: await Return.find()
            .sort({ _id: 1 }).lean(),

        stockBatches: await StockBatch.find()
            .sort({ _id: 1 }).lean(),

        stockMovements: await StockMovement.find()
            .sort({ _id: 1 }).lean(),

        loyaltyTransactions:
            await LoyaltyTransaction.find()
                .sort({ _id: 1 }).lean()

    };

}


// ==========================================
// VERIFY COMPLETE DATABASE ROLLBACK
// ==========================================

function verifySnapshot(before, after) {

    for (const collection of Object.keys(before)) {

        assert.deepEqual(

            after[collection],

            before[collection],

            `${collection} changed unexpectedly`

        );

        passed++;

        console.log(
            `PASS: ${collection} records unchanged`
        );

    }

}


// ==========================================
// MAIN ROLLBACK TEST
// ==========================================

async function runTests() {

    try {

        heading("LOYALTY TRANSACTION ROLLBACK TEST");

        await mongoose.connect(TEST_URI);

        check(
            "Connected to isolated test database",
            mongoose.connection.name,
            TEST_DATABASE
        );

        const hello = await mongoose.connection.db
            .admin()
            .command({ hello: 1 });

        check(
            "Replica set verified",
            hello.setName,
            "rs0"
        );

        check(
            "MongoDB PRIMARY verified",
            hello.isWritablePrimary,
            true
        );


        // ======================================
        // VERIFY CASHIER AND CUSTOMER
        // ======================================

        const cashier = await Employee.findOne({

            email: "cashier@smallmart.com",

            status: "active"

        }).populate("role");

        assert.ok(cashier, "Cashier missing");

        check(
            "Cashier authorization",
            cashier.role.name,
            "cashier"
        );

        const customer = await Customer.findOne({

            phone: "4165550101",

            status: "active"

        });

        assert.ok(customer, "Customer missing");

        check(
            "Customer loyalty balance",
            customer.loyaltyPoints,
            0
        );

        check(
            "Customer lifetime points",
            customer.lifetimePoints,
            294
        );

        check(
            "Customer purchase count",
            customer.totalPurchases,
            4
        );

        check(
            "Customer spending",
            customer.totalSpent,
            0
        );


        // ======================================
        // VERIFY INITIAL DATABASE STATE
        // ======================================

        const initial = await getSnapshot();

        check("Initial products", initial.products.length, 10);

        check("Initial customers", initial.customers.length, 3);

        check("Initial sales", initial.sales.length, 6);

        check("Initial returns", initial.returns.length, 8);

        check(
            "Initial loyalty transactions",
            initial.loyaltyTransactions.length,
            14
        );

        check(
            "Initial stock batches",
            initial.stockBatches.length,
            10
        );

        check(
            "Initial stock movements",
            initial.stockMovements.length,
            36
        );

        const rice = await Product.findOne({

            sku: "P004",

            status: "active"

        });

        assert.ok(rice, "Rice product missing");

        check("Initial rice inventory", rice.quantity, 50);


        // ======================================
        // TEST A: FAILURE AFTER SALE WRITES
        // ======================================

        heading("TEST A: SALE TRANSACTION ROLLBACK");

        const originalCreate =
            LoyaltyTransaction.create;

        const originalNotify =
            stockSubject.notify;

        let failureInjected = false;

        let observerCalls = 0;

        const injectedError =
            "SIMULATED_LOYALTY_DATABASE_FAILURE";

        try {

            // Count observer notifications.

            stockSubject.notify = async function (...args) {

                observerCalls++;

                return originalNotify.apply(this, args);

            };


            // Simulate a failure after the loyalty
            // transaction record has been inserted.

            LoyaltyTransaction.create =
                async function (...args) {

                    const options = args[1];

                    assert.ok(
                        options?.session?.inTransaction(),
                        "Loyalty write is outside a transaction"
                    );

                    const result =
                        await originalCreate.apply(this, args);

                    const session = options.session;

                    // Verify that inventory was already
                    // deducted inside the transaction.

                    const pendingProduct =
                        await Product.findById(rice._id)
                            .session(session);

                    assert.equal(
                        pendingProduct.quantity,
                        48
                    );

                    // Verify that the sale was already
                    // inserted inside the transaction.

                    const pendingSales =
                        await Sale.countDocuments()
                            .session(session);

                    assert.equal(pendingSales, 7);

                    // Verify the loyalty ledger write.

                    const pendingLedger =
                        await LoyaltyTransaction.countDocuments()
                            .session(session);

                    assert.equal(pendingLedger, 15);

                    failureInjected = true;

                    console.log(
                        "CONFIRMED: Inventory, sale and loyalty writes occurred."
                    );

                    throw new Error(injectedError);

                };


            await assert.rejects(

                () => salesService.processSale({

                    items: [

                        {
                            productId: String(rice._id),

                            quantity: 2
                        }

                    ],

                    customerId: String(customer._id),

                    redeemPoints: 0,

                    paymentMethod: "cash",

                    amountPaid: 30

                }, cashier._id),

                error => error.message === injectedError

            );

            passed++;

            console.log(
                "PASS: Simulated database failure propagated"
            );

        } finally {

            // Always restore original methods.

            LoyaltyTransaction.create =
                originalCreate;

            stockSubject.notify =
                originalNotify;

        }

        check(
            "Failure injected after database writes",
            failureInjected,
            true
        );

        check(
            "No observer notification for aborted sale",
            observerCalls,
            0
        );

        const afterFailedSale = await getSnapshot();

        verifySnapshot(initial, afterFailedSale);

        console.log("\nTEST A PASSED");


        // ======================================
        // TEST B: FAILURE DURING RETURN
        // ======================================

        heading("TEST B: RETURN TRANSACTION ROLLBACK");

        // Create a valid temporary member purchase.
        // This transaction is intentionally committed.

        const temporarySale =
            await salesService.processSale({

                items: [

                    {
                        productId: String(rice._id),

                        quantity: 2
                    }

                ],

                customerId: String(customer._id),

                redeemPoints: 0,

                paymentMethod: "cash",

                amountPaid: 30

            }, cashier._id);

        console.log(
            "Temporary test sale:",
            temporarySale.saleId
        );

        const savedSale =
            await Sale.findById(temporarySale._id);

        check(
            "Temporary sale completed",
            savedSale.status,
            "completed"
        );

        check(
            "Temporary sale earned points",
            savedSale.loyaltyPointsEarned,
            25
        );

        const beforeFailedReturn = await getSnapshot();

        const returnRequest = {

            saleId: String(savedSale._id),

            items: savedSale.items.map(item => ({

                saleItemId: String(item._id),

                quantity: item.quantity,

                reason: "Transaction rollback integration test",

                condition: "sellable"

            }))

        };

        let returnFailureInjected = false;

        let returnObserverCalls = 0;

        const returnError =
            "SIMULATED_RETURN_LOYALTY_FAILURE";

        try {

            stockSubject.notify = async function (...args) {

                returnObserverCalls++;

                return originalNotify.apply(this, args);

            };

            LoyaltyTransaction.create =
                async function (...args) {

                    const options = args[1];

                    assert.ok(
                        options?.session?.inTransaction(),
                        "Return loyalty write is outside a transaction"
                    );

                    const result =
                        await originalCreate.apply(this, args);

                    const session = options.session;

                    const pendingProduct =
                        await Product.findById(rice._id)
                            .session(session);

                    assert.equal(
                        pendingProduct.quantity,
                        50
                    );

                    const pendingSale =
                        await Sale.findById(savedSale._id)
                            .session(session);

                    assert.equal(
                        pendingSale.status,
                        "returned"
                    );

                    const pendingReturns =
                        await Return.countDocuments()
                            .session(session);

                    assert.equal(
                        pendingReturns,
                        beforeFailedReturn.returns.length + 1
                    );

                    const pendingLedger =
                        await LoyaltyTransaction.countDocuments()
                            .session(session);

                    assert.equal(
                        pendingLedger,
                        beforeFailedReturn
                            .loyaltyTransactions.length + 1
                    );

                    returnFailureInjected = true;

                    console.log(
                        "CONFIRMED: Stock restoration, return and loyalty writes occurred."
                    );

                    throw new Error(returnError);

                };

            await assert.rejects(

                () => returnService.processReturn(

                    returnRequest,

                    cashier._id

                ),

                error => error.message === returnError

            );

            passed++;

            console.log(
                "PASS: Simulated return failure propagated"
            );

        } finally {

            LoyaltyTransaction.create =
                originalCreate;

            stockSubject.notify =
                originalNotify;

        }

        check(
            "Return failure injected after database writes",
            returnFailureInjected,
            true
        );

        check(
            "No observer notification for aborted return",
            returnObserverCalls,
            0
        );

        const afterFailedReturn = await getSnapshot();

        verifySnapshot(

            beforeFailedReturn,

            afterFailedReturn

        );

        console.log("\nTEST B PASSED");


        // ======================================
        // TEST C: RETRY SUCCESSFULLY
        // ======================================

        heading("TEST C: SUCCESSFUL RETURN AFTER FAILURE");

        const completedReturn =
            await returnService.processReturn(

                returnRequest,

                cashier._id

            );

        assert.ok(completedReturn, "Return not completed");

        check(
            "Return successfully completed",
            completedReturn.status,
            "completed"
        );

        check(
            "Earned points reversed",
            completedReturn.loyaltyPointsReversed,
            25
        );

        check(
            "Final loyalty balance",
            completedReturn.loyaltyBalanceAfter,
            0
        );

        const finalCustomer =
            await Customer.findById(customer._id);

        check(
            "Customer balance restored",
            finalCustomer.loyaltyPoints,
            0
        );

        check(
            "Customer spending restored",
            finalCustomer.totalSpent,
            0
        );

        check(
            "Historical lifetime points preserved",
            finalCustomer.lifetimePoints,
            319
        );

        check(
            "Historical purchase count",
            finalCustomer.totalPurchases,
            5
        );

        const finalRice =
            await Product.findById(rice._id);

        check(
            "Rice inventory restored",
            finalRice.quantity,
            50
        );

        const finalSale =
            await Sale.findById(savedSale._id);

        check(
            "Temporary sale fully returned",
            finalSale.status,
            "returned"
        );

        console.log("\nTEST C PASSED");


        // ======================================
        // FINAL DATABASE CONSISTENCY
        // ======================================

        heading("FINAL DATABASE CONSISTENCY");

        const final = await getSnapshot();

        check(
            "Final product count",
            final.products.length,
            10
        );

        check(
            "Final customer count",
            final.customers.length,
            3
        );

        check(
            "Final sales count",
            final.sales.length,
            7
        );

        check(
            "Final return count",
            final.returns.length,
            9
        );

        check(
            "Final loyalty transaction count",
            final.loyaltyTransactions.length,
            16
        );

        check(
            "Final stock movement count",
            final.stockMovements.length,
            38
        );

        check(
            "Final stock batch count",
            final.stockBatches.length,
            10
        );

        check(
            "Final total inventory",
            final.products.reduce(
                (sum, product) =>
                    sum + product.quantity,
                0
            ),
            450
        );

        check(
            "Customer ledger balance consistency",
            final.loyaltyTransactions
                .filter(transaction =>
                    String(transaction.customer) ===
                    String(customer._id)
                )
                .reduce(
                    (sum, transaction) =>
                        sum + transaction.pointsChange,
                    0
                ),
            finalCustomer.loyaltyPoints
        );


        // ======================================
        // FINAL SUMMARY
        // ======================================

        heading("FINAL CUSTOMER ACCOUNT");

        console.table({

            customer: finalCustomer.name,

            loyaltyPoints: finalCustomer.loyaltyPoints,

            lifetimePoints: finalCustomer.lifetimePoints,

            totalSpent: finalCustomer.totalSpent,

            totalPurchases: finalCustomer.totalPurchases

        });

        console.log("\nFINAL DATABASE COUNTS:");

        console.table({

            products: final.products.length,

            customers: final.customers.length,

            sales: final.sales.length,

            returns: final.returns.length,

            loyaltyTransactions:
                final.loyaltyTransactions.length,

            stockBatches: final.stockBatches.length,

            stockMovements: final.stockMovements.length

        });

        heading("LOYALTY TRANSACTION ROLLBACK TEST PASSED");

        console.log("Passed:", passed);

        console.log("Failed: 0");

    } catch (error) {

        heading("LOYALTY TRANSACTION ROLLBACK TEST FAILED");

        console.error("Passed before failure:", passed);

        console.error(error.stack || error.message);

        console.error(
            "Do not rerun until the database state is verified."
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nDatabase connection closed.");

    }

}

runTests();
