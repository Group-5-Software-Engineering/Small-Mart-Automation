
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

const returnService =
    require("../services/returnService");


// ==========================================
// TEST DATABASE CONFIGURATION
// ==========================================

const TEST_DATABASE = "smallMartAutomationTest";

const TEST_URI =
    "mongodb://127.0.0.1:27017/" +
    TEST_DATABASE +
    "?replicaSet=rs0";

const FIRST_SALE_ID =
    "SALE-20261203-33323dac-fb59-4fd0-a17a-216f41323741";

const SECOND_SALE_ID =
    "SALE-20261203-f2542b41-2bde-4134-a94b-de58a883bd16";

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


// ==========================================
// DATABASE HELPERS
// ==========================================

async function getCounts() {

    return {

        products: await Product.countDocuments(),

        customers: await Customer.countDocuments(),

        sales: await Sale.countDocuments(),

        returns: await Return.countDocuments(),

        loyaltyTransactions:
            await LoyaltyTransaction.countDocuments(),

        stockBatches:
            await StockBatch.countDocuments(),

        stockMovements:
            await StockMovement.countDocuments()

    };

}

async function getTotalInventory() {

    const products = await Product.find();

    return products.reduce(
        (sum, product) => sum + product.quantity,
        0
    );

}

async function checkStock(sku, expectedQuantity) {

    const product = await Product.findOne({ sku });

    assert.ok(product, `Missing product ${sku}`);

    check(
        `${product.name} inventory`,
        product.quantity,
        expectedQuantity
    );

    const batches = await StockBatch.find({
        product: product._id
    });

    const batchQuantity = batches.reduce(
        (sum, batch) => sum + batch.quantity,
        0
    );

    check(
        `${product.name} batch consistency`,
        batchQuantity,
        expectedQuantity
    );

}


// ==========================================
// PREPARE RETURN ITEMS
// ==========================================

function createReturnItem(sale, sku, quantity) {

    const item = sale.items.find(
        item => item.sku === sku
    );

    assert.ok(item, `Missing sale item ${sku}`);

    return {

        saleItemId: String(item._id),

        quantity,

        reason: "Member return integration test",

        condition: "sellable"

    };

}


// ==========================================
// VERIFY CUSTOMER ACCOUNT
// ==========================================

async function verifyCustomer(
    customerId,
    expectedBalance,
    expectedSpent
) {

    const customer = await Customer.findById(customerId);

    check(
        "Customer loyalty balance",
        customer.loyaltyPoints,
        expectedBalance
    );

    check(
        "Customer lifetime points",
        customer.lifetimePoints,
        160
    );

    checkMoney(
        "Customer total spending",
        customer.totalSpent,
        expectedSpent
    );

    return customer;

}


// ==========================================
// VERIFY RETURN RECORD
// ==========================================

async function verifyReturn(
    returnId,
    sale,
    customer,
    expected
) {

    const record = await Return.findById(returnId);

    assert.ok(record, "Return record not saved");

    check(
        "Return status",
        record.status,
        "completed"
    );

    check(
        "Original sale reference",
        String(record.sale),
        String(sale._id)
    );

    check(
        "Customer reference",
        String(record.customer),
        String(customer._id)
    );

    check(
        "Customer name snapshot",
        record.customerName,
        customer.name
    );

    check(
        "Membership ID snapshot",
        record.customerMembershipId,
        customer.customerId
    );

    checkMoney(
        "Refund subtotal",
        record.refundSubtotal,
        expected.subtotal
    );

    checkMoney(
        "Refund tax",
        record.refundTax,
        expected.tax
    );

    checkMoney(
        "Total refund",
        record.refundTotal,
        expected.total
    );

    checkMoney(
        "Returned loyalty discount",
        record.loyaltyDiscountReturned,
        expected.discount
    );

    check(
        "Earned points reversed",
        record.loyaltyPointsReversed,
        expected.reversed
    );

    check(
        "Redeemed points restored",
        record.loyaltyPointsRestored,
        expected.restored
    );

    check(
        "Previous loyalty balance",
        record.loyaltyBalanceBefore,
        expected.before
    );

    check(
        "New loyalty balance",
        record.loyaltyBalanceAfter,
        expected.after
    );

    check(
        "Loyalty processing confirmed",
        record.loyaltyProcessed,
        true
    );

    check(
        "Refund payment method",
        record.refundMethod,
        sale.paymentMethod
    );

    check(
        "Returned item quantity",
        record.items.reduce(
            (sum, item) => sum + item.quantity,
            0
        ),
        expected.quantity
    );

    check(
        "Restocked item quantity",
        record.items.reduce(
            (sum, item) => sum + item.restockedQuantity,
            0
        ),
        expected.quantity
    );

    const savedSale = await Sale.findById(sale._id);

    check(
        "Updated original sale status",
        savedSale.status,
        expected.saleStatus
    );

    checkMoney(
        "Original sale total preserved",
        savedSale.total,
        sale.total
    );

    console.log("\nRETURN SUMMARY:");

    console.table({

        returnId: record.returnId,

        saleId: record.saleId,

        refundSubtotal: record.refundSubtotal,

        discountReturned:
            record.loyaltyDiscountReturned,

        refundTax: record.refundTax,

        refundTotal: record.refundTotal,

        pointsReversed:
            record.loyaltyPointsReversed,

        pointsRestored:
            record.loyaltyPointsRestored,

        balanceBefore:
            record.loyaltyBalanceBefore,

        balanceAfter:
            record.loyaltyBalanceAfter,

        saleStatus: savedSale.status

    });

    return record;

}


