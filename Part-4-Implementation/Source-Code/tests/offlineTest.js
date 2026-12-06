require("dotenv").config();

const mongoose = require("mongoose");

const assert = require("node:assert/strict");

const { randomUUID } = require("node:crypto");

const Sale = require("../models/sale");

const Product = require("../models/product");

const Employee = require("../models/employee");

const StockBatch = require("../models/stockBatch");

const StockMovement = require("../models/stockMovement");

require("../models/role");

const salesService = require("../services/salesService");

const offlineService = require("../services/offlineService");


// ==========================================
// TEST CONFIGURATION
// ==========================================

const TEST_URI =
    "mongodb://127.0.0.1:27017/" +
    "smallMartAutomationTest?replicaSet=rs0";

let passed = 0;

let failed = 0;


// ==========================================
// TEST UTILITIES
// ==========================================

function toCents(value) {

    return Math.round(Number(value) * 100);

}

async function test(name, callback) {

    try {

        await callback();

        passed++;

        console.log(`[PASS] ${name}`);

    } catch (error) {

        failed++;

        console.error(`[FAIL] ${name}`);

        console.error(`       ${error.message}`);

    }

}

async function getProductQuantity(productId) {

    const product = await Product.findById(productId);

    assert.ok(product, "Product must exist");

    return product.quantity;

}

async function getBatchQuantity(productId) {

    const batches = await StockBatch.find({

        product: productId

    }).lean();

    return batches.reduce(

        (sum, batch) => sum + batch.quantity,

        0

    );

}

async function getDatabaseSnapshot(productId) {

    return {

        quantity: await getProductQuantity(productId),

        batchQuantity: await getBatchQuantity(productId),

        salesCount: await Sale.countDocuments(),

        movementCount: await StockMovement.countDocuments({

            product: productId

        })

    };

}


// ==========================================
// MAIN TEST FUNCTION
// ==========================================

