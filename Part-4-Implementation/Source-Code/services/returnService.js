
const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const Sale = require("../models/sale");
const Return = require("../models/return");
const Product = require("../models/product");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");
const Employee = require("../models/employee");

require("../models/role");

const stockSubject = require("../patterns/stockObserver");

const {
    applyReturnLoyalty
} = require("./loyaltyService");


// ==========================================
// MONEY HELPERS
// ==========================================

function toCents(amount) {

    if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount < 0
    ) {

        throw new Error("Invalid monetary amount.");

    }

    const cents = Math.round(amount * 100);

    if (!Number.isSafeInteger(cents)) {

        throw new Error("Monetary amount is too large.");

    }

    return cents;

}


function fromCents(cents) {

    return cents / 100;

}


// ==========================================
// GENERATE UNIQUE RETURN ID
// ==========================================

function generateReturnId() {

    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `RETURN-${date}-${randomUUID()}`;

}


// ==========================================
// FIND ORIGINAL SALE
// ==========================================

async function findSaleForReturn(saleId) {

    const reference = String(saleId || "").trim();

    if (!reference) {

        throw new Error("Please enter a sale ID.");

    }

    const sale = await Sale.findOne({

        saleId: reference

    }).populate("cashier", "name email");

    if (!sale) {

        throw new Error("Original sale was not found.");

    }

    return sale;

}


// ==========================================
// VALIDATE RETURN REQUEST
// ==========================================

function validateReturnRequest(data) {

    if (!data || !mongoose.isValidObjectId(data.saleId)) {

        throw new Error("Invalid original sale reference.");

    }

    if (!Array.isArray(data.items) || data.items.length === 0) {

        throw new Error(
            "Please select at least one product to return."
        );

    }

    const seenItems = new Set();

    return data.items.map(item => {

        if (!item || typeof item !== "object") {

            throw new Error("Invalid return item.");

        }

        const saleItemId = String(
            item.saleItemId || ""
        ).toLowerCase();

        const quantity = Number(item.quantity);

        const reason = String(
            item.reason || ""
        ).trim();

        const condition = String(
            item.condition || ""
        );

        if (!mongoose.isValidObjectId(saleItemId)) {

            throw new Error("Invalid sale item reference.");

        }

        if (seenItems.has(saleItemId)) {

            throw new Error(
                "Duplicate return items are not allowed."
            );

        }

        seenItems.add(saleItemId);

        if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0
        ) {

            throw new Error(
                "Return quantity must be a positive integer."
            );

        }

        if (!reason || reason.length > 500) {

            throw new Error(
                "Please provide a valid return reason."
            );

        }

        if (
            !["sellable", "damaged", "expired"]
                .includes(condition)
        ) {

            throw new Error("Invalid product condition.");

        }

        return {

            saleItemId,

            quantity,

            reason,

            condition

        };

    });

}


// ==========================================
// CALCULATE DISCOUNT-ADJUSTED REFUND
// ==========================================