// ==========================================
// VERIFY LOYALTY TRANSACTIONS
// ==========================================

async function verifyLedger(record, expected) {

    const transactions =
        await LoyaltyTransaction.find({

            returnRecord: record._id

        });

    const expectedCount =
        Number(expected.reversed > 0) +
        Number(expected.restored > 0);

    check(
        "Return loyalty transaction count",
        transactions.length,
        expectedCount
    );

    if (expected.reversed > 0) {

        const reversal = transactions.find(

            transaction =>
                transaction.transactionType ===
                "RETURN_REVERSAL"

        );

        assert.ok(reversal, "Reversal record missing");

        check(
            "Reversal ledger points",
            reversal.pointsChange,
            -expected.reversed
        );

    }

    if (expected.restored > 0) {

        const restoration = transactions.find(

            transaction =>
                transaction.transactionType ===
                "REDEMPTION_RESTORE"

        );

        assert.ok(restoration, "Restoration record missing");

        check(
            "Restoration ledger points",
            restoration.pointsChange,
            expected.restored
        );

    }

    check(
        "Net loyalty adjustment",
        transactions.reduce(
            (sum, transaction) =>
                sum + transaction.pointsChange,
            0
        ),
        expected.restored - expected.reversed
    );

    for (const transaction of transactions) {

        check(
            "Ledger customer reference",
            String(transaction.customer),
            String(record.customer)
        );

        check(
            "Ledger sale reference",
            String(transaction.sale),
            String(record.sale)
        );

        check(
            "Ledger balance arithmetic",
            transaction.previousBalance +
                transaction.pointsChange,
            transaction.newBalance
        );

    }

}


// ==========================================
// VERIFY STOCK MOVEMENTS
// ==========================================

async function verifyMovements(record, quantity) {

    const movements = await StockMovement.find({

        referenceId: record.returnId,

        movementType: "RETURN"

    });

    check(
        "Return stock movement count",
        movements.length,
        record.items.length
    );

    check(
        "Total inventory restoration",
        movements.reduce(
            (sum, movement) =>
                sum + movement.quantityDelta,
            0
        ),
        quantity
    );

    for (const movement of movements) {

        check(
            "Stock movement quantity consistency",
            movement.previousQuantity +
                movement.quantityDelta,
            movement.newQuantity
        );

    }

}


// ==========================================
// MAIN INTEGRATION TEST
// ==========================================