async function runTests() {

    try {

        await mongoose.connect(TEST_URI);


        // Prevent accidental production testing.

        if (
            mongoose.connection.name !==
            "smallMartAutomationTest"
        ) {

            throw new Error(

                "Unsafe database. Tests must use smallMartAutomationTest."

            );

        }

        console.log("\n========================================");

        console.log("OFFLINE SYNCHRONIZATION TEST SUITE");

        console.log("========================================");

        console.log(

            "Database:", mongoose.connection.name

        );


        // ==================================
        // INITIALIZE UNIQUE INDEXES
        // ==================================

        await offlineService.initializeOfflineIndexes();


        // ==================================
        // FIND ACTIVE CASHIER
        // ==================================

        const employees = await Employee.find({

            status: "active"

        }).populate("role");

        const cashier = employees.find(employee =>

            employee.role?.name === "cashier"

        );

        if (!cashier) {

            throw new Error(

                "No active cashier found in the test database."

            );

        }

        const employeeId = cashier._id;


        // ==================================
        // FIND AVAILABLE PRODUCT
        // ==================================

        const products = await salesService.getPOSProducts();

        const product = products.find(item =>

            item.quantity >= 5 &&

            Number.isFinite(Number(item.taxRate))

        );

        if (!product) {

            throw new Error(

                "No available product with sufficient stock."

            );

        }

        const productId = String(product._id);

        const quantity = 2;

        const priceCents = toCents(product.price);

        const subtotalCents = priceCents * quantity;

        const taxCents = Math.round(

            subtotalCents * Number(product.taxRate)

        );

        const totalCents = subtotalCents + taxCents;


        console.log("Cashier:", cashier.name);

        console.log("Product:", product.name);

        console.log("Available stock:", product.quantity);

        console.log(

            "Transaction total:",

            `$${(totalCents / 100).toFixed(2)}`

        );

        console.log("----------------------------------------");


        // ==================================
        // PREPARE VALID TRANSACTION
        // ==================================

        const validTransaction = {

            offlineTransactionId: randomUUID(),

            items: [

                {

                    productId,

                    quantity

                }

            ],

            expectedTotalCents: totalCents,

            paymentMethod: "cash",

            amountPaid: (totalCents + 1000) / 100,

            customerId: null,

            redeemPoints: 0

        };

        const before = await getDatabaseSnapshot(productId);

        const initialStats =
            await offlineService.getSynchronizationStats(

                employeeId

            );

        let synchronizedSale = null;


        // ==================================
        // TEST 1: VALID SYNCHRONIZATION
        // ==================================

        await test(

            "Valid offline transaction synchronized",

            async () => {

                synchronizedSale =
                    await offlineService.synchronizeSale(

                        validTransaction,

                        employeeId

                    );

                assert.ok(synchronizedSale);

                assert.ok(synchronizedSale.saleId);

                assert.equal(

                    synchronizedSale.offlineTransactionId,

                    validTransaction.offlineTransactionId

                );

                assert.equal(

                    toCents(synchronizedSale.total),

                    totalCents

                );

                assert.equal(

                    toCents(synchronizedSale.change),

                    1000

                );

            }

        );


        // ==================================
        // TEST 2: SALE DATABASE RECORD
        // ==================================

        await test(

            "Sale recorded in MongoDB",

            async () => {

                const sale = await Sale.findOne({

                    offlineTransactionId:

                        validTransaction.offlineTransactionId

                });

                assert.ok(sale);

                assert.equal(sale.paymentMethod, "cash");

                assert.equal(sale.status, "completed");

                assert.equal(String(sale.cashier), String(employeeId));

                assert.equal(sale.customer, null);

                assert.equal(sale.loyaltyPointsEarned, 0);

                assert.equal(sale.loyaltyPointsRedeemed, 0);

            }

        );


        // ==================================
        // TEST 3: PRODUCT STOCK DEDUCTION
        // ==================================

        await test(

            "Product stock deducted correctly",

            async () => {

                const currentQuantity =
                    await getProductQuantity(productId);

                assert.equal(

                    currentQuantity,

                    before.quantity - quantity

                );

            }

        );


        // ==================================
        // TEST 4: BATCH STOCK DEDUCTION
        // ==================================

        await test(

            "Stock batch deducted correctly",

            async () => {

                const batchQuantity =
                    await getBatchQuantity(productId);

                assert.equal(

                    batchQuantity,

                    before.batchQuantity - quantity

                );

            }

        );


        // ==================================
        // TEST 5: STOCK MOVEMENT
        // ==================================

        await test(

            "Stock movement recorded correctly",

            async () => {

                assert.ok(synchronizedSale);

                const movements = await StockMovement.find({

                    product: productId,

                    movementType: "SALE",

                    referenceId: synchronizedSale.saleId

                });

                assert.equal(movements.length, 1);

                assert.equal(

                    movements[0].quantityDelta,

                    -quantity

                );

            }

        );


        // ==================================
        // TEST 6: DUPLICATE SYNCHRONIZATION
        // ==================================

        await test(

            "Duplicate synchronization returns existing sale",

            async () => {

                assert.ok(synchronizedSale);

                const duplicate =
                    await offlineService.synchronizeSale(

                        validTransaction,

                        employeeId

                    );

                assert.equal(

                    duplicate.saleId,

                    synchronizedSale.saleId

                );

                assert.equal(

                    duplicate.id,

                    synchronizedSale.id

                );

            }

        );


        // ==================================
        // TEST 7: DUPLICATE SALE PREVENTION
        // ==================================

        await test(

            "Duplicate database sale prevented",

            async () => {

                const count = await Sale.countDocuments({

                    offlineTransactionId:

                        validTransaction.offlineTransactionId

                });

                assert.equal(count, 1);

                assert.equal(

                    await Sale.countDocuments(),

                    before.salesCount + 1

                );

            }

        );


        // ==================================
        // TEST 8: DUPLICATE STOCK DEDUCTION
        // ==================================

        await test(

            "Duplicate stock deduction prevented",

            async () => {

                const currentQuantity =
                    await getProductQuantity(productId);

                const batchQuantity =
                    await getBatchQuantity(productId);

                assert.equal(

                    currentQuantity,

                    before.quantity - quantity

                );

                assert.equal(

                    batchQuantity,

                    before.batchQuantity - quantity

                );

                const movementCount =
                    await StockMovement.countDocuments({

                        product: productId

                    });

                assert.equal(

                    movementCount,

                    before.movementCount + 1

                );

            }

        );


        // ==================================
        // TEST 9: MODIFIED DUPLICATE REQUEST
        // ==================================

        await test(

            "Modified duplicate transaction rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        amountPaid:

                            validTransaction.amountPaid + 5

                    }, employeeId)

                );

            }

        );


        // ==================================
        // SNAPSHOT BEFORE NEGATIVE TESTS
        // ==================================

        const beforeInvalidTests =
            await getDatabaseSnapshot(productId);


        // ==================================
        // TEST 10: INVALID TRANSACTION ID
        // ==================================

        await test(

            "Invalid transaction ID rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: "INVALID-ID"

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 11: EMPTY SHOPPING CART
        // ==================================

        await test(

            "Empty shopping cart rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        items: []

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 12: INVALID QUANTITY
        // ==================================

        await test(

            "Negative product quantity rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        items: [

                            {

                                productId,

                                quantity: -5

                            }

                        ]

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 13: FRACTIONAL QUANTITY
        // ==================================

        await test(

            "Fractional product quantity rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        items: [

                            {

                                productId,

                                quantity: 1.5

                            }

                        ]

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 14: INSUFFICIENT STOCK
        // ==================================

        await test(

            "Insufficient stock rejected",

            async () => {

                const currentStock =
                    await getProductQuantity(productId);

                const excessiveQuantity = currentStock + 100;

                const subtotal =

                    excessiveQuantity * priceCents;

                const tax = Math.round(

                    subtotal * Number(product.taxRate)

                );

                const total = subtotal + tax;

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        items: [

                            {

                                productId,

                                quantity: excessiveQuantity

                            }

                        ],

                        expectedTotalCents: total,

                        amountPaid: total / 100

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 15: INCORRECT EXPECTED TOTAL
        // ==================================

        await test(

            "Incorrect expected total rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        expectedTotalCents: totalCents + 100

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 16: INSUFFICIENT PAYMENT
        // ==================================

        await test(

            "Insufficient cash payment rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        amountPaid: 0

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 17: OFFLINE CARD PAYMENT
        // ==================================

        await test(

            "Offline card payment rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        paymentMethod: "card"

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 18: OFFLINE LOYALTY REDEMPTION
        // ==================================

        await test(

            "Offline loyalty redemption rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        redeemPoints: 100

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 19: OFFLINE MEMBER CHECKOUT
        // ==================================

        await test(

            "Offline member checkout rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID(),

                        customerId:

                            new mongoose.Types.ObjectId().toString()

                    }, employeeId)

                );

            }

        );


        // ==================================
        // TEST 20: INVALID CASHIER
        // ==================================

        await test(

            "Unknown cashier rejected",

            async () => {

                await assert.rejects(

                    () => offlineService.synchronizeSale({

                        ...validTransaction,

                        offlineTransactionId: randomUUID()

                    }, new mongoose.Types.ObjectId())

                );

            }

        );


        // ==================================
        // TEST 21: NO PARTIAL DATABASE CHANGES
        // ==================================

        await test(

            "Rejected transactions leave database unchanged",

            async () => {

                const afterInvalidTests =
                    await getDatabaseSnapshot(productId);

                assert.deepEqual(

                    afterInvalidTests,

                    beforeInvalidTests

                );

            }

        );


        // ==================================
        // TEST 22: SYNCHRONIZATION HISTORY
        // ==================================

        await test(

            "Synchronization history contains recorded sale",

            async () => {

                const history =
                    await offlineService.getSynchronizedSales(

                        employeeId

                    );

                assert.ok(

                    history.some(sale =>

                        sale.offlineTransactionId ===

                        validTransaction.offlineTransactionId

                    )

                );

            }

        );


        // ==================================
        // TEST 23: SYNCHRONIZATION STATISTICS
        // ==================================

        await test(

            "Synchronization statistics calculated correctly",

            async () => {

                const stats =
                    await offlineService.getSynchronizationStats(

                        employeeId

                    );

                assert.equal(

                    stats.totalSynchronized,

                    initialStats.totalSynchronized + 1

                );

                assert.equal(

                    stats.totalItems,

                    initialStats.totalItems + quantity

                );

                assert.equal(

                    toCents(stats.totalSalesAmount),

                    toCents(initialStats.totalSalesAmount) +

                    totalCents

                );

            }

        );


        // ==================================
        // TEST SUMMARY
        // ==================================

        console.log("\n========================================");

        console.log("OFFLINE SYNCHRONIZATION TEST RESULTS");

        console.log("========================================");

        console.log(`Passed: ${passed}`);

        console.log(`Failed: ${failed}`);

        console.log(`Total:  ${passed + failed}`);

        console.log("========================================");

        if (failed === 0) {

            console.log(

                "ALL OFFLINE SYNCHRONIZATION TESTS PASSED"

            );

        } else {

            console.log(

                "SOME OFFLINE SYNCHRONIZATION TESTS FAILED"

            );

            process.exitCode = 1;

        }

    } catch (error) {

        console.error("\nTEST EXECUTION FAILED:");

        console.error(error);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nTest database disconnected.");

    }

}

runTests();
