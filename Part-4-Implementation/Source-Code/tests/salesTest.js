
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Product = require("../models/product");
const Employee = require("../models/employee");
const Role = require("../models/role");
const Sale = require("../models/sale");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

const salesService = require("../services/salesService");


// ==========================================
// GET DATABASE SNAPSHOT
// ==========================================

async function getSnapshot() {

    const products = await Product.find()
        .select("sku quantity")
        .sort({ _id: 1 })
        .lean();

    const batches = await StockBatch.find()
        .select("batchId quantity")
        .sort({ _id: 1 })
        .lean();

    return {

        products,

        batches,

        salesCount: await Sale.countDocuments(),

        movementCount: await StockMovement.countDocuments()

    };

}


// ==========================================
// TEST FAILED TRANSACTION
// ==========================================

async function testRejectedSale(
    testName,
    data,
    cashierId,
    expectedError
) {

    const before = await getSnapshot();

    await assert.rejects(

        () => salesService.processSale(
            data,
            cashierId
        ),

        expectedError

    );

    const after = await getSnapshot();

    assert.deepEqual(
        after,
        before,
        "Failed transaction changed database records."
    );

    console.log(`[PASSED] ${testName}`);

}


// ==========================================
// MAIN TEST FUNCTION
// ==========================================

async function runTests() {

    try {

        await mongoose.connect(
            process.env.MONGO_URI
        );

        console.log("MongoDB connected successfully.");

        console.log("\n================================");

        console.log("SMALL MART - SALES SERVICE TEST");

        console.log("================================\n");


        // Find an active cashier.

        const cashierRole = await Role.findOne({

            name: "cashier"

        });

        assert.ok(
            cashierRole,
            "Cashier role not found."
        );

        const cashier = await Employee.findOne({

            role: cashierRole._id,

            status: "active"

        });

        assert.ok(
            cashier,
            "Active cashier account not found."
        );

        console.log("Cashier:", cashier.name);


        // Find products for testing.

        const milk = await Product.findOne({

            sku: "P001"

        });

        const cola = await Product.findOne({

            sku: "P006"

        });

        assert.ok(milk, "Milk product not found.");

        assert.ok(cola, "Coca-Cola product not found.");


        // Prevent accidental repeated successful test sales.

        const existingSales = await Sale.countDocuments();

        assert.equal(

            existingSales,

            0,

            "Sales already exist. Do not repeat this initial test."

        );


        console.log("\nINITIAL STOCK");

        console.log("Milk:", milk.quantity);

        console.log("Coca-Cola:", cola.quantity);


        // ==================================
        // TEST 1: EMPTY CART
        // ==================================

        await testRejectedSale(

            "Empty shopping cart rejected",

            {
                items: [],
                paymentMethod: "cash",
                amountPaid: 100
            },

            cashier._id,

            /Shopping cart is empty/

        );


        // ==================================
        // TEST 2: INVALID QUANTITY
        // ==================================

        await testRejectedSale(

            "Negative quantity rejected",

            {
                items: [{
                    productId: milk._id,
                    quantity: -5
                }],
                paymentMethod: "cash",
                amountPaid: 100
            },

            cashier._id,

            /positive whole number/

        );


        // ==================================
        // TEST 3: INSUFFICIENT STOCK
        // ==================================

        await testRejectedSale(

            "Insufficient stock rejected",

            {
                items: [{
                    productId: milk._id,
                    quantity: milk.quantity + 1
                }],
                paymentMethod: "cash",
                amountPaid: 10000
            },

            cashier._id,

            /Insufficient stock/

        );


        // ==================================
        // TEST 4: INSUFFICIENT PAYMENT
        // ==================================

        await testRejectedSale(

            "Insufficient payment and rollback",

            {
                items: [
                    {
                        productId: milk._id,
                        quantity: 2
                    },
                    {
                        productId: cola._id,
                        quantity: 3
                    }
                ],

                paymentMethod: "cash",

                amountPaid: 1
            },

            cashier._id,

            /Insufficient payment amount/

        );


        // ==================================
        // TEST 5: INVALID PAYMENT METHOD
        // ==================================

        await testRejectedSale(

            "Invalid payment method rejected",

            {
                items: [{
                    productId: milk._id,
                    quantity: 1
                }],
                paymentMethod: "invalid",
                amountPaid: 100
            },

            cashier._id,

            /Invalid payment method/

        );


        // ==================================
        // TEST 6: SUCCESSFUL SALE
        // ==================================

        console.log("\nPROCESSING SUCCESSFUL SALE");

        const before = await getSnapshot();

        const sale = await salesService.processSale({

            items: [

                {
                    productId: milk._id,
                    quantity: 2
                },

                {
                    productId: cola._id,
                    quantity: 3
                }

            ],

            paymentMethod: "cash",

            amountPaid: 20

        }, cashier._id);


        // Verify sale calculations.

        const expectedSubtotalCents =

            Math.round(milk.price * 100) * 2 +

            Math.round(cola.price * 100) * 3;

        const expectedTaxCents = Math.round(

            Math.round(cola.price * 100) * 3 * 0.13

        );

        const expectedTotalCents =

            expectedSubtotalCents + expectedTaxCents;

        assert.equal(

            sale.subtotal,

            expectedSubtotalCents / 100

        );

        assert.equal(

            sale.tax,

            expectedTaxCents / 100

        );

        assert.equal(

            sale.total,

            expectedTotalCents / 100

        );

        assert.equal(

            sale.change,

            (2000 - expectedTotalCents) / 100

        );

        assert.equal(sale.status, "completed");

        assert.equal(sale.items.length, 2);

        console.log("[PASSED] Successful checkout");

        console.log("[PASSED] Tax calculation");

        console.log("[PASSED] Change calculation");


        // ==================================
        // VERIFY PRODUCT STOCK
        // ==================================

        const updatedMilk = await Product.findById(

            milk._id

        );

        const updatedCola = await Product.findById(

            cola._id

        );

        assert.equal(

            updatedMilk.quantity,

            milk.quantity - 2

        );

        assert.equal(

            updatedCola.quantity,

            cola.quantity - 3

        );

        console.log("[PASSED] Product stock deduction");


        // ==================================
        // VERIFY BATCH STOCK
        // ==================================

        for (const item of sale.items) {

            let allocatedQuantity = 0;

            for (const allocation of item.batchAllocations) {

                const originalBatch = before.batches.find(

                    batch =>

                        String(batch._id) ===

                        String(allocation.batch)

                );

                assert.ok(originalBatch);

                const updatedBatch = await StockBatch.findById(

                    allocation.batch

                );

                assert.equal(

                    updatedBatch.quantity,

                    originalBatch.quantity -

                    allocation.quantity

                );

                allocatedQuantity += allocation.quantity;

            }

            assert.equal(

                allocatedQuantity,

                item.quantity

            );

        }

        console.log("[PASSED] Batch stock deduction");


        // ==================================
        // VERIFY STOCK MOVEMENTS
        // ==================================

        const movements = await StockMovement.find({

            referenceId: sale.saleId,

            movementType: "SALE"

        });

        assert.equal(movements.length, 2);

        const totalDeducted = movements.reduce(

            (sum, movement) =>

                sum + movement.quantityDelta,

            0

        );

        assert.equal(totalDeducted, -5);

        console.log("[PASSED] Stock movement recording");


        // ==================================
        // VERIFY SALES HISTORY
        // ==================================

        const history = await salesService.getSalesHistory();

        assert.equal(

            history.length,

            before.salesCount + 1

        );

        const savedSale = await salesService.getSaleById(

            sale._id

        );

        assert.ok(savedSale);

        console.log("[PASSED] Sales history and receipt retrieval");


        // ==================================
        // DISPLAY FINAL RECEIPT
        // ==================================

        console.log("\n================================");

        console.log("SALES RECEIPT");

        console.log("================================");

        console.log("Sale ID:", sale.saleId);

        console.log("Cashier:", cashier.name);

        console.table(

            sale.items.map(item => ({

                Product: item.productName,

                Quantity: item.quantity,

                Price: item.unitPrice.toFixed(2),

                Total: item.lineTotal.toFixed(2)

            }))

        );

        console.log("Subtotal: $" + sale.subtotal.toFixed(2));

        console.log("Tax: $" + sale.tax.toFixed(2));

        console.log("Total: $" + sale.total.toFixed(2));

        console.log("Amount Paid: $" + sale.amountPaid.toFixed(2));

        console.log("Change: $" + sale.change.toFixed(2));


        // ==================================
        // FINAL INVENTORY
        // ==================================

        console.log("\nFINAL INVENTORY");

        console.log("Milk:", updatedMilk.quantity);

        console.log("Coca-Cola:", updatedCola.quantity);

        const products = await Product.find({

            status: "active"

        });

        const totalStock = products.reduce(

            (sum, product) => sum + product.quantity,

            0

        );

        console.log("Total stock units:", totalStock);

        console.log("Total sales:", await Sale.countDocuments());

        console.log("\nALL SALES TESTS PASSED!");

    } catch (error) {

        console.error("\nSALES TEST FAILED:");

        console.error(error);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nMongoDB disconnected.");

    }

}

runTests();
