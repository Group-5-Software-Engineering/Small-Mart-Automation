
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
const LoyaltyTransaction = require("../models/loyaltyTransaction");

const salesService = require("../services/salesService");
const returnService = require("../services/returnService");


// ==========================================
// TEST DATABASE CONFIGURATION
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

async function verifyCustomer(
    customerId,
    balance,
    lifetimePoints,
    totalSpent,
    purchases
) {

    const customer = await Customer.findById(customerId);

    assert.ok(customer, "Customer missing");

    check(
        "Customer loyalty balance",
        customer.loyaltyPoints,
        balance
    );

    check(
        "Customer lifetime points",
        customer.lifetimePoints,
        lifetimePoints
    );

    checkMoney(
        "Customer eligible spending",
        customer.totalSpent,
        totalSpent
    );

    check(
        "Customer historical purchases",
        customer.totalPurchases,
        purchases
    );

    return customer;

}


// ==========================================
// VERIFY INVENTORY CONSISTENCY
// ==========================================

async function verifyStock(sku, expectedQuantity) {

    const product = await Product.findOne({ sku });

    assert.ok(product, `Missing product ${sku}`);

    check(
        `${product.name} stock`,
        product.quantity,
        expectedQuantity
    );

    const batches = await StockBatch.find({

        product: product._id

    });

    check(
        `${product.name} batch consistency`,
        batches.reduce(
            (sum, batch) => sum + batch.quantity,
            0
        ),
        expectedQuantity
    );

}


// ==========================================
// PREPARE FULL RETURN
// ==========================================

function createFullReturn(sale) {

    return {

        saleId: String(sale._id),

        items: sale.items.map(item => ({

            saleItemId: String(item._id),

            quantity:
                item.quantity -
                (item.returnedQuantity || 0),

            reason: "Negative loyalty balance integration test",

            condition: "sellable"

        })).filter(item => item.quantity > 0)

    };

}


// ==========================================
// DATABASE SNAPSHOT FOR REJECTED CHECKOUT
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
// MAIN INTEGRATION TEST
// ==========================================