async function runTests() {

    try {

        heading("MEMBER RETURN INTEGRATION TEST");

        await mongoose.connect(TEST_URI);

        check(
            "Connected to isolated test database",
            mongoose.connection.name,
            TEST_DATABASE
        );

        const hello = await mongoose.connection.db
            .admin()
            .command({ hello: 1 });

        check("Replica set verified", hello.setName, "rs0");

        check(
            "MongoDB PRIMARY verified",
            hello.isWritablePrimary,
            true
        );


        // ======================================
        // VERIFY CUSTOMER AND CASHIER
        // ======================================

        const cashier = await Employee.findOne({

            email: "cashier@smallmart.com",

            status: "active"

        }).populate("role");

        assert.ok(cashier, "Cashier not found");

        check(
            "Cashier authorization",
            cashier.role.name,
            "cashier"
        );

        const customer = await Customer.findOne({

            phone: "4165550101",

            status: "active"

        });

        assert.ok(customer, "Customer not found");

        check("Customer name", customer.name, "John Smith");

        check(
            "Initial loyalty balance",
            customer.loyaltyPoints,
            60
        );

        check(
            "Initial lifetime points",
            customer.lifetimePoints,
            160
        );

        check(
            "Initial purchase count",
            customer.totalPurchases,
            2
        );

        checkMoney(
            "Initial customer spending",
            customer.totalSpent,
            161.29
        );


        // ======================================
        // VERIFY ORIGINAL SALES
        // ======================================

        const firstSale = await Sale.findOne({

            saleId: FIRST_SALE_ID

        });

        const secondSale = await Sale.findOne({

            saleId: SECOND_SALE_ID

        });

        assert.ok(firstSale, "First sale not found");
        assert.ok(secondSale, "Second sale not found");

        for (const sale of [firstSale, secondSale]) {

            check(
                "Original sale customer",
                String(sale.customer),
                String(customer._id)
            );

            check(
                "Original sale status",
                sale.status,
                "completed"
            );

            check(
                "Original sale loyalty confirmed",
                sale.loyaltyProcessed,
                true
            );

        }

        const previousMemberReturns = await Return.countDocuments({

            sale: {
                $in: [firstSale._id, secondSale._id]
            }

        });

        check(
            "No previous member returns",
            previousMemberReturns,
            0
        );


        // ======================================
        // VERIFY INITIAL DATABASE STATE
        // ======================================

        const beforeCounts = await getCounts();

        check("Initial sales count", beforeCounts.sales, 4);

        check("Initial return count", beforeCounts.returns, 3);

        check(
            "Initial loyalty transaction count",
            beforeCounts.loyaltyTransactions,
            3
        );

        check(
            "Initial stock movement count",
            beforeCounts.stockMovements,
            22
        );

        check(
            "Initial total inventory",
            await getTotalInventory(),
            429
        );

        await checkStock("P004", 40);
        await checkStock("P001", 25);
        await checkStock("P006", 89);


        // ======================================
        // TEST A: PARTIAL MEMBER RETURN
        // ======================================

        heading("TEST A: PARTIAL COCA-COLA RETURN");

        const expectedA = {

            subtotal: 4.28,

            tax: 0.56,

            total: 4.84,

            discount: 0.70,

            reversed: 4,

            restored: 14,

            before: 60,

            after: 70,

            quantity: 2,

            saleStatus: "partiallyReturned"

        };

        const resultA = await returnService.processReturn({

            saleId: String(secondSale._id),

            items: [

                createReturnItem(
                    secondSale,
                    "P006",
                    2
                )

            ]

        }, cashier._id);

        const recordA = await verifyReturn(
            resultA._id,
            secondSale,
            customer,
            expectedA
        );

        await verifyLedger(recordA, expectedA);

        await verifyMovements(recordA, 2);

        await verifyCustomer(
            customer._id,
            70,
            157.01
        );

        await checkStock("P006", 91);

        check(
            "Inventory after partial return",
            await getTotalInventory(),
            431
        );

        console.log("\nTEST A PASSED");


        // ======================================
        // TEST B: COMPLETE SECOND SALE RETURN
        // ======================================

        heading("TEST B: COMPLETE SECOND SALE RETURN");

        const refreshedSecondSale =
            await Sale.findById(secondSale._id);

        const expectedB = {

            subtotal: 26.66,

            tax: 0.55,

            total: 27.21,

            discount: 4.30,

            reversed: 26,

            restored: 86,

            before: 70,

            after: 130,

            quantity: 4,

            saleStatus: "returned"

        };

        const resultB = await returnService.processReturn({

            saleId: String(secondSale._id),

            items: [

                createReturnItem(
                    refreshedSecondSale,
                    "P006",
                    2
                ),

                createReturnItem(
                    refreshedSecondSale,
                    "P004",
                    2
                )

            ]

        }, cashier._id);

        const recordB = await verifyReturn(
            resultB._id,
            secondSale,
            customer,
            expectedB
        );

        await verifyLedger(recordB, expectedB);

        await verifyMovements(recordB, 4);

        await verifyCustomer(
            customer._id,
            130,
            130.35
        );

        await checkStock("P004", 42);
        await checkStock("P006", 93);

        check(
            "Inventory after second sale return",
            await getTotalInventory(),
            435
        );

        checkMoney(
            "Combined refund equals original payment",
            recordA.refundTotal + recordB.refundTotal,
            secondSale.total
        );

        checkMoney(
            "Combined discount returned",
            recordA.loyaltyDiscountReturned +
                recordB.loyaltyDiscountReturned,
            5
        );

        check(
            "All redeemed points restored",
            recordA.loyaltyPointsRestored +
                recordB.loyaltyPointsRestored,
            100
        );

        check(
            "All second sale earned points reversed",
            recordA.loyaltyPointsReversed +
                recordB.loyaltyPointsReversed,
            30
        );

        console.log("\nTEST B PASSED");


        // ======================================
        // TEST C: FULL FIRST SALE RETURN
        // ======================================

        heading("TEST C: FULL FIRST SALE RETURN");

        const expectedC = {

            subtotal: 130.35,

            tax: 1.29,

            total: 131.64,

            discount: 0,

            reversed: 130,

            restored: 0,

            before: 130,

            after: 0,

            quantity: 15,

            saleStatus: "returned"

        };

        const resultC = await returnService.processReturn({

            saleId: String(firstSale._id),

            items: [

                createReturnItem(firstSale, "P004", 8),

                createReturnItem(firstSale, "P001", 3),

                createReturnItem(firstSale, "P006", 4)

            ]

        }, cashier._id);

        const recordC = await verifyReturn(
            resultC._id,
            firstSale,
            customer,
            expectedC
        );

        await verifyLedger(recordC, expectedC);

        await verifyMovements(recordC, 15);

        const finalCustomer = await verifyCustomer(

            customer._id,

            0,

            0

        );

        await checkStock("P004", 50);
        await checkStock("P001", 28);
        await checkStock("P006", 97);

        check(
            "Original inventory fully restored",
            await getTotalInventory(),
            450
        );

        console.log("\nTEST C PASSED");


        // ======================================
        // VERIFY COMPLETE LOYALTY LIFECYCLE
        // ======================================

        heading("FINAL LOYALTY CONSISTENCY");

        const allTransactions =
            await LoyaltyTransaction.find({

                customer: customer._id

            });

        check(
            "Total customer loyalty transactions",
            allTransactions.length,
            8
        );

        check(
            "Ledger matches final customer balance",
            allTransactions.reduce(
                (sum, transaction) =>
                    sum + transaction.pointsChange,
                0
            ),
            finalCustomer.loyaltyPoints
        );

        checkMoney(
            "All member payments fully refunded",
            recordA.refundTotal +
                recordB.refundTotal +
                recordC.refundTotal,
            firstSale.total + secondSale.total
        );

        const finalFirstSale =
            await Sale.findById(firstSale._id);

        const finalSecondSale =
            await Sale.findById(secondSale._id);

        for (const sale of [
            finalFirstSale,
            finalSecondSale
        ]) {

            check(
                "Sale fully returned",
                sale.status,
                "returned"
            );

            check(
                "Every purchased unit returned",
                sale.items.every(
                    item =>
                        item.returnedQuantity === item.quantity
                ),
                true
            );

        }


        // ======================================
        // VERIFY FINAL DATABASE COUNTS
        // ======================================

        heading("FINAL DATABASE CONSISTENCY");

        const afterCounts = await getCounts();

        check(
            "Product count unchanged",
            afterCounts.products,
            beforeCounts.products
        );

        check(
            "Customer count unchanged",
            afterCounts.customers,
            beforeCounts.customers
        );

        check(
            "Sales count unchanged",
            afterCounts.sales,
            beforeCounts.sales
        );

        check(
            "Three return records created",
            afterCounts.returns,
            beforeCounts.returns + 3
        );

        check(
            "Five loyalty transactions created",
            afterCounts.loyaltyTransactions,
            beforeCounts.loyaltyTransactions + 5
        );

        check(
            "Six stock movements created",
            afterCounts.stockMovements,
            beforeCounts.stockMovements + 6
        );

        check(
            "Stock batch count unchanged",
            afterCounts.stockBatches,
            beforeCounts.stockBatches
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

            totalPurchases: finalCustomer.totalPurchases,

            totalRefunded: Number(

                (
                    recordA.refundTotal +
                    recordB.refundTotal +
                    recordC.refundTotal
                ).toFixed(2)

            )

        });

        console.log("\nFINAL DATABASE COUNTS:");

        console.table(afterCounts);

        heading("MEMBER RETURN INTEGRATION TEST PASSED");

        console.log("Passed:", passed);
        console.log("Failed: 0");

    } catch (error) {

        heading("MEMBER RETURN INTEGRATION TEST FAILED");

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
