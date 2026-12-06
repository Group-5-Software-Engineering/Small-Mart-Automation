
require("dotenv").config();

const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");

const Product = require("../models/product");

// Map existing product SKUs to image filenames
const productImages = {
    P001: "milk.png",
    P002: "bread.png",
    P003: "eggs.png",
    P004: "rice.png",
    P005: "sugar.png",
    P006: "coca-cola.png",
    P007: "chips.png",
    P008: "orange-juice.png",
    P009: "hand-soap.png",
    P010: "pizza.png"
};

async function updateProductImages() {

    let session;

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully");

        console.log("\n================================");
        console.log("PRODUCT IMAGE MIGRATION");
        console.log("================================\n");

        // Verify that all image files exist
        for (const [sku, filename] of Object.entries(productImages)) {

            const imageFile = path.join(
                __dirname,
                "..",
                "public",
                "images",
                "products",
                filename
            );

            if (!fs.existsSync(imageFile)) {
                throw new Error(
                    `Image missing for ${sku}: ${filename}`
                );
            }

            console.log(`Image verified: ${filename}`);
        }

        // Verify that all existing products are available
        const products = await Product.find({
            sku: {
                $in: Object.keys(productImages)
            }
        });

        if (products.length !== Object.keys(productImages).length) {
            throw new Error(
                "One or more expected products are missing."
            );
        }

        // Use a transaction to prevent partial updates
        session = await mongoose.startSession();

        await session.withTransaction(async () => {

            for (const [sku, filename] of Object.entries(productImages)) {

                const imagePath = `/images/products/${filename}`;

                const result = await Product.updateOne(
                    { sku: sku },
                    {
                        $set: {
                            image: imagePath
                        }
                    },
                    {
                        session,
                        runValidators: true
                    }
                );

                if (result.matchedCount !== 1) {
                    throw new Error(
                        `Product not found: ${sku}`
                    );
                }
            }

        });

        console.log("\nAll product image paths saved successfully.");

        // Verify the updated product records
        const updatedProducts = await Product.find({
            sku: {
                $in: Object.keys(productImages)
            }
        })
        .select("sku name image quantity -_id")
        .sort({ sku: 1 })
        .lean();

        console.log("\n================================");
        console.log("UPDATED PRODUCT RECORDS");
        console.log("================================\n");

        console.table(updatedProducts);

        console.log(
            `\nTotal products processed: ${updatedProducts.length}`
        );

        console.log("\n================================");
        console.log("PRODUCT IMAGE MIGRATION PASSED");
        console.log("================================\n");

    } catch (error) {

        console.error("Migration failed:", error.message);

        process.exitCode = 1;

    } finally {

        if (session) {
            await session.endSession();
        }

        await mongoose.disconnect();

        console.log("MongoDB disconnected.");
    }
}

updateProductImages();
