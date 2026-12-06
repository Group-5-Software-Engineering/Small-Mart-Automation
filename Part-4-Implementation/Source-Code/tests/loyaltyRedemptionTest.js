
const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Role = require("../models/role");
const Employee = require("../models/employee");
const Product = require("../models/product");
const Customer = require("../models/customer");
const Sale = require("../models/sale");
const Return = require("../models/return");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");
const LoyaltyTransaction = require("../models/loyaltyTransaction");

const salesService = require("../services/salesService");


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

function checkMoney(description, actual, expected) {

    check(
        description,
        Math.round(actual * 100),
        Math.round(expected * 100)
    );

}


// ==========================================
// DATABASE COUNT HELPERS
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


// ==========================================
// LOYALTY REDEMPTION INTEGRATION TEST
// ==========================================

async function runTests() {

    try {

        console.log("\n==========================================");
        console.log("LOYALTY REDEMPTION INTEGRATION TEST");
        console.log("==========================================\n");


        // ======================================
        // CONNECT TO ISOLATED DATABASE
        // ======================================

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

        check("Customer name", customer.name, "John Smith");


        // ======================================
        // PREVENT REPEATED REDEMPTION TEST
        // ======================================

        const existingRedemption =
            await Sale.exists({

                customer: customer._id,

                loyaltyPointsRedeemed: { $gt: 0 }

            });

        if (existingRedemption) {

            throw new Error(
                "Redemption purchase already exists. " +
                "Do not repeat this test."
            );

        }

        check(
            "Initial loyalty balance",
            customer.loyaltyPoints,
            130
        );

        check(
            "Initial lifetime points",
            customer.lifetimePoints,
            130
        );

        check(
            "Initial purchase count",
            customer.totalPurchases,
            1
        );

        checkMoney(
            "Initial customer spending",
            customer.totalSpent,
            130.35
        );


        // ======================================
        // VERIFY FIRST MEMBER PURCHASE
        // ======================================

        const firstSale = await Sale.findOne({

            customer: customer._id,

            loyaltyPointsEarned: 130,

            loyaltyProcessed: true

        });

        assert.ok(firstSale, "First member sale not found");

        checkMoney(
            "First purchase subtotal",
            firstSale.subtotal,
            130.35
        );


        // ======================================
        // RETRIEVE TEST PRODUCTS
        // ======================================

        const rice = await Product.findOne({
            sku: "P004",
            status: "active"
        });

        const coke = await Product.findOne({
            sku: "P006",
            status: "active"
        });

        assert.ok(rice, "Rice not found");
        assert.ok(coke, "Coca-Cola not found");

        check("Initial rice stock", rice.quantity, 42);

        check("Initial Coca-Cola stock", coke.quantity, 93);

        checkMoney("Rice price", rice.price, 12.99);

        checkMoney("Coca-Cola price", coke.price, 2.49);

        const riceBatch = await StockBatch.findOne({
            batchId: "BATCH-004"
        });

        const cokeBatch = await StockBatch.findOne({
            batchId: "BATCH-006"
        });

        assert.ok(riceBatch, "Rice batch not found");
        assert.ok(cokeBatch, "Coca-Cola batch not found");


        // ======================================
        // CAPTURE INITIAL DATABASE STATE
        // ======================================

        const beforeCounts = await getCounts();

        check("Initial sales count", beforeCounts.sales, 3);

        check(
            "Initial loyalty transaction count",
            beforeCounts.loyaltyTransactions,
            1
        );

        check(
            "Initial stock movement count",
            beforeCounts.stockMovements,
            20
        );

        check(
            "Initial total inventory",
            await getTotalInventory(),
            435
        );


        // ======================================
        // PROCESS REDEMPTION PURCHASE
        // ======================================

        console.log("\nPROCESSING REDEMPTION PURCHASE:\n");

        const saleData = {

            items: [

                {
                    productId: String(rice._id),
                    quantity: 2
                },

                {
                    productId: String(coke._id),
                    quantity: 4
                }

            ],

            paymentMethod: "cash",

            amountPaid: 40,

            customerId: String(customer._id),

            redeemPoints: 100

        };

        const completedSale =
            await salesService.processSale(
                saleData,
                cashier._id
            );

        assert.ok(completedSale, "Sale not returned");

        console.log("Sale ID:", completedSale.saleId);

        console.log(
            "Sale MongoDB ID:",
            String(completedSale._id)
        );

        const savedSale = await Sale.findById(
            completedSale._id
        );

        assert.ok(savedSale, "Sale not saved");


        // ======================================
        // VERIFY SALES RECORD
        // ======================================

        console.log("\nVERIFYING SALES RECORD:\n");

        check("Sale status", savedSale.status, "completed");

        check(
            "Customer reference",
            String(savedSale.customer),
            String(customer._id)
        );

        checkMoney("Gross subtotal", savedSale.subtotal, 35.94);

        checkMoney(
            "Loyalty discount",
            savedSale.loyaltyDiscount,
            5
        );

        checkMoney(
            "Discounted subtotal",
            savedSale.subtotal - savedSale.loyaltyDiscount,
            30.94
        );

        checkMoney("Tax after discount", savedSale.tax, 1.11);

        checkMoney("Final sale total", savedSale.total, 32.05);

        checkMoney("Cash paid", savedSale.amountPaid, 40);

        checkMoney("Cash change", savedSale.change, 7.95);

        check(
            "Points redeemed",
            savedSale.loyaltyPointsRedeemed,
            100
        );

        check(
            "Points earned",
            savedSale.loyaltyPointsEarned,
            30
        );

        check(
            "Previous loyalty balance",
            savedSale.loyaltyBalanceBefore,
            130
        );

        check(
            "Final loyalty balance",
            savedSale.loyaltyBalanceAfter,
            60
        );

        check(
            "Loyalty processing confirmed",
            savedSale.loyaltyProcessed,
            true
        );


        // ======================================
        // VERIFY ITEM DISCOUNT ALLOCATION
        // ======================================

        console.log("\nVERIFYING ITEM DISCOUNTS:\n");

        const riceItem = savedSale.items.find(
            item => item.sku === "P004"
        );

        const cokeItem = savedSale.items.find(
            item => item.sku === "P006"
        );

        assert.ok(riceItem, "Rice sale item not found");
        assert.ok(cokeItem, "Coca-Cola sale item not found");

        check("Rice quantity sold", riceItem.quantity, 2);

        check("Coca-Cola quantity sold", cokeItem.quantity, 4);

        checkMoney(
            "Rice allocated discount",
            riceItem.discountAmount,
            3.61
        );

        checkMoney(
            "Coca-Cola allocated discount",
            cokeItem.discountAmount,
            1.39
        );

        checkMoney(
            "Total allocated discount",
            riceItem.discountAmount + cokeItem.discountAmount,
            5
        );

        checkMoney("Rice tax", riceItem.taxAmount, 0);

        checkMoney("Coca-Cola tax", cokeItem.taxAmount, 1.11);


        // ======================================
        // VERIFY CUSTOMER ACCOUNT
        // ======================================

        console.log("\nVERIFYING CUSTOMER ACCOUNT:\n");

        const updatedCustomer =
            await Customer.findById(customer._id);

        check(
            "Updated loyalty balance",
            updatedCustomer.loyaltyPoints,
            60
        );

        check(
            "Updated lifetime points",
            updatedCustomer.lifetimePoints,
            160
        );

        check(
            "Updated total purchases",
            updatedCustomer.totalPurchases,
            2
        );

        checkMoney(
            "Updated customer spending",
            updatedCustomer.totalSpent,
            161.29
        );


        // ======================================
        // VERIFY LOYALTY LEDGER
        // ======================================

        console.log("\nVERIFYING LOYALTY TRANSACTIONS:\n");

        const transactions =
            await LoyaltyTransaction.find({

                sale: savedSale._id

            });

        check(
            "Two loyalty transactions created",
            transactions.length,
            2
        );

        const redemption = transactions.find(

            transaction =>
                transaction.transactionType === "REDEEM"

        );

        const earning = transactions.find(

            transaction =>
                transaction.transactionType === "EARN"

        );

        assert.ok(redemption, "Redemption record missing");
        assert.ok(earning, "Earning record missing");

        check(
            "Redemption points change",
            redemption.pointsChange,
            -100
        );

        check(
            "Redemption previous balance",
            redemption.previousBalance,
            130
        );

        check(
            "Redemption new balance",
            redemption.newBalance,
            30
        );

        checkMoney(
            "Redemption discount recorded",
            redemption.discountAmount,
            5
        );

        check(
            "Earning points change",
            earning.pointsChange,
            30
        );

        check(
            "Earning previous balance",
            earning.previousBalance,
            30
        );

        check(
            "Earning new balance",
            earning.newBalance,
            60
        );

        check(
            "Redemption customer reference",
            String(redemption.customer),
            String(customer._id)
        );

        check(
            "Earning customer reference",
            String(earning.customer),
            String(customer._id)
        );


        // ======================================
        // VERIFY INVENTORY AND BATCHES
        // ======================================

        console.log("\nVERIFYING INVENTORY:\n");

        const updatedRice =
            await Product.findById(rice._id);

        const updatedCoke =
            await Product.findById(coke._id);

        check("Rice stock deducted", updatedRice.quantity, 40);

        check("Coca-Cola stock deducted", updatedCoke.quantity, 89);

        const updatedRiceBatch =
            await StockBatch.findById(riceBatch._id);

        const updatedCokeBatch =
            await StockBatch.findById(cokeBatch._id);

        check(
            "Rice batch deducted",
            updatedRiceBatch.quantity,
            riceBatch.quantity - 2
        );

        check(
            "Coca-Cola batch deducted",
            updatedCokeBatch.quantity,
            cokeBatch.quantity - 4
        );

        const movements = await StockMovement.find({

            referenceId: savedSale.saleId,

            movementType: "SALE"

        });

        check(
            "Two stock movements created",
            movements.length,
            2
        );

        check(
            "Total stock movement deduction",
            movements.reduce(
                (sum, movement) =>
                    sum + movement.quantityDelta,
                0
            ),
            -6
        );


        // ======================================
        // VERIFY DATABASE CONSISTENCY
        // ======================================

        console.log("\nVERIFYING DATABASE CONSISTENCY:\n");

        const afterCounts = await getCounts();

        check(
            "Sales count increased by one",
            afterCounts.sales,
            beforeCounts.sales + 1
        );

        check(
            "Loyalty transactions increased by two",
            afterCounts.loyaltyTransactions,
            beforeCounts.loyaltyTransactions + 2
        );

        check(
            "Stock movements increased by two",
            afterCounts.stockMovements,
            beforeCounts.stockMovements + 2
        );

        check(
            "Return count unchanged",
            afterCounts.returns,
            beforeCounts.returns
        );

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
            "Stock batch count unchanged",
            afterCounts.stockBatches,
            beforeCounts.stockBatches
        );

        check(
            "Final total inventory",
            await getTotalInventory(),
            429
        );


        // ======================================
        // DISPLAY FINAL SUMMARY
        // ======================================

        console.log("\nFINAL REDEMPTION SUMMARY:");

        console.table({

            saleId: savedSale.saleId,

            customer: updatedCustomer.name,

            subtotal: savedSale.subtotal,

            discount: savedSale.loyaltyDiscount,

            discountedSubtotal:
                Number(
                    (
                        savedSale.subtotal -
                        savedSale.loyaltyDiscount
                    ).toFixed(2)
                ),

            tax: savedSale.tax,

            total: savedSale.total,

            cashPaid: savedSale.amountPaid,

            change: savedSale.change,

            pointsBefore: savedSale.loyaltyBalanceBefore,

            pointsRedeemed: savedSale.loyaltyPointsRedeemed,

            pointsEarned: savedSale.loyaltyPointsEarned,

            pointsAfter: updatedCustomer.loyaltyPoints,

            lifetimePoints: updatedCustomer.lifetimePoints,

            totalSpent: updatedCustomer.totalSpent,

            totalPurchases: updatedCustomer.totalPurchases

        });

        console.log("\nFINAL DATABASE COUNTS:");

        console.table(afterCounts);

        console.log("\n==========================================");

        console.log("Passed:", passed);

        console.log("Failed: 0");

        console.log("LOYALTY REDEMPTION INTEGRATION TEST PASSED");

        console.log("==========================================\n");

    } catch (error) {

        console.error("\n==========================================");

        console.error("REDEMPTION INTEGRATION TEST FAILED");

        console.error("Passed before failure:", passed);

        console.error(error.stack || error.message);

        console.error(
            "Do not rerun until the database state is verified."
        );

        console.error("==========================================");

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("Database connection closed.");

    }

}

runTests();
