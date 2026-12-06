
require("dotenv").config();

const mongoose = require("mongoose");
const Sale = require("../models/sale");


// ==========================================
// VERIFIED HISTORICAL TAX CONFIGURATION
// ==========================================

const historicalSales = {

    "SALE-20261201-92e97067-bed6-4971-b843-e8e012b4fcd0": {
        P001: 0,
        P006: 0.13
    },

    "SALE-20261201-630ca159-7202-4f3c-90f4-4ab3b8ceede3": {
        P004: 0,
        P006: 0.13
    }

};


// ==========================================
// MONEY HELPER
// ==========================================

function toCents(amount) {

    return Math.round(Number(amount) * 100);

}


// ==========================================
// MIGRATE HISTORICAL SALES
// ==========================================

async function migrateSaleTax() {

    const applyChanges = process.argv.includes("--apply");

    let session;

    try {

        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully");

        console.log(
            applyChanges
                ? "Mode: APPLY CHANGES"
                : "Mode: PREVIEW ONLY"
        );

        await Sale.init();

        session = await mongoose.startSession();

        await session.withTransaction(async () => {

            let updatedSales = 0;
            let skippedSales = 0;

            const sales = await Sale.find({
                saleId: {
                    $in: Object.keys(historicalSales)
                }
            }).session(session);

            if (
                sales.length !==
                Object.keys(historicalSales).length
            ) {
                throw new Error(
                    "Expected historical sales were not found."
                );
            }

            console.log("Historical sales found:", sales.length);

            for (const sale of sales) {

                console.log("\n--------------------------------");
                console.log("Sale ID:", sale.saleId);

                const rates = historicalSales[sale.saleId];

                let calculatedTaxCents = 0;
                let requiresUpdate = false;

                const taxDetails = [];

                for (const item of sale.items) {

                    if (
                        !Object.prototype.hasOwnProperty.call(
                            rates,
                            item.sku
                        )
                    ) {
                        throw new Error(
                            `Unknown historical SKU: ${item.sku}`
                        );
                    }

                    const taxRate = rates[item.sku];

                    const lineTotalCents = toCents(
                        item.lineTotal
                    );

                    const taxCents = Math.round(
                        lineTotalCents * taxRate
                    );

                    const taxAmount = taxCents / 100;

                    calculatedTaxCents += taxCents;

                    // Preserve existing tax snapshots.

                    if (
                        item.taxRate !== undefined &&
                        item.taxRate !== taxRate
                    ) {
                        throw new Error(
                            `Existing tax rate mismatch: ${item.sku}`
                        );
                    }

                    if (
                        item.taxAmount !== undefined &&
                        toCents(item.taxAmount) !== taxCents
                    ) {
                        throw new Error(
                            `Existing tax amount mismatch: ${item.sku}`
                        );
                    }

                    if (
                        item.taxRate === undefined ||
                        item.taxAmount === undefined
                    ) {

                        item.taxRate = taxRate;
                        item.taxAmount = taxAmount;

                        requiresUpdate = true;

                    }

                    taxDetails.push({

                        SKU: item.sku,

                        Product: item.productName,

                        Quantity: item.quantity,

                        TaxRate: `${taxRate * 100}%`,

                        TaxAmount: taxAmount.toFixed(2)

                    });

                }

                console.table(taxDetails);


                // Verify the original transaction tax.

                if (
                    calculatedTaxCents !== toCents(sale.tax)
                ) {
                    throw new Error(
                        `Historical tax mismatch for ${sale.saleId}`
                    );
                }

                console.log(
                    "Original tax:",
                    sale.tax.toFixed(2)
                );

                console.log(
                    "Calculated tax:",
                    (calculatedTaxCents / 100).toFixed(2)
                );

                console.log("Tax verification: PASSED");


                // Save only when explicitly requested.

                if (requiresUpdate) {

                    if (applyChanges) {

                        await sale.save({
                            session,
                            timestamps: false
                        });

                        console.log("Sale updated successfully.");

                    } else {

                        console.log("Sale ready for migration.");

                    }

                    updatedSales++;

                } else {

                    console.log("Tax information already exists.");

                    skippedSales++;

                }

            }

            console.log("\n================================");
            console.log("MIGRATION SUMMARY");
            console.log("================================");

            console.log("Total sales checked:", sales.length);

            console.log(
                applyChanges
                    ? "Sales updated:"
                    : "Sales ready to update:",
                updatedSales
            );

            console.log("Sales skipped:", skippedSales);

        });

        console.log(
            applyChanges
                ? "\nTax migration committed successfully."
                : "\nPreview completed. No database changes made."
        );

    } catch (error) {

        console.error(
            "\nMigration failed:",
            error.message
        );

        process.exitCode = 1;

    } finally {

        if (session) {
            await session.endSession();
        }

        await mongoose.disconnect();

        console.log("MongoDB disconnected.");

    }

}

migrateSaleTax();
