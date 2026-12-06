
require("dotenv").config();

const mongoose = require("mongoose");
const Product = require("../models/product");

async function testTransaction() {

    let session;

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully.");

        session = await mongoose.startSession();

        session.startTransaction();

        console.log("Transaction started successfully.");

        const product = await Product.findOne({
            status: "active"
        }).session(session);

        if (!product) {
            throw new Error("No active product found.");
        }

        const originalQuantity = product.quantity;

        console.log("Product:", product.name);
        console.log("Original quantity:", originalQuantity);

        // Temporarily increase the product quantity.
        product.quantity += 10;

        await product.save({ session });

        console.log(
            "Temporary quantity:",
            product.quantity
        );

        // Roll back the temporary change.
        await session.abortTransaction();

        console.log("Transaction rolled back successfully.");

        const verifiedProduct = await Product.findById(
            product._id
        );

        console.log(
            "Final quantity:",
            verifiedProduct.quantity
        );

        if (verifiedProduct.quantity === originalQuantity) {

            console.log("TRANSACTION TEST PASSED!");

        } else {

            throw new Error("Transaction test failed.");

        }

    } catch (error) {

        if (session && session.inTransaction()) {
            await session.abortTransaction();
        }

        console.error("Transaction error:", error.message);

        process.exitCode = 1;

    } finally {

        if (session) {
            await session.endSession();
        }

        await mongoose.disconnect();

        console.log("MongoDB disconnected.");

    }
}

testTransaction();
