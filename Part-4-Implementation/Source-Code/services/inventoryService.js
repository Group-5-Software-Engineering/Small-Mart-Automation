
const mongoose = require("mongoose");

const Product = require("../models/product");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

const stockSubject = require("../patterns/stockObserver");


// ==========================================
// RECEIVE NEW STOCK
// ==========================================

async function receiveStock(data, employeeId) {

    const productId = data.productId;
    const batchId = String(data.batchId || "").trim();
    const quantity = Number(data.quantity);

    const reason =
        String(data.reason || "").trim() ||
        "New supplier shipment";

    const expiryDate = data.expiryDate
        ? new Date(data.expiryDate)
        : null;


    // Validate shipment information

    if (!mongoose.isValidObjectId(productId)) {
        throw new Error("Please select a valid product.");
    }

    if (!batchId) {
        throw new Error("Batch ID is required.");
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw new Error(
            "Quantity must be a positive whole number."
        );
    }

    if (expiryDate && Number.isNaN(expiryDate.getTime())) {
        throw new Error("Invalid expiry date.");
    }

    if (expiryDate) {

        const today = new Date();
        const todayDate = today.toISOString().slice(0, 10);

        if (expiryDate.toISOString().slice(0, 10) < todayDate) {
            throw new Error(
                "Cannot receive already expired stock."
            );
        }
    }


    const session = await mongoose.startSession();

    let result;

    try {

        // Execute all operations in one transaction

        await session.withTransaction(async () => {

            const product = await Product.findOne({
                _id: productId,
                status: "active"
            }).session(session);

            if (!product) {
                throw new Error(
                    "Active product not found."
                );
            }


            // Prevent duplicate batch IDs

            const existingBatch = await StockBatch.findOne({
                batchId: batchId
            }).session(session);

            if (existingBatch) {
                throw new Error(
                    "This Batch ID already exists."
                );
            }


            const previousQuantity = product.quantity;

            const newQuantity =
                previousQuantity + quantity;

            if (!Number.isSafeInteger(newQuantity)) {
                throw new Error("Stock quantity is too large.");
            }


            // 1. Create stock batch

            const [batch] = await StockBatch.create([{

                batchId: batchId,

                product: product._id,

                quantity: quantity,

                expiryDate: expiryDate,

                receivedDate: new Date(),

                receivedBy: employeeId

            }], { session });


            // 2. Update product quantity

            product.quantity = newQuantity;

            await product.save({ session });


            // 3. Create stock movement record

            await StockMovement.create([{

                product: product._id,

                movementType: "RECEIVE",

                quantityDelta: quantity,

                previousQuantity: previousQuantity,

                newQuantity: newQuantity,

                reason: reason,

                performedBy: employeeId,

                referenceId: batchId

            }], { session });


            result = {

                product: product,

                batch: batch,

                previousQuantity: previousQuantity,

                newQuantity: newQuantity,

                quantityDelta: quantity

            };

        });

    } catch (error) {

        if (error.code === 11000) {
            throw new Error(
                "This Batch ID already exists."
            );
        }

        throw error;

    } finally {

        await session.endSession();

    }


    // Notify observers only after successful commit

    await stockSubject.notify({

        type: "RECEIVE",

        product: result.product,

        quantityDelta: quantity

    });


    return result;

}


// ==========================================
// GET ALL INVENTORY PRODUCTS
// ==========================================

async function getInventory() {

    return await Product.find({

        status: "active"

    }).sort({ name: 1 });

}


// ==========================================
// GET INVENTORY STATISTICS
// ==========================================

async function getInventoryStats() {

    const products = await getInventory();

    const totalProducts = products.length;

    const totalStock = products.reduce(

        (total, product) =>
            total + product.quantity,

        0

    );

    const lowStock = products.filter(

        product =>
            product.quantity <= product.reorderThreshold

    ).length;

    const outOfStock = products.filter(

        product => product.quantity === 0

    ).length;

    return {

        totalProducts,

        totalStock,

        lowStock,

        outOfStock

    };

}


// ==========================================
// GET LOW STOCK PRODUCTS
// ==========================================

async function getLowStockProducts() {

    return await Product.find({

        status: "active",

        $expr: {

            $lte: [
                "$quantity",
                "$reorderThreshold"
            ]

        }

    }).sort({ quantity: 1 });

}


// ==========================================
// GET STOCK MOVEMENT HISTORY
// ==========================================

async function getStockMovements() {

    return await StockMovement.find()

        .populate("product", "name sku")

        .populate("performedBy", "name email")

        .sort({ createdAt: -1 });

}


// ==========================================
// GET STOCK BATCHES
// ==========================================

async function getStockBatches() {

    return await StockBatch.find({

        quantity: { $gt: 0 }

    })

        .populate("product", "name sku")

        .populate("receivedBy", "name")

        .sort({ receivedDate: -1 });

}


// ==========================================
// GET EXPIRY INFORMATION
// ==========================================

async function getExpiryInformation() {

    const today = new Date();

    const todayDate = new Date(
        today.toISOString().slice(0, 10)
    );

    const next30Days = new Date(todayDate);

    next30Days.setUTCDate(
        next30Days.getUTCDate() + 30
    );


    // Already expired stock

    const expiredBatches = await StockBatch.find({

        quantity: { $gt: 0 },

        expiryDate: {
            $ne: null,
            $lt: todayDate
        }

    })

        .populate("product", "name sku")

        .sort({ expiryDate: 1 });


    // Stock expiring within 30 days

    const expiringSoon = await StockBatch.find({

        quantity: { $gt: 0 },

        expiryDate: {

            $gte: todayDate,

            $lte: next30Days

        }

    })

        .populate("product", "name sku")

        .sort({ expiryDate: 1 });


    return {

        expiredBatches,

        expiringSoon

    };

}


// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {

    receiveStock,

    getInventory,

    getInventoryStats,

    getLowStockProducts,

    getStockMovements,

    getStockBatches,

    getExpiryInformation

};