async function runTests() {

    try {

        heading("NEGATIVE LOYALTY BALANCE TEST");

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
        // VERIFY CASHIER AND CUSTOMER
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

        check(
            "Customer name",
            customer.name,
            "John Smith"
        );

        await verifyCustomer(
            customer._id,
            0,
            160,
            0,
            2
        );


        // ======================================
        // VERIFY INITIAL DATABASE STATE
        // ======================================

        // These checks also prevent accidental
        // execution after a previous successful run.

        const beforeCounts = await getCounts();

        check("Initial sales count", beforeCounts.sales, 4);

        check("Initial returns count", beforeCounts.returns, 6);

        check(
            "Initial loyalty transaction count",
            beforeCounts.loyaltyTransactions,
            8
        );

        check(
            "Initial stock movement count",
            beforeCounts.stockMovements,
            28
        );

        check(
            "Initial total inventory",
            await getTotalInventory(),
            450
        );

        await verifyStock("P004", 50);
        await verifyStock("P001", 28);
        await verifyStock("P006", 97);


        // ======================================
        // RETRIEVE PRODUCTS
        // ======================================

        const rice = await Product.findOne({
            sku: "P004",
            status: "active"
        });

        const milk = await Product.findOne({
            sku: "P001",
            status: "active"
        });

        const coke = await Product.findOne({
            sku: "P006",
            status: "active"
        });

        assert.ok(rice && milk && coke, "Products missing");

        checkMoney("Rice price", rice.price, 12.99);
        checkMoney("Milk price", milk.price, 5.49);
        checkMoney("Coca-Cola price", coke.price, 2.49);


        // ======================================
        // TEST A: EARN 130 POINTS
        // ======================================

        heading("TEST A: EARN 130 LOYALTY POINTS");

        const saleA = await salesService.processSale({

            items: [

                {
                    productId: String(rice._id),
                    quantity: 8
                },

                {
                    productId: String(milk._id),
                    quantity: 3
                },

                {
                    productId: String(coke._id),
                    quantity: 4
                }

            ],

            customerId: String(customer._id),

            redeemPoints: 0,

            paymentMethod: "cash",

            amountPaid: 150

        }, cashier._id);

        console.log("Sale A:", saleA.saleId);

        checkMoney("Purchase A subtotal", saleA.subtotal, 130.35);

        checkMoney("Purchase A total", saleA.total, 131.64);

        check(
            "Points earned",
            saleA.loyaltyPointsEarned,
            130
        );

        check(
            "Loyalty processed",
            saleA.loyaltyProcessed,
            true
        );

        await verifyCustomer(
            customer._id,
            130,
            290,
            130.35,
            3
        );

        check(
            "Inventory after purchase A",
            await getTotalInventory(),
            435
        );


        // ======================================
        // TEST B: SPEND 100 POINTS
        // ======================================

        heading("TEST B: REDEEM 100 POINTS");

        const saleB = await salesService.processSale({

            items: [

                {
                    productId: String(coke._id),
                    quantity: 4
                }

            ],

            customerId: String(customer._id),

            redeemPoints: 100,

            paymentMethod: "cash",

            amountPaid: 10

        }, cashier._id);

        console.log("Sale B:", saleB.saleId);

        checkMoney("Purchase B subtotal", saleB.subtotal, 9.96);

        checkMoney(
            "Purchase B loyalty discount",
            saleB.loyaltyDiscount,
            5
        );

        checkMoney("Purchase B tax", saleB.tax, 0.64);

        checkMoney("Purchase B total", saleB.total, 5.60);

        checkMoney("Purchase B change", saleB.change, 4.40);

        check(
            "Points redeemed",
            saleB.loyaltyPointsRedeemed,
            100
        );

        check(
            "New points earned",
            saleB.loyaltyPointsEarned,
            4
        );

        await verifyCustomer(
            customer._id,
            34,
            294,
            135.31,
            4
        );

        check(
            "Inventory after purchase B",
            await getTotalInventory(),
            431
        );


        // ======================================
        // TEST C: CREATE NEGATIVE BALANCE
        // ======================================

        heading("TEST C: RETURN ORIGINAL PURCHASE");

        const savedSaleA = await Sale.findById(saleA._id);

        const resultC = await returnService.processReturn(

            createFullReturn(savedSaleA),

            cashier._id

        );

        const returnC = await Return.findById(resultC._id);

        assert.ok(returnC, "Return C missing");

        console.log("Return C:", returnC.returnId);

        checkMoney(
            "Full refund allowed",
            returnC.refundTotal,
            131.64
        );

        check(
            "Earned points reversed",
            returnC.loyaltyPointsReversed,
            130
        );

        check(
            "Redeemed points restored",
            returnC.loyaltyPointsRestored,
            0
        );

        check(
            "Balance before return",
            returnC.loyaltyBalanceBefore,
            34
        );

        check(
            "Negative balance recorded",
            returnC.loyaltyBalanceAfter,
            -96
        );

        check(
            "Return loyalty processing confirmed",
            returnC.loyaltyProcessed,
            true
        );

        const reversal = await LoyaltyTransaction.findOne({

            returnRecord: returnC._id,

            transactionType: "RETURN_REVERSAL"

        });

        assert.ok(reversal, "Reversal ledger missing");

        check(
            "Reversal ledger points",
            reversal.pointsChange,
            -130
        );

        check(
            "Reversal ledger final balance",
            reversal.newBalance,
            -96
        );

        await verifyCustomer(
            customer._id,
            -96,
            294,
            4.96,
            4
        );

        check(
            "Inventory restored after return A",
            await getTotalInventory(),
            446
        );

        const returnedSaleA =
            await Sale.findById(saleA._id);

        check(
            "Original purchase fully returned",
            returnedSaleA.status,
            "returned"
        );


        // ======================================
        // TEST D: REJECT REDEMPTION WITH DEBT
        // ======================================

        heading("TEST D: BLOCK INVALID REDEMPTION");

        const beforeRejectedSale = await getSnapshot();

        await assert.rejects(

            () => salesService.processSale({

                items: [

                    {
                        productId: String(rice._id),
                        quantity: 1
                    }

                ],

                customerId: String(customer._id),

                redeemPoints: 100,

                paymentMethod: "cash",

                amountPaid: 20

            }, cashier._id),

            error => {

                console.log(
                    "Expected rejection:",
                    error.message
                );

                return /point|redeem|redemption|balance/i
                    .test(error.message);

            }

        );

        passed++;

        console.log(
            "PASS: Redemption blocked with negative balance"
        );

        const afterRejectedSale = await getSnapshot();

        assert.deepEqual(

            afterRejectedSale,

            beforeRejectedSale,

            "Rejected checkout modified business records"

        );

        passed++;

        console.log(
            "PASS: Rejected checkout left all business records unchanged"
        );

        await verifyCustomer(
            customer._id,
            -96,
            294,
            4.96,
            4
        );


        // ======================================
        // TEST E: RESTORE REDEEMED POINTS
        // ======================================

        heading("TEST E: RETURN REDEMPTION PURCHASE");

        const savedSaleB = await Sale.findById(saleB._id);

        const resultE = await returnService.processReturn(

            createFullReturn(savedSaleB),

            cashier._id

        );

        const returnE = await Return.findById(resultE._id);

        assert.ok(returnE, "Return E missing");

        console.log("Return E:", returnE.returnId);

        checkMoney(
            "Discount-adjusted refund subtotal",
            returnE.refundSubtotal,
            4.96
        );

        checkMoney(
            "Refund tax",
            returnE.refundTax,
            0.64
        );

        checkMoney(
            "Full refund amount",
            returnE.refundTotal,
            5.60
        );

        checkMoney(
            "Original discount returned",
            returnE.loyaltyDiscountReturned,
            5
        );

        check(
            "Earned points reversed",
            returnE.loyaltyPointsReversed,
            4
        );

        check(
            "Redeemed points restored",
            returnE.loyaltyPointsRestored,
            100
        );

        check(
            "Previous negative balance",
            returnE.loyaltyBalanceBefore,
            -96
        );

        check(
            "Negative balance recovered",
            returnE.loyaltyBalanceAfter,
            0
        );

        check(
            "Return loyalty processing confirmed",
            returnE.loyaltyProcessed,
            true
        );

        const finalCustomer = await verifyCustomer(

            customer._id,

            0,

            294,

            0,

            4

        );

        const returnedSaleB =
            await Sale.findById(saleB._id);

        check(
            "Second purchase fully returned",
            returnedSaleB.status,
            "returned"
        );


        // ======================================
        // FINAL INVENTORY CONSISTENCY
        // ======================================

        heading("FINAL INVENTORY CONSISTENCY");

        await verifyStock("P004", 50);
        await verifyStock("P001", 28);
        await verifyStock("P006", 97);

        check(
            "All original inventory restored",
            await getTotalInventory(),
            450
        );


        // ======================================
        // FINAL LOYALTY CONSISTENCY
        // ======================================

        heading("FINAL LOYALTY CONSISTENCY");

        const transactions =
            await LoyaltyTransaction.find({

                customer: customer._id

            });

        check(
            "Customer loyalty transaction count",
            transactions.length,
            14
        );

        check(
            "Ledger matches final customer balance",
            transactions.reduce(
                (sum, transaction) =>
                    sum + transaction.pointsChange,
                0
            ),
            finalCustomer.loyaltyPoints
        );

        for (const transaction of transactions) {

            check(
                "Ledger balance arithmetic",
                transaction.previousBalance +
                    transaction.pointsChange,
                transaction.newBalance
            );

        }

        checkMoney(
            "Both purchases fully refunded",
            returnC.refundTotal + returnE.refundTotal,
            saleA.total + saleB.total
        );


        // ======================================
        // FINAL DATABASE COUNTS
        // ======================================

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
            "Two new sales created",
            afterCounts.sales,
            beforeCounts.sales + 2
        );

        check(
            "Two new returns created",
            afterCounts.returns,
            beforeCounts.returns + 2
        );

        check(
            "Six new loyalty transactions created",
            afterCounts.loyaltyTransactions,
            beforeCounts.loyaltyTransactions + 6
        );

        check(
            "Eight stock movements created",
            afterCounts.stockMovements,
            beforeCounts.stockMovements + 8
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

            lowestBalance: -96,

            finalBalance: finalCustomer.loyaltyPoints,

            lifetimePoints: finalCustomer.lifetimePoints,

            totalSpent: finalCustomer.totalSpent,

            totalPurchases: finalCustomer.totalPurchases,

            totalRefunded: Number(

                (
                    returnC.refundTotal +
                    returnE.refundTotal
                ).toFixed(2)

            )

        });

        console.log("\nFINAL DATABASE COUNTS:");

        console.table(afterCounts);

        heading("NEGATIVE LOYALTY BALANCE TEST PASSED");

        console.log("Passed:", passed);

        console.log("Failed: 0");

    } catch (error) {

        heading("NEGATIVE LOYALTY BALANCE TEST FAILED");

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