function calculateRefund(saleItem, quantity) {

    if (
        saleItem.taxRate == null ||
        saleItem.taxAmount == null
    ) {

        throw new Error(
            `Historical tax information is missing for ${saleItem.sku}.`
        );

    }

    const purchasedQuantity =
        saleItem.quantity;

    const previouslyReturned =
        saleItem.returnedQuantity || 0;


    // ======================================
    // VALIDATE RETURN QUANTITIES
    // ======================================

    if (
        !Number.isSafeInteger(purchasedQuantity) ||
        purchasedQuantity <= 0 ||

        !Number.isSafeInteger(previouslyReturned) ||
        previouslyReturned < 0 ||

        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||

        previouslyReturned + quantity >
            purchasedQuantity
    ) {

        throw new Error(
            "Invalid refund quantity."
        );

    }


    // ======================================
    // ORIGINAL PURCHASE INFORMATION
    // ======================================

    const originalTaxCents =
        toCents(saleItem.taxAmount);

    const originalDiscountCents =
        toCents(saleItem.discountAmount ?? 0);

    const unitPriceCents =
        toCents(saleItem.unitPrice);

    const originalGrossCents =

        unitPriceCents *
        purchasedQuantity;

    if (
        !Number.isSafeInteger(originalGrossCents) ||

        originalDiscountCents >
            originalGrossCents ||

        originalGrossCents !==
            toCents(saleItem.lineTotal)
    ) {

        throw new Error(
            "Original sale item amount is inconsistent."
        );

    }


    // ======================================
    // PROPORTIONAL ROUNDING
    // ======================================

    // BigInt arithmetic prevents multiplication
    // precision errors during refund allocation.

    function proportionalRound(amount, units) {

        const numerator =

            BigInt(amount) *
            BigInt(units);

        const denominator =
            BigInt(purchasedQuantity);

        return Number(

            (2n * numerator + denominator) /
            (2n * denominator)

        );

    }


    // ======================================
    // CALCULATE RETURNED DISCOUNT
    // ======================================

    const previousDiscountCents =
        proportionalRound(

            originalDiscountCents,

            previouslyReturned

        );

    const cumulativeDiscountCents =
        proportionalRound(

            originalDiscountCents,

            previouslyReturned + quantity

        );

    const discountReturnedCents =

        cumulativeDiscountCents -
        previousDiscountCents;


    // ======================================
    // CALCULATE NET REFUND SUBTOTAL
    // ======================================

    const grossRefundCents =

        unitPriceCents *
        quantity;

    const refundSubtotalCents =

        grossRefundCents -
        discountReturnedCents;


    // ======================================
    // CALCULATE HISTORICAL TAX REFUND
    // ======================================

    const previousTaxCents =
        proportionalRound(

            originalTaxCents,

            previouslyReturned

        );

    const cumulativeTaxCents =
        proportionalRound(

            originalTaxCents,

            previouslyReturned + quantity

        );

    const refundTaxCents =

        cumulativeTaxCents -
        previousTaxCents;


    // ======================================
    // CALCULATE TOTAL REFUND
    // ======================================

    const refundTotalCents =

        refundSubtotalCents +
        refundTaxCents;

    if (
        ![
            grossRefundCents,
            discountReturnedCents,
            refundSubtotalCents,
            refundTaxCents,
            refundTotalCents
        ].every(value =>

            Number.isSafeInteger(value) &&
            value >= 0

        )
    ) {

        throw new Error(
            "Invalid discounted refund calculation."
        );

    }

    return {

        grossRefundCents,

        discountReturnedCents,

        refundSubtotalCents,

        refundTaxCents,

        refundTotalCents

    };

}


// ==========================================
// PROCESS RETURN
// ==========================================

