
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Sale = require("../models/sale");
const Return = require("../models/return");
const Product = require("../models/product");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");
const Employee = require("../models/employee");

const returnService = require("../services/returnService");


// ==========================================
// TEST CONFIGURATION
// ==========================================

const SALE_ID =
    "SALE-20261201-630ca159-7202-4f3c-90f4-4ab3b8ceede3";


// ==========================================
// CAPTURE DATABASE STATE
// ==========================================

async function captureState() {

    const sale = await Sale.findOne({
        saleId: SALE_ID
    }).lean();

    const products = await Product.find()
        .sort({ _id: 1 })
        .lean();

    const batches = await StockBatch.find()
        .sort({ _id: 1 })
        .lean();

    const returns = await Return.find()
        .sort({ _id: 1 })
        .lean();

    const movements = await StockMovement.find()
        .sort({ _id: 1 })
        .lean();

    return {

        sale,

        products,

        batches,

        returns,

        movements

    };

}


// ==========================================
// VERIFY REQUEST REJECTION
// ==========================================

async function expectRejection(
    testName,
    request,
    employeeId,
    expectedError
) {

    const before = await captureState();

    await assert.rejects(

        () => returnService.processReturn(
            request,
            employeeId
        ),

        expectedError

    );

    const after = await captureState();

    assert.deepEqual(

        after,

        before,

        "Database changed after a rejected return."

    );

    console.log(`${testName}: PASSED`);

    console.log("Database consistency: PASSED");

    console.log("--------------------------------");

}


// ==========================================
// MAIN VALIDATION TEST
// ==========================================

async function testReturnValidation() {

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully");

        console.log("\n================================");
        console.log("RETURN VALIDATION TESTS");
        console.log("================================");

        const sale = await Sale.findOne({
            saleId: SALE_ID
        });

        assert.ok(sale, "Original sale not found.");

        const cashier = await Employee.findOne({

            email: "cashier@smallmart.com",

            status: "active"

        });

        const inventoryClerk = await Employee.findOne({

            email: "inventory@smallmart.com",

            status: "active"

        });

        assert.ok(cashier, "Cashier not found.");

        assert.ok(
            inventoryClerk,
            "Inventory clerk not found."
        );

        const coke = sale.items.find(
            item => item.sku === "P006"
        );

        const rice = sale.items.find(
            item => item.sku === "P004"
        );

        assert.ok(coke, "Coca-Cola item not found.");

        assert.ok(rice, "Rice item not found.");

        assert.equal(coke.returnedQuantity, 1);

        assert.equal(rice.returnedQuantity, 0);

        assert.equal(sale.status, "partiallyReturned");

        const initialState = await captureState();


        // ==================================
        // TEST 1: DUPLICATE RETURN
        // ==================================

        await expectRejection(

            "Test 1 - Duplicate return prevention",

            {

                saleId: String(sale._id),

                items: [{

                    saleItemId: String(coke._id),

                    quantity: 1,

                    reason: "Duplicate return test",

                    condition: "sellable"

                }]

            },

            cashier._id,

            /Only 0 unit/

        );


        // ==================================
        // TEST 2: EXCESSIVE RETURN QUANTITY
        // ==================================

        await expectRejection(

            "Test 2 - Excessive quantity prevention",

            {

                saleId: String(sale._id),

                items: [{

                    saleItemId: String(rice._id),

                    quantity: 2,

                    reason: "Excessive quantity test",

                    condition: "sellable"

                }]

            },

            cashier._id,

            /Only 1 unit/

        );


        // ==================================
        // TEST 3: INVALID QUANTITY
        // ==================================

        await expectRejection(

            "Test 3 - Invalid quantity prevention",

            {

                saleId: String(sale._id),

                items: [{

                    saleItemId: String(rice._id),

                    quantity: 0,

                    reason: "Invalid quantity test",

                    condition: "sellable"

                }]

            },

            cashier._id,

            /positive integer/

        );


        // ==================================
        // TEST 4: UNAUTHORIZED EMPLOYEE
        // ==================================

        await expectRejection(

            "Test 4 - Unauthorized employee prevention",

            {

                saleId: String(sale._id),

                items: [{

                    saleItemId: String(rice._id),

                    quantity: 1,

                    reason: "Authorization test",

                    condition: "sellable"

                }]

            },

            inventoryClerk._id,

            /not authorized/

        );


        // ==================================
        // TEST 5: TRANSACTION ROLLBACK
        // ==================================

        await expectRejection(

            "Test 5 - Transaction rollback",

            {

                saleId: String(sale._id),

                items: [

                    {

                        saleItemId: String(rice._id),

                        quantity: 1,

                        reason: "Rollback test - valid item",

                        condition: "sellable"

                    },

                    {

                        saleItemId: String(coke._id),

                        quantity: 1,

                        reason: "Rollback test - invalid item",

                        condition: "sellable"

                    }

                ]

            },

            cashier._id,

            /Only 0 unit/

        );


        // ==================================
        // FINAL DATABASE VERIFICATION
        // ==================================

        const finalState = await captureState();

        assert.deepEqual(

            finalState,

            initialState,

            "Database state changed during validation tests."

        );

        const activeProducts = finalState.products.filter(
            product => product.status === "active"
        );

        const totalInventory = activeProducts.reduce(

            (sum, product) =>
                sum + product.quantity,

            0

        );

        console.log("\n================================");
        console.log("FINAL DATABASE STATE");
        console.log("================================");

        console.log(
            "Total inventory:",
            totalInventory
        );

        console.log(
            "Total returns:",
            finalState.returns.length
        );

        console.log(
            "Total stock movements:",
            finalState.movements.length
        );

        console.log(
            "Sale status:",
            finalState.sale.status
        );

        console.table(

            finalState.sale.items.map(item => ({

                Product: item.productName,

                Purchased: item.quantity,

                Returned: item.returnedQuantity,

                Remaining:
                    item.quantity - item.returnedQuantity

            }))

        );

        console.log("\n================================");
        console.log("ALL RETURN VALIDATION TESTS PASSED");
        console.log("================================");

    } catch (error) {

        console.error("\nVALIDATION TEST FAILED:");

        console.error(error.message);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nMongoDB disconnected.");

    }

}

testReturnValidation();
