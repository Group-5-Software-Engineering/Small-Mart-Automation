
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

const PRODUCT_SKU = "P006";

const CASHIER_EMAIL = "cashier@smallmart.com";


// ==========================================
// BACKEND RETURN TEST
// ==========================================

async function testReturn() {

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully");

        await Return.init();

        console.log("\n================================");
        console.log("BACKEND RETURN TEST");
        console.log("================================");


        // ==================================
        // FIND ORIGINAL SALE
        // ==================================

        const sale = await returnService.findSaleForReturn(
            SALE_ID
        );

        const saleItem = sale.items.find(
            item => item.sku === PRODUCT_SKU
        );

        if (!saleItem) {

            throw new Error(
                "Test product was not found in the sale."
            );

        }

        // Prevent accidentally running the test twice.

        if (saleItem.returnedQuantity !== 0) {

            throw new Error(
                "This product has already been returned. " +
                "Do not run this test again."
            );

        }

        const cashier = await Employee.findOne({

            email: CASHIER_EMAIL,
            status: "active"

        });

        if (!cashier) {

            throw new Error("Cashier account was not found.");

        }

        console.log("Original sale:", sale.saleId);

        console.log("Cashier:", cashier.name);

        console.log("Product:", saleItem.productName);

        console.log("Purchased quantity:", saleItem.quantity);


        // ==================================
        // CAPTURE INVENTORY BEFORE RETURN
        // ==================================

        const productBefore = await Product.findById(
            saleItem.product
        );

        const batchBefore = await StockBatch.findById(
            saleItem.batchAllocations[0].batch
        );

        const returnsBefore =
            await Return.countDocuments();

        const productsBefore = await Product.find({
            status: "active"
        });

        const totalStockBefore = productsBefore.reduce(

            (sum, product) =>
                sum + product.quantity,

            0

        );

        console.log("\nBEFORE RETURN");

        console.table([{

            Product: productBefore.name,

            ProductStock: productBefore.quantity,

            Batch: batchBefore.batchId,

            BatchStock: batchBefore.quantity,

            TotalInventory: totalStockBefore,

            TotalReturns: returnsBefore

        }]);


        // ==================================
        // PREPARE RETURN REQUEST
        // ==================================

        const returnData = {

            saleId: String(sale._id),

            items: [

                {

                    saleItemId: String(saleItem._id),

                    quantity: 1,

                    reason: "Customer changed mind",

                    condition: "sellable"

                }

            ]

        };


        // ==================================
        // PROCESS RETURN
        // ==================================

        console.log("\nProcessing return...");

        const result = await returnService.processReturn(

            returnData,

            cashier._id

        );

        console.log("\nReturn transaction committed.");

        console.log("Return ID:", result.returnId);

        console.log("Original Sale:", result.saleId);

        console.log(
            "Refund subtotal:",
            result.refundSubtotal.toFixed(2)
        );

        console.log(
            "Refund tax:",
            result.refundTax.toFixed(2)
        );

        console.log(
            "Total refund:",
            result.refundTotal.toFixed(2)
        );

        console.log(
            "Refund method:",
            result.refundMethod
        );


        // ==================================
        // VERIFY UPDATED INVENTORY
        // ==================================

        const productAfter = await Product.findById(
            saleItem.product
        );

        const batchAfter = await StockBatch.findById(
            batchBefore._id
        );

        const updatedSale = await Sale.findById(
            sale._id
        );

        const updatedSaleItem = updatedSale.items.id(
            saleItem._id
        );

        const returnsAfter =
            await Return.countDocuments();

        const productsAfter = await Product.find({
            status: "active"
        });

        const totalStockAfter = productsAfter.reduce(

            (sum, product) =>
                sum + product.quantity,

            0

        );

        console.log("\nAFTER RETURN");

        console.table([{

            Product: productAfter.name,

            ProductStock: productAfter.quantity,

            Batch: batchAfter.batchId,

            BatchStock: batchAfter.quantity,

            TotalInventory: totalStockAfter,

            TotalReturns: returnsAfter

        }]);


        // ==================================
        // VERIFY STOCK MOVEMENT
        // ==================================

        const movement = await StockMovement.findOne({

            referenceId: result.returnId,

            movementType: "RETURN"

        }).populate("performedBy", "name");

        assert.ok(
            movement,
            "Return stock movement was not created."
        );

        console.log("\nSTOCK MOVEMENT");

        console.table([{

            Type: movement.movementType,

            Previous: movement.previousQuantity,

            Change: movement.quantityDelta,

            Current: movement.newQuantity,

            Employee: movement.performedBy.name

        }]);


        // ==================================
        // AUTOMATED ASSERTIONS
        // ==================================

        assert.equal(result.refundSubtotal, 2.49);

        assert.equal(result.refundTax, 0.32);

        assert.equal(result.refundTotal, 2.81);

        assert.equal(result.refundMethod, "cash");

        assert.equal(

            productAfter.quantity,

            productBefore.quantity + 1

        );

        assert.equal(

            batchAfter.quantity,

            batchBefore.quantity + 1

        );

        assert.equal(

            totalStockAfter,

            totalStockBefore + 1

        );

        assert.equal(

            returnsAfter,

            returnsBefore + 1

        );

        assert.equal(
            updatedSaleItem.returnedQuantity,
            1
        );

        assert.equal(
            updatedSale.status,
            "partiallyReturned"
        );

        assert.equal(movement.quantityDelta, 1);

        assert.equal(
            updatedSale.total,
            sale.total
        );

        console.log("\n================================");
        console.log("RETURN TEST RESULTS");
        console.log("================================");

        console.log("Refund calculation: PASSED");

        console.log("Product stock restoration: PASSED");

        console.log("Batch stock restoration: PASSED");

        console.log("Return record creation: PASSED");

        console.log("Stock movement creation: PASSED");

        console.log("Returned quantity update: PASSED");

        console.log("Sale status update: PASSED");

        console.log("Original sale total preserved: PASSED");

        console.log("\nALL RETURN TESTS PASSED");

    } catch (error) {

        console.error("\nRETURN TEST FAILED:");

        console.error(error.message);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nMongoDB disconnected.");

    }

}

testReturn();
