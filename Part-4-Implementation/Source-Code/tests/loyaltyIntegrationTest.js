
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

const LoyaltyTransaction =
    require("../models/loyaltyTransaction");

const salesService =
    require("../services/salesService");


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


// ==========================================
// GET DATABASE COUNTS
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


// ==========================================
// GET TOTAL INVENTORY
// ==========================================

async function getTotalInventory() {

    const products = await Product.find();

    return products.reduce(
        (sum, product) => sum + product.quantity,
        0
    );

}


// ==========================================
// RUN INTEGRATION TEST
// ==========================================

async function runTests() {

    try {

        console.log("\n==========================================");
        console.log("LOYALTY PURCHASE INTEGRATION TEST");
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
        // VERIFY CASHIER
        // ======================================

        const cashier = await Employee.findOne({

            email: "cashier@smallmart.com",

            status: "active"

        }).populate("role");

        assert.ok(cashier, "Cashier not found");

        check(
            "Cashier authorization verified",
            cashier.role.name,
            "cashier"
        );


        // ======================================
        // VERIFY CUSTOMER
        // ======================================

        const customer = await Customer.findOne({

            phone: "4165550101",

            status: "active"

        });

        assert.ok(customer, "Test customer not found");

        check(
            "Customer name verified",
            customer.name,
            "John Smith"
        );


        // ======================================
        // PREVENT ACCIDENTAL REPEATED TEST
        // ======================================

        const existingSale = await Sale.exists({

            customer: customer._id

        });

        if (existingSale) {

            throw new Error(
                "A member purchase already exists. " +
                "Do not repeat this test."
            );

        }

        check(
            "Initial customer points",
            customer.loyaltyPoints,
            0
        );

        check(
            "Initial customer purchases",
            customer.totalPurchases,
            0
        );

        check(
            "Initial lifetime points",
            customer.lifetimePoints,
            0
        );

        checkMoney(
            "Initial customer spending",
            customer.totalSpent,
            0
        );


        // ======================================
        // GET TEST PRODUCTS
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

        assert.ok(rice, "Rice product not found");
        assert.ok(milk, "Milk product not found");
        assert.ok(coke, "Coca-Cola product not found");

        check("Initial rice stock", rice.quantity, 50);
        check("Initial milk stock", milk.quantity, 28);
        check("Initial Coca-Cola stock", coke.quantity, 97);

        checkMoney("Rice price", rice.price, 12.99);
        checkMoney("Milk price", milk.price, 5.49);
        checkMoney("Coca-Cola price", coke.price, 2.49);


        // ======================================
        // CAPTURE INITIAL DATABASE STATE
        // ======================================

        const beforeCounts = await getCounts();

        const beforeInventory =
            await getTotalInventory();

        check("Initial sales count", beforeCounts.sales, 2);

        check(
            "Initial loyalty transaction count",
            beforeCounts.loyaltyTransactions,
            0
        );

        check(
            "Initial stock movement count",
            beforeCounts.stockMovements,
            17
        );

        check(
            "Initial total inventory",
            beforeInventory,
            450
        );


        // ======================================
        // CAPTURE ORIGINAL STOCK BATCHES
        // ======================================

        const batchIds = [
            "BATCH-004",
            "BATCH-001",
            "BATCH-006"
        ];

        const originalBatches = {};

        for (const batchId of batchIds) {

            const batch = await StockBatch.findOne({
                batchId
            });

            assert.ok(batch, `Missing batch ${batchId}`);

            originalBatches[batchId] = batch.quantity;

        }


        // ======================================
        // PREPARE CUSTOMER PURCHASE
        // ======================================

        const saleData = {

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

            paymentMethod: "cash",

            amountPaid: 150,

            customerId: String(customer._id),

            redeemPoints: 0

        };

        console.log("\n==========================================");
        console.log("PROCESSING REGISTERED CUSTOMER PURCHASE");
        console.log("==========================================\n");

        console.table([

            {
                product: rice.name,
                quantity: 8,
                price: rice.price
            },

            {
                product: milk.name,
                quantity: 3,
                price: milk.price
            },

            {
                product: coke.name,
                quantity: 4,
                price: coke.price
            }

        ]);


        // ======================================
        // EXECUTE ACTUAL SALES SERVICE
        // ======================================

        const completedSale =
            await salesService.processSale(

                saleData,

                cashier._id

            );

        assert.ok(
            completedSale,
            "Sale was not returned"
        );

        console.log("\nSale ID:", completedSale.saleId);

        console.log(
            "Sale MongoDB ID:",
            String(completedSale._id)
        );


        // ======================================
        // VERIFY PERSISTED SALE
        // ======================================

        const savedSale = await Sale.findById(
            completedSale._id
        );

        assert.ok(savedSale, "Sale was not saved");

        console.log("\nVERIFYING SALES RECORD:\n");

        check(
            "Sale status",
            savedSale.status,
            "completed"
        );

        check(
            "Customer reference",
            String(savedSale.customer),
            String(customer._id)
        );

        check(
            "Customer name snapshot",
            savedSale.customerName,
            customer.name
        );

        check(
            "Membership ID snapshot",
            savedSale.customerMembershipId,
            customer.customerId
        );

        checkMoney(
            "Sale subtotal",
            savedSale.subtotal,
            130.35
        );

        checkMoney(
            "Loyalty discount",
            savedSale.loyaltyDiscount,
            0
        );

        checkMoney(
            "Sale tax",
            savedSale.tax,
            1.29
        );

        checkMoney(
            "Sale total",
            savedSale.total,
            131.64
        );

        checkMoney(
            "Cash paid",
            savedSale.amountPaid,
            150
        );

        checkMoney(
            "Cash change",
            savedSale.change,
            18.36
        );

        check(
            "Points earned",
            savedSale.loyaltyPointsEarned,
            130
        );

        check(
            "Points redeemed",
            savedSale.loyaltyPointsRedeemed,
            0
        );

        check(
            "Previous loyalty balance",
            savedSale.loyaltyBalanceBefore,
            0
        );

        check(
            "New loyalty balance",
            savedSale.loyaltyBalanceAfter,
            130
        );

        check(
            "Loyalty processing confirmed",
            savedSale.loyaltyProcessed,
            true
        );

        check(
            "Number of sale items",
            savedSale.items.length,
            3
        );

        check(
            "Total units sold",
            savedSale.items.reduce(
                (sum, item) => sum + item.quantity,
                0
            ),
            15
        );


        // ======================================
        // VERIFY CUSTOMER ACCOUNT
        // ======================================

        console.log("\nVERIFYING CUSTOMER ACCOUNT:\n");

        const updatedCustomer =
            await Customer.findById(customer._id);

        check(
            "Customer loyalty points updated",
            updatedCustomer.loyaltyPoints,
            130
        );

        check(
            "Customer lifetime points updated",
            updatedCustomer.lifetimePoints,
            130
        );

        check(
            "Customer purchase count updated",
            updatedCustomer.totalPurchases,
            1
        );

        checkMoney(
            "Customer spending updated",
            updatedCustomer.totalSpent,
            130.35
        );


        // ======================================
        // VERIFY LOYALTY TRANSACTION
        // ======================================

        console.log("\nVERIFYING LOYALTY HISTORY:\n");

        const transactions =
            await LoyaltyTransaction.find({

                sale: savedSale._id

            });

        check(
            "One loyalty transaction created",
            transactions.length,
            1
        );

        const transaction = transactions[0];

        check(
            "Loyalty transaction type",
            transaction.transactionType,
            "EARN"
        );

        check(
            "Loyalty transaction points",
            transaction.pointsChange,
            130
        );

        check(
            "Loyalty previous balance",
            transaction.previousBalance,
            0
        );

        check(
            "Loyalty new balance",
            transaction.newBalance,
            130
        );

        check(
            "Loyalty customer reference",
            String(transaction.customer),
            String(customer._id)
        );

        check(
            "Loyalty employee reference",
            String(transaction.performedBy),
            String(cashier._id)
        );


        // ======================================
        // VERIFY PRODUCT INVENTORY
        // ======================================

        console.log("\nVERIFYING PRODUCT INVENTORY:\n");

        const updatedRice =
            await Product.findById(rice._id);

        const updatedMilk =
            await Product.findById(milk._id);

        const updatedCoke =
            await Product.findById(coke._id);

        check(
            "Rice stock deducted correctly",
            updatedRice.quantity,
            42
        );

        check(
            "Milk stock deducted correctly",
            updatedMilk.quantity,
            25
        );

        check(
            "Coca-Cola stock deducted correctly",
            updatedCoke.quantity,
            93
        );


        // ======================================
        // VERIFY STOCK BATCHES
        // ======================================

        console.log("\nVERIFYING STOCK BATCHES:\n");

        const expectedDeductions = {

            "BATCH-004": 8,

            "BATCH-001": 3,

            "BATCH-006": 4

        };

        for (const batchId of batchIds) {

            const updatedBatch =
                await StockBatch.findOne({ batchId });

            check(

                `${batchId} deducted correctly`,

                updatedBatch.quantity,

                originalBatches[batchId] -
                    expectedDeductions[batchId]

            );

        }


        // ======================================
        // VERIFY STOCK MOVEMENTS
        // ======================================

        console.log("\nVERIFYING STOCK MOVEMENTS:\n");

        const movements =
            await StockMovement.find({

                referenceId: savedSale.saleId,

                movementType: "SALE"

            });

        check(
            "Three stock movements created",
            movements.length,
            3
        );

        check(
            "Total stock movement deduction",
            movements.reduce(
                (sum, movement) =>
                    sum + movement.quantityDelta,
                0
            ),
            -15
        );


        // ======================================
        // VERIFY FINAL DATABASE COUNTS
        // ======================================

        console.log("\nVERIFYING DATABASE CONSISTENCY:\n");

        const afterCounts = await getCounts();

        check(
            "Sales count increased by one",
            afterCounts.sales,
            beforeCounts.sales + 1
        );

        check(
            "Loyalty transaction count increased by one",
            afterCounts.loyaltyTransactions,
            beforeCounts.loyaltyTransactions + 1
        );

        check(
            "Stock movements increased by three",
            afterCounts.stockMovements,
            beforeCounts.stockMovements + 3
        );

        check(
            "Return count unchanged",
            afterCounts.returns,
            beforeCounts.returns
        );

        check(
            "Customer count unchanged",
            afterCounts.customers,
            beforeCounts.customers
        );

        check(
            "Product count unchanged",
            afterCounts.products,
            beforeCounts.products
        );

        check(
            "Stock batch count unchanged",
            afterCounts.stockBatches,
            beforeCounts.stockBatches
        );

        check(
            "Total inventory after purchase",
            await getTotalInventory(),
            435
        );


        // ======================================
        // DISPLAY FINAL PURCHASE SUMMARY
        // ======================================

        console.log("\nFINAL PURCHASE SUMMARY:");

        console.table({

            saleId: savedSale.saleId,

            customer: updatedCustomer.name,

            subtotal: savedSale.subtotal,

            discount: savedSale.loyaltyDiscount,

            tax: savedSale.tax,

            total: savedSale.total,

            cashPaid: savedSale.amountPaid,

            change: savedSale.change,

            pointsEarned: savedSale.loyaltyPointsEarned,

            loyaltyBalance: updatedCustomer.loyaltyPoints,

            lifetimePoints: updatedCustomer.lifetimePoints,

            totalSpent: updatedCustomer.totalSpent,

            totalPurchases: updatedCustomer.totalPurchases

        });

        console.log("\nFINAL DATABASE COUNTS:");

        console.table(afterCounts);

        console.log("\n==========================================");

        console.log("Passed:", passed);

        console.log("Failed: 0");

        console.log("CUSTOMER PURCHASE INTEGRATION TEST PASSED");

        console.log("==========================================\n");


    } catch (error) {

        console.error("\n==========================================");

        console.error("INTEGRATION TEST FAILED");

        console.error("Passed before failure:", passed);

        console.error(error.stack || error.message);

        console.error("==========================================");

        console.error(
            "Do not rerun until the database state is verified."
        );

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("Database connection closed.");

    }

}

runTests();