async function processReturn(data, employeeId) {

    const requestedItems =
        validateReturnRequest(data);

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error("Invalid employee reference.");

    }

    const returnId =
        generateReturnId();

    const session =
        await mongoose.startSession();

    let result;

    let observerEvents = [];

    try {

        await session.withTransaction(async () => {


            // Reset events if MongoDB retries
            // the transaction.

            observerEvents = [];


            // ==================================
            // VERIFY EMPLOYEE AUTHORIZATION
            // ==================================

            const employee = await Employee.findById(

                employeeId

            ).populate("role").session(session);

            if (
                !employee ||

                employee.status !== "active" ||

                !employee.role ||

                !["cashier", "manager"]
                    .includes(employee.role.name)
            ) {

                throw new Error(
                    "Employee is not authorized to process returns."
                );

            }


            // ==================================
            // RETRIEVE ORIGINAL SALE
            // ==================================

            const sale = await Sale.findById(

                data.saleId

            ).session(session);

            if (!sale) {

                throw new Error(
                    "Original sale was not found."
                );

            }

            if (sale.status === "returned") {

                throw new Error(
                    "This sale has already been fully returned."
                );

            }

            if (
                !["completed", "partiallyReturned"]
                    .includes(sale.status)
            ) {

                throw new Error(
                    "This sale is not eligible for returns."
                );

            }


            // ==================================
            // VERIFY ORIGINAL LOYALTY PROCESSING
            // ==================================

            if (
                sale.customer &&
                sale.loyaltyProcessed !== true
            ) {

                throw new Error(
                    "Original sale loyalty processing is not confirmed."
                );

            }


            // ==================================
            // VALIDATE HISTORICAL TAX INFORMATION
            // ==================================

            const historicalTaxCents = sale.items.reduce(

                (sum, item) => {

                    if (item.taxAmount == null) {

                        throw new Error(
                            "Original item tax information is missing."
                        );

                    }

                    return sum +
                        toCents(item.taxAmount);

                },

                0

            );

            if (
                !Number.isSafeInteger(historicalTaxCents) ||
                historicalTaxCents !== toCents(sale.tax)
            ) {

                throw new Error(
                    "Original sale tax information is inconsistent."
                );

            }


            // ==================================
            // VALIDATE ORIGINAL DISCOUNTS
            // ==================================

            const historicalDiscountCents =
                sale.items.reduce(

                    (sum, item) =>

                        sum + toCents(
                            item.discountAmount ?? 0
                        ),

                    0

                );

            if (
                !Number.isSafeInteger(
                    historicalDiscountCents
                ) ||

                historicalDiscountCents !==
                    toCents(sale.loyaltyDiscount ?? 0)
            ) {

                throw new Error(
                    "Original sale discount information is inconsistent."
                );

            }

            if (
                !sale.customer &&
                historicalDiscountCents !== 0
            ) {

                throw new Error(
                    "Guest sale cannot contain loyalty discounts."
                );

            }


            // ==================================
            // RETRIEVE PREVIOUS RETURNS
            // ==================================

            const previousReturns = await Return.find({

                sale: sale._id,

                status: "completed"

            }).session(session);


            // ==================================
            // INITIALIZE RETURN INFORMATION
            // ==================================

            const returnItems = [];

            let refundSubtotalCents = 0;

            let refundTaxCents = 0;

            let loyaltyDiscountReturnedCents = 0;

            const today = new Date()
                .toISOString()
                .slice(0, 10);


            // ==================================
            // PROCESS EACH REQUESTED RETURN ITEM
            // ==================================

            for (const request of requestedItems) {

                const saleItem = sale.items.id(

                    request.saleItemId

                );

                if (!saleItem) {

                    throw new Error(
                        "Selected product does not belong to this sale."
                    );

                }


                // ==============================
                // VALIDATE REMAINING QUANTITY
                // ==============================

                const previouslyReturned =

                    saleItem.returnedQuantity || 0;

                const remainingQuantity =

                    saleItem.quantity -
                    previouslyReturned;

                if (request.quantity > remainingQuantity) {

                    throw new Error(

                        `Only ${remainingQuantity} unit(s) of ` +
                        `${saleItem.productName} can be returned.`

                    );

                }


                // ==============================
                // CALCULATE DISCOUNTED REFUND
                // ==============================

                const refund = calculateRefund(

                    saleItem,

                    request.quantity

                );


                // ==============================
                // RETRIEVE ORIGINAL PRODUCT
                // ==============================

                const product = await Product.findById(

                    saleItem.product

                ).session(session);

                if (!product) {

                    throw new Error(
                        "Original product no longer exists."
                    );

                }


                // ==============================
                // TRACK PREVIOUS BATCH RETURNS
                // ==============================

                const usedAllocations =
                    new Map();

                let historicalReturnedQuantity = 0;

                for (const oldReturn of previousReturns) {

                    for (const oldItem of oldReturn.items) {

                        if (
                            String(oldItem.saleItemId) !==
                            String(saleItem._id)
                        ) {

                            continue;

                        }

                        historicalReturnedQuantity +=

                            oldItem.quantity;

                        for (
                            const allocation
                            of oldItem.batchAllocations
                        ) {

                            const key =
                                String(allocation.batch);

                            usedAllocations.set(

                                key,

                                (usedAllocations.get(key) || 0) +
                                allocation.quantity

                            );

                        }

                    }

                }

                if (
                    historicalReturnedQuantity !==
                    previouslyReturned
                ) {

                    throw new Error(
                        "Previous return records are inconsistent."
                    );

                }


                // ==============================
                // INITIALIZE BATCH RESTORATION
                // ==============================

                let quantityToAllocate =
                    request.quantity;

                let restockedQuantity = 0;

                const returnBatchAllocations = [];


                // ==============================
                // ALLOCATE ORIGINAL STOCK BATCHES
                // ==============================

                for (
                    const originalAllocation
                    of saleItem.batchAllocations
                ) {

                    if (quantityToAllocate === 0) {

                        break;

                    }

                    const batchKey =
                        String(originalAllocation.batch);

                    const alreadyReturned =

                        usedAllocations.get(batchKey) || 0;

                    const availableQuantity =

                        originalAllocation.quantity -
                        alreadyReturned;

                    if (availableQuantity <= 0) {

                        continue;

                    }

                    const allocatedQuantity =
                        Math.min(

                            quantityToAllocate,

                            availableQuantity

                        );


                    // ==========================
                    // RETRIEVE ORIGINAL BATCH
                    // ==========================

                    const batch = await StockBatch.findById(

                        originalAllocation.batch

                    ).session(session);

                    let restored = false;

                    const validBatch =

                        batch &&

                        String(batch.product) ===
                            String(product._id) &&

                        batch.batchId ===
                            originalAllocation.batchId;

                    const isExpired =

                        validBatch &&

                        batch.expiryDate &&

                        batch.expiryDate
                            .toISOString()
                            .slice(0, 10) < today;


                    // ==========================
                    // RESTORE ELIGIBLE STOCK
                    // ==========================

                    // Damaged and expired products
                    // are refunded but not restocked.

                    if (

                        request.condition === "sellable" &&

                        product.status === "active" &&

                        validBatch &&

                        !isExpired

                    ) {

                        const updatedQuantity =

                            batch.quantity +
                            allocatedQuantity;

                        if (
                            !Number.isSafeInteger(
                                updatedQuantity
                            )
                        ) {

                            throw new Error(
                                "Invalid updated batch quantity."
                            );

                        }

                        batch.quantity =
                            updatedQuantity;

                        await batch.save({

                            session

                        });

                        restockedQuantity +=

                            allocatedQuantity;

                        restored = true;

                    }


                    // ==========================
                    // SAVE RETURN BATCH ALLOCATION
                    // ==========================

                    returnBatchAllocations.push({

                        batch: originalAllocation.batch,

                        batchId: originalAllocation.batchId,

                        quantity: allocatedQuantity,

                        restored

                    });

                    usedAllocations.set(

                        batchKey,

                        alreadyReturned +
                        allocatedQuantity

                    );

                    quantityToAllocate -=

                        allocatedQuantity;

                }


                // ==============================
                // VERIFY COMPLETE ALLOCATION
                // ==============================

                if (quantityToAllocate !== 0) {

                    throw new Error(
                        "Original batch allocations are insufficient."
                    );

                }


                // ==============================
                // UPDATE PRODUCT INVENTORY
                // ==============================

                const previousQuantity =
                    product.quantity;

                const newQuantity =

                    previousQuantity +
                    restockedQuantity;

                if (!Number.isSafeInteger(newQuantity)) {

                    throw new Error(
                        "Invalid updated product quantity."
                    );

                }

                if (restockedQuantity > 0) {

                    product.quantity =
                        newQuantity;

                    await product.save({

                        session

                    });


                    // Queue Observer notification.
                    // Notification occurs after commit.

                    observerEvents.push({

                        type: "RETURN",

                        product: product.toObject(),

                        quantityDelta: restockedQuantity

                    });

                }


                // ==============================
                // RECORD STOCK MOVEMENT
                // ==============================

                await StockMovement.create([{

                    product: product._id,

                    movementType: "RETURN",

                    quantityDelta: restockedQuantity,

                    previousQuantity,

                    newQuantity,

                    reason:

                        `Return: ${request.reason}. ` +
                        `Condition: ${request.condition}. ` +
                        `Restocked: ${restockedQuantity}`,

                    performedBy: employeeId,

                    referenceId: returnId

                }], {

                    session

                });


                // ==============================
                // UPDATE ORIGINAL SALE ITEM
                // ==============================

                saleItem.returnedQuantity =

                    previouslyReturned +
                    request.quantity;


                // ==============================
                // PREPARE RETURN ITEM RECORD
                // ==============================

                returnItems.push({

                    saleItemId: saleItem._id,

                    product: product._id,

                    productName: saleItem.productName,

                    sku: saleItem.sku,

                    quantity: request.quantity,

                    unitPrice: saleItem.unitPrice,

                    discountAmount: fromCents(

                        refund.discountReturnedCents

                    ),

                    refundSubtotal: fromCents(

                        refund.refundSubtotalCents

                    ),

                    refundTax: fromCents(

                        refund.refundTaxCents

                    ),

                    refundTotal: fromCents(

                        refund.refundTotalCents

                    ),

                    reason: request.reason,

                    condition: request.condition,

                    restockedQuantity,

                    batchAllocations:
                        returnBatchAllocations

                });


                // ==============================
                // ACCUMULATE REFUND TOTALS
                // ==============================

                refundSubtotalCents +=

                    refund.refundSubtotalCents;

                refundTaxCents +=

                    refund.refundTaxCents;

                loyaltyDiscountReturnedCents +=

                    refund.discountReturnedCents;

            }


            // ==================================
            // CALCULATE TOTAL REFUND
            // ==================================

            const refundTotalCents =

                refundSubtotalCents +
                refundTaxCents;

            if (
                ![
                    refundSubtotalCents,
                    refundTaxCents,
                    refundTotalCents,
                    loyaltyDiscountReturnedCents
                ].every(value =>

                    Number.isSafeInteger(value) &&
                    value >= 0

                )
            ) {

                throw new Error(
                    "Invalid return transaction totals."
                );

            }


            // ==================================
            // VALIDATE PREVIOUS REFUND AMOUNTS
            // ==================================

            const previousRefundCents =
                previousReturns.reduce(

                    (sum, record) =>

                        sum + toCents(
                            record.refundTotal
                        ),

                    0

                );

            const cumulativeRefundCents =

                previousRefundCents +
                refundTotalCents;

            if (
                !Number.isSafeInteger(
                    cumulativeRefundCents
                ) ||

                cumulativeRefundCents >
                    toCents(sale.total)
            ) {

                throw new Error(
                    "Refund exceeds the original sale total."
                );

            }


            // ==================================
            // VALIDATE CUMULATIVE RETURN AMOUNTS
            // ==================================

            const originalSubtotalCents =
                toCents(sale.subtotal);

            const originalDiscountCents =
                toCents(sale.loyaltyDiscount ?? 0);

            const originalNetSubtotalCents =

                originalSubtotalCents -
                originalDiscountCents;

            const previousSubtotalCents =
                previousReturns.reduce(

                    (sum, record) =>

                        sum + toCents(
                            record.refundSubtotal
                        ),

                    0

                );

            const previousTaxCents =
                previousReturns.reduce(

                    (sum, record) =>

                        sum + toCents(
                            record.refundTax
                        ),

                    0

                );

            const previousDiscountCents =
                previousReturns.reduce(

                    (sum, record) =>

                        sum + toCents(
                            record.loyaltyDiscountReturned ?? 0
                        ),

                    0

                );

            const cumulativeSubtotalCents =

                previousSubtotalCents +
                refundSubtotalCents;

            const cumulativeTaxCents =

                previousTaxCents +
                refundTaxCents;

            const cumulativeDiscountCents =

                previousDiscountCents +
                loyaltyDiscountReturnedCents;


            // Verify safe monetary values.

            if (
                ![
                    originalNetSubtotalCents,
                    cumulativeSubtotalCents,
                    cumulativeTaxCents,
                    cumulativeDiscountCents
                ].every(value =>

                    Number.isSafeInteger(value) &&
                    value >= 0

                )
            ) {

                throw new Error(
                    "Invalid cumulative return amount."
                );

            }


            // Verify original purchase limits.

            if (

                cumulativeSubtotalCents >
                    originalNetSubtotalCents ||

                cumulativeTaxCents >
                    toCents(sale.tax) ||

                cumulativeDiscountCents >
                    originalDiscountCents

            ) {

                throw new Error(
                    "Cumulative return exceeds original purchase amounts."
                );

            }


            // ==================================
            // DETERMINE ORIGINAL SALE STATUS
            // ==================================

            const fullyReturned = sale.items.every(

                item =>

                    item.returnedQuantity ===
                    item.quantity

            );


            // A full return must exactly match
            // the original purchase amounts.

            if (fullyReturned) {

                if (

                    cumulativeSubtotalCents !==
                        originalNetSubtotalCents ||

                    cumulativeTaxCents !==
                        toCents(sale.tax) ||

                    cumulativeDiscountCents !==
                        originalDiscountCents ||

                    cumulativeSubtotalCents +
                        cumulativeTaxCents !==
                            toCents(sale.total)

                ) {

                    throw new Error(
                        "Full return does not match original purchase totals."
                    );

                }

            }

            sale.status = fullyReturned

                ? "returned"

                : "partiallyReturned";


            // Save the original sale status
            // inside the current transaction.

            await sale.save({

                session

            });


            // ==================================
            // PREPARE COMPLETED RETURN RECORD
            // ==================================

            const returnData = {

                returnId,

                sale: sale._id,

                saleId: sale.saleId,

                items: returnItems,

                refundSubtotal: fromCents(

                    refundSubtotalCents

                ),

                refundTax: fromCents(

                    refundTaxCents

                ),

                refundTotal: fromCents(

                    refundTotalCents

                ),

                loyaltyDiscountReturned: fromCents(

                    loyaltyDiscountReturnedCents

                ),

                refundMethod: sale.paymentMethod,

                processedBy: employeeId,

                status: "completed"

            };


            // ==================================
            // CUSTOMER LOYALTY INTEGRATION
            // ==================================

            // This function handles both guest
            // and registered customer returns.
            //
            // Registered customer returns:
            // 1. Reverse previously earned points.
            // 2. Restore redeemed points.
            // 3. Update customer loyalty balance.
            // 4. Update customer total spending.
            // 5. Save loyalty transaction records.
            // 6. Save the completed return record.
            //
            // All operations use the same session.

            const returnRecord =
                await applyReturnLoyalty(

                    sale,

                    returnData,

                    employeeId,

                    session

                );

            result = returnRecord;

        });

    } finally {

        await session.endSession();

    }


    // ======================================
    // OBSERVER DESIGN PATTERN
    // ======================================

    // Notify observers only after the complete
    // database transaction commits successfully.
    //
    // Observer errors must not cause a committed
    // return to appear unsuccessful.

    for (const event of observerEvents) {

        try {

            await stockSubject.notify(event);

        } catch (error) {

            console.error(

                "Return observer error:",

                error.message

            );

        }

    }

    return result;

}


// ==========================================
// GET RETURN HISTORY
// ==========================================

async function getReturnHistory() {

    return Return.find()

        .populate("processedBy", "name email")

        .sort({

            createdAt: -1

        });

}


// ==========================================
// GET RETURN DETAILS
// ==========================================

async function getReturnById(id) {

    if (!mongoose.isValidObjectId(id)) {

        throw new Error(
            "Invalid return reference."
        );

    }

    const record = await Return.findById(id)

        .populate("processedBy", "name email")

        .populate("sale", "saleId status total");

    if (!record) {

        throw new Error(
            "Return transaction was not found."
        );

    }

    return record;

}


// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {

    findSaleForReturn,

    processReturn,

    getReturnHistory,

    getReturnById

};
