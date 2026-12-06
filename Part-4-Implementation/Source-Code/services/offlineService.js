const mongoose = require("mongoose");

const Sale = require("../models/sale");

const salesService = require("./salesService");


// ==========================================
// INITIALIZE OFFLINE DATABASE INDEXES
// ==========================================

let indexInitialization;

async function initializeOfflineIndexes() {

    if (!indexInitialization) {

        indexInitialization = Sale.createIndexes()
            .catch(error => {

                indexInitialization = null;

                throw error;

            });

    }

    await indexInitialization;

}


// ==========================================
// VALIDATE OFFLINE TRANSACTION
// ==========================================

function validateOfflineTransaction(data) {

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {

        throw new Error(
            "Invalid offline transaction."
        );

    }


    // Validate the unique transaction ID.

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
        typeof data.offlineTransactionId !== "string" ||
        !uuidPattern.test(data.offlineTransactionId)
    ) {

        throw new Error(
            "Invalid offline transaction ID."
        );

    }


    // Validate shopping cart.

    if (
        !Array.isArray(data.items) ||
        data.items.length === 0
    ) {

        throw new Error(
            "Shopping cart is empty."
        );

    }

    for (const item of data.items) {

        if (
            !item ||
            !mongoose.isValidObjectId(item.productId)
        ) {

            throw new Error(
                "Invalid product ID."
            );

        }

        if (
            !Number.isSafeInteger(item.quantity) ||
            item.quantity <= 0
        ) {

            throw new Error(
                "Invalid product quantity."
            );

        }

    }


    // Validate the confirmed transaction total.

    if (
        !Number.isSafeInteger(data.expectedTotalCents) ||
        data.expectedTotalCents < 0
    ) {

        throw new Error(
            "Invalid confirmed sale total."
        );

    }


    // Validate cash payment.

    if (
        typeof data.amountPaid !== "number" ||
        !Number.isFinite(data.amountPaid) ||
        data.amountPaid < 0 ||
        !Number.isSafeInteger(
            Math.round(data.amountPaid * 100)
        )
    ) {

        throw new Error(
            "Invalid payment amount."
        );

    }


    // Offline synchronization supports guest
    // cash transactions only.

    if (
        data.paymentMethod !== undefined &&
        data.paymentMethod !== "cash"
    ) {

        throw new Error(
            "Offline synchronization supports cash payments only."
        );

    }

    if (
        data.customerId ||
        Number(data.redeemPoints ?? 0) !== 0
    ) {

        throw new Error(
            "Offline synchronization supports guest checkout only."
        );

    }

}


// ==========================================
// SYNCHRONIZE OFFLINE SALE
// ==========================================

async function synchronizeSale(data, employeeId) {

    validateOfflineTransaction(data);


    // Validate employee ID.

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error(
            "Invalid employee ID."
        );

    }


    // Ensure the unique transaction index exists.

    await initializeOfflineIndexes();


    // Prepare checkout information.
    // Prices and taxes are calculated by the
    // existing Sales Service.

    const checkoutData = {

        offlineTransactionId:
            data.offlineTransactionId.toLowerCase(),

        items: data.items.map(item => ({

            productId: String(item.productId),

            quantity: item.quantity

        })),

        paymentMethod: "cash",

        amountPaid: data.amountPaid,

        expectedTotalCents:
            data.expectedTotalCents,

        customerId: null,

        redeemPoints: 0

    };


    let sale;


    // ======================================
    // PROCESS SALES TRANSACTION
    // ======================================

    try {

        sale = await salesService.processSale(

            checkoutData,

            employeeId

        );

    } catch (error) {


        // If two synchronization requests arrive
        // simultaneously, the unique database index
        // prevents both transactions from committing.

        const duplicateOfflineTransaction =

            error.code === 11000 &&

            (
                error.keyPattern?.offlineTransactionId === 1 ||

                error.keyValue?.offlineTransactionId !== undefined
            );


        if (duplicateOfflineTransaction) {

            // Retry using the same transaction ID.
            // Sales Service verifies the original
            // cashier and request hash before
            // returning the existing sale.

            sale = await salesService.processSale(

                checkoutData,

                employeeId

            );

        } else {

            throw error;

        }

    }


    if (!sale) {

        throw new Error(
            "Offline synchronization could not be confirmed."
        );

    }


    // ======================================
    // RETURN SYNCHRONIZATION RESULT
    // ======================================

    return {

        id: String(sale._id),

        saleId: sale.saleId,

        offlineTransactionId:
            sale.offlineTransactionId,

        subtotal: sale.subtotal,

        tax: sale.tax,

        total: sale.total,

        paymentMethod: sale.paymentMethod,

        amountPaid: sale.amountPaid,

        change: sale.change,

        status: sale.status,

        synchronizedAt: sale.createdAt,

        receiptUrl:
            `/sales/${sale._id}/receipt`

    };

}


// ==========================================
// GET SYNCHRONIZED SALES
// ==========================================

async function getSynchronizedSales(employeeId) {

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error(
            "Invalid employee ID."
        );

    }

    return await Sale.find({

        cashier: employeeId,

        offlineTransactionId: {

            $exists: true

        }

    })

        .select("-offlineRequestHash")

        .sort({ createdAt: -1 })

        .limit(100)

        .lean();

}


// ==========================================
// GET SYNCHRONIZATION STATISTICS
// ==========================================

async function getSynchronizationStats(employeeId) {

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error(
            "Invalid employee ID."
        );

    }

    const results = await Sale.aggregate([

        {

            $match: {

                cashier:
                    new mongoose.Types.ObjectId(
                        String(employeeId)
                    ),

                offlineTransactionId: {

                    $exists: true

                }

            }

        },

        {

            $group: {

                _id: null,

                totalSynchronized: {

                    $sum: 1

                },

                totalSalesAmount: {

                    $sum: "$total"

                },

                totalItems: {

                    $sum: {

                        $sum: "$items.quantity"

                    }

                }

            }

        }

    ]);

    const stats = results[0] || {

        totalSynchronized: 0,

        totalSalesAmount: 0,

        totalItems: 0

    };

    return {

        totalSynchronized:
            stats.totalSynchronized,

        totalSalesAmount:
            Math.round(stats.totalSalesAmount * 100) / 100,

        totalItems:
            stats.totalItems

    };

}


// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {

    initializeOfflineIndexes,

    validateOfflineTransaction,

    synchronizeSale,

    getSynchronizedSales,

    getSynchronizationStats

};
