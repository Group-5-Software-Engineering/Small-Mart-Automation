
const mongoose = require("mongoose");

const { randomUUID } = require("crypto");

const Customer = require("../models/customer");

const Sale = require("../models/sale");
const Return = require("../models/return");

const LoyaltyTransaction =
    require("../models/loyaltyTransaction");

const {
    LOYALTY_RULES,
    calculateEarnedPoints,
    calculateRedemptionDiscount
} = require("../config/loyalty");


// ==========================================
// MONEY CONVERSION HELPERS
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
// GENERATE LOYALTY TRANSACTION ID
// ==========================================

function generateTransactionId() {

    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `LOY-${date}-${randomUUID()}`;

}


// ==========================================
// REQUIRE ACTIVE DATABASE TRANSACTION
// ==========================================

function requireTransaction(session) {

    if (!session || !session.inTransaction()) {

        throw new Error(
            "Loyalty updates require an active database transaction."
        );

    }

}


// ==========================================
// GET CUSTOMER FOR CHECKOUT
// ==========================================

async function getCustomerForCheckout(
    customerId,
    session
) {

    requireTransaction(session);

    if (!mongoose.isValidObjectId(customerId)) {

        throw new Error("Invalid customer ID.");

    }

    const customer = await Customer.findOne({

        _id: customerId,

        status: "active"

    }).session(session);

    if (!customer) {

        throw new Error(
            "Active customer was not found."
        );

    }

    return customer;

}


// ==========================================
// CALCULATE AVAILABLE REDEMPTION
// ==========================================

function getMaximumRedeemablePoints(
    balance,
    subtotal
) {

    if (!Number.isSafeInteger(balance)) {

        throw new Error("Invalid loyalty balance.");

    }

    const availablePoints = Math.max(0, balance);

    const subtotalCents = toCents(subtotal);

    const blockValueCents = toCents(
        LOYALTY_RULES.REDEMPTION_VALUE
    );

    const blocksFromBalance = Math.floor(

        availablePoints /
        LOYALTY_RULES.REDEMPTION_POINTS

    );

    const blocksFromSubtotal = Math.floor(

        subtotalCents / blockValueCents

    );

    return Math.min(

        blocksFromBalance,

        blocksFromSubtotal

    ) * LOYALTY_RULES.REDEMPTION_POINTS;

}


// ==========================================
// CALCULATE LOYALTY SUMMARY
// ==========================================

function calculateLoyaltySummary(
    customer,
    subtotal,
    requestedPoints = 0
) {

    const subtotalCents = toCents(subtotal);

    if (
        !Number.isSafeInteger(requestedPoints) ||
        requestedPoints < 0
    ) {

        throw new Error(
            "Invalid loyalty redemption points."
        );

    }


    // Guest checkout

    if (!customer) {

        if (requestedPoints !== 0) {

            throw new Error(
                "Select a registered customer before redeeming points."
            );

        }

        return {

            customer: null,

            customerName: "",

            customerMembershipId: "",

            loyaltyPointsEarned: 0,

            loyaltyPointsRedeemed: 0,

            loyaltyDiscount: 0,

            loyaltyBalanceBefore: 0,

            loyaltyBalanceAfter: 0,

            eligibleSubtotal: fromCents(
                subtotalCents
            )

        };

    }


    // Validate customer membership

    if (customer.status !== "active") {

        throw new Error(
            "Customer membership is inactive."
        );

    }

    const balanceBefore = customer.loyaltyPoints;

    if (!Number.isSafeInteger(balanceBefore)) {

        throw new Error(
            "Invalid customer loyalty balance."
        );

    }


    // Validate redemption blocks

    const discount = calculateRedemptionDiscount(
        requestedPoints
    );

    const maximumPoints = getMaximumRedeemablePoints(

        balanceBefore,

        subtotal

    );

    if (requestedPoints > maximumPoints) {

        throw new Error(
            "Requested points exceed the available redemption limit."
        );

    }

    const discountCents = toCents(discount);

    const eligibleSubtotalCents =
        subtotalCents - discountCents;

    const earnedPoints = calculateEarnedPoints(

        fromCents(eligibleSubtotalCents)

    );

    const balanceAfter =

        balanceBefore -

        requestedPoints +

        earnedPoints;

    if (!Number.isSafeInteger(balanceAfter)) {

        throw new Error(
            "Resulting loyalty balance is too large."
        );

    }

    return {

        customer: customer._id,

        customerName: customer.name,

        customerMembershipId: customer.customerId,

        loyaltyPointsEarned: earnedPoints,

        loyaltyPointsRedeemed: requestedPoints,

        loyaltyDiscount: discount,

        loyaltyBalanceBefore: balanceBefore,

        loyaltyBalanceAfter: balanceAfter,

        eligibleSubtotal: fromCents(
            eligibleSubtotalCents
        )

    };

}


// ==========================================
// ALLOCATE DISCOUNT ACROSS SALE ITEMS
// ==========================================

function allocateDiscount(items, discountAmount) {

    if (!Array.isArray(items) || items.length === 0) {

        throw new Error(
            "Sale items are required."
        );

    }

    const discountCents = toCents(discountAmount);

    const lineTotals = items.map(item =>

        toCents(item.lineTotal)

    );

    const subtotalCents = lineTotals.reduce(

        (sum, amount) => sum + amount,

        0

    );

    if (!Number.isSafeInteger(subtotalCents)) {

        throw new Error(
            "Sale subtotal is too large."
        );

    }

    if (discountCents > subtotalCents) {

        throw new Error(
            "Discount cannot exceed the subtotal."
        );

    }

    if (discountCents === 0) {

        return items.map(item => ({

            ...item,

            discountAmount: 0

        }));

    }

    let cumulativeSubtotal = 0;

    let allocatedDiscount = 0;

    return items.map((item, index) => {

        cumulativeSubtotal += lineTotals[index];

        // Integer arithmetic prevents floating-point
        // rounding errors during discount allocation.

        const cumulativeDiscount = Number(

            (
                BigInt(discountCents) *
                BigInt(cumulativeSubtotal)
            ) / BigInt(subtotalCents)

        );

        const itemDiscount =

            cumulativeDiscount -

            allocatedDiscount;

        allocatedDiscount = cumulativeDiscount;

        return {

            ...item,

            discountAmount: fromCents(
                itemDiscount
            )

        };

    });

}


// ==========================================
// CREATE LOYALTY TRANSACTION RECORD
// ==========================================

async function recordLoyaltyTransaction(
    data,
    session
) {

    requireTransaction(session);

    if (data.pointsChange === 0) {

        return null;

    }

    const [transaction] =
        await LoyaltyTransaction.create([{

            transactionId: generateTransactionId(),

            customer: data.customer,

            transactionType: data.transactionType,

            pointsChange: data.pointsChange,

            previousBalance: data.previousBalance,

            newBalance: data.newBalance,

            sale: data.sale || null,

            returnRecord: data.returnRecord || null,

            discountAmount: data.discountAmount || 0,

            description: data.description,

            performedBy: data.performedBy

        }], {

            session

        });

    return transaction;

}


// ==========================================
// APPLY LOYALTY TO COMPLETED SALE
// ==========================================

async function applySaleLoyalty(
    sale,
    employeeId,
    session
) {

    requireTransaction(session);

    // Guest customers do not receive loyalty points.

    if (!sale.customer) {

        return null;

    }

    if (
        !mongoose.isValidObjectId(sale._id) ||
        !mongoose.isValidObjectId(employeeId)
    ) {

        throw new Error(
            "Invalid sale or employee reference."
        );

    }

    if (
        sale.status !== "completed" ||
        String(sale.cashier) !== String(employeeId)
    ) {

        throw new Error(
            "Invalid sale for loyalty processing."
        );

    }


    // ======================================
    // PREVENT DUPLICATE LOYALTY PROCESSING
    // ======================================

    // Claim the sale inside the same transaction.
    // If any later operation fails, this update
    // will also be rolled back.

    const processingResult = await Sale.updateOne({

        _id: sale._id,

        customer: sale.customer,

        cashier: employeeId,

        status: "completed",

        loyaltyProcessed: { $ne: true }

    }, {

        $set: {

            loyaltyProcessed: true

        }

    }, {

        session

    });

    if (processingResult.modifiedCount !== 1) {

        throw new Error(

            "Loyalty has already been processed " +
            "or the sale is invalid."

        );

    }


    // ======================================
    // RETRIEVE CURRENT CUSTOMER INFORMATION
    // ======================================

    const customer = await getCustomerForCheckout(

        sale.customer,

        session

    );

    // Recalculate using the current database balance.

    const summary = calculateLoyaltySummary(

        customer,

        sale.subtotal,

        sale.loyaltyPointsRedeemed

    );

    const fieldsToVerify = [

        "customerName",

        "customerMembershipId",

        "loyaltyPointsEarned",

        "loyaltyPointsRedeemed",

        "loyaltyDiscount",

        "loyaltyBalanceBefore",

        "loyaltyBalanceAfter"

    ];

    for (const field of fieldsToVerify) {

        if (sale[field] !== summary[field]) {

            throw new Error(

                "Customer loyalty information has changed. " +
                "Please retry checkout."

            );

        }

    }


    // ======================================
    // ADDITIONAL DUPLICATE TRANSACTION CHECK
    // ======================================

    const existingTransaction =
        await LoyaltyTransaction.exists({

            sale: sale._id,

            transactionType: {

                $in: ["EARN", "REDEEM"]

            }

        }).session(session);

    if (existingTransaction) {

        throw new Error(

            "Loyalty points have already been " +
            "processed for this sale."

        );

    }

    let currentBalance = customer.loyaltyPoints;

    const redeemedPoints =
        summary.loyaltyPointsRedeemed;

    const earnedPoints =
        summary.loyaltyPointsEarned;


    // ======================================
    // RECORD POINTS REDEMPTION
    // ======================================

    if (redeemedPoints > 0) {

        const previousBalance = currentBalance;

        currentBalance -= redeemedPoints;

        await recordLoyaltyTransaction({

            customer: customer._id,

            transactionType: "REDEEM",

            pointsChange: -redeemedPoints,

            previousBalance,

            newBalance: currentBalance,

            sale: sale._id,

            discountAmount: summary.loyaltyDiscount,

            description:

                `Points redeemed for sale ${sale.saleId}`,

            performedBy: employeeId

        }, session);

    }


    // ======================================
    // RECORD POINTS EARNED
    // ======================================

    if (earnedPoints > 0) {

        const previousBalance = currentBalance;

        currentBalance += earnedPoints;

        await recordLoyaltyTransaction({

            customer: customer._id,

            transactionType: "EARN",

            pointsChange: earnedPoints,

            previousBalance,

            newBalance: currentBalance,

            sale: sale._id,

            discountAmount: 0,

            description:

                `Points earned from sale ${sale.saleId}`,

            performedBy: employeeId

        }, session);

    }


    // ======================================
    // UPDATE CUSTOMER STATISTICS
    // ======================================

    const newLifetimePoints =

        customer.lifetimePoints + earnedPoints;

    const newTotalPurchases =

        customer.totalPurchases + 1;

    const newTotalSpentCents =

        toCents(customer.totalSpent) +

        toCents(summary.eligibleSubtotal);

    if (

        !Number.isSafeInteger(currentBalance) ||

        !Number.isSafeInteger(newLifetimePoints) ||

        !Number.isSafeInteger(newTotalPurchases) ||

        !Number.isSafeInteger(newTotalSpentCents)

    ) {

        throw new Error(
            "Customer statistics exceed supported limits."
        );

    }

    if (currentBalance !== summary.loyaltyBalanceAfter) {

        throw new Error(
            "Final customer loyalty balance is inconsistent."
        );

    }

    customer.loyaltyPoints = currentBalance;

    customer.lifetimePoints = newLifetimePoints;

    customer.totalPurchases = newTotalPurchases;

    customer.totalSpent = fromCents(

        newTotalSpentCents

    );

    await customer.save({ session });


    // ======================================
    // SYNCHRONIZE IN-MEMORY SALE DOCUMENT
    // ======================================

    sale.loyaltyProcessed = true;

    return customer;

}


// ==========================================
// PROPORTIONAL INTEGER CALCULATION
// ==========================================

function proportionalFloor(
    originalAmount,
    returnedAmount,
    totalAmount
) {

    if (
        ![
            originalAmount,
            returnedAmount,
            totalAmount
        ].every(value =>
            Number.isSafeInteger(value) &&
            value >= 0
        ) ||
        returnedAmount > totalAmount
    ) {

        throw new Error(
            "Invalid proportional loyalty calculation."
        );

    }

    if (totalAmount === 0) {

        if (originalAmount !== 0) {

            throw new Error(
                "Invalid original loyalty amount."
            );

        }

        return 0;

    }

    return Number(

        (
            BigInt(originalAmount) *
            BigInt(returnedAmount)
        ) / BigInt(totalAmount)

    );

}


// ==========================================
// CALCULATE RETURN LOYALTY ADJUSTMENTS
// ==========================================

function calculateReturnLoyalty(
    sale,
    previousReturns,
    refundSubtotal,
    discountReturned
) {

    if (!sale || !Array.isArray(previousReturns)) {

        throw new Error(
            "Invalid original sale or return history."
        );

    }

    const refundSubtotalCents =
        toCents(refundSubtotal);

    const discountReturnedCents =
        toCents(discountReturned);


    // ======================================
    // GUEST CUSTOMER RETURN
    // ======================================

    if (!sale.customer) {

        if (discountReturnedCents !== 0) {

            throw new Error(
                "Guest returns cannot contain loyalty discounts."
            );

        }

        return {

            loyaltyDiscountReturned: 0,

            loyaltyPointsReversed: 0,

            loyaltyPointsRestored: 0

        };

    }


    // ======================================
    // VALIDATE ORIGINAL LOYALTY INFORMATION
    // ======================================

    if (sale.loyaltyProcessed !== true) {

        throw new Error(
            "Original sale loyalty processing is not confirmed."
        );

    }

    const originalEarnedPoints =
        sale.loyaltyPointsEarned;

    const originalRedeemedPoints =
        sale.loyaltyPointsRedeemed;

    if (
        ![
            originalEarnedPoints,
            originalRedeemedPoints
        ].every(value =>
            Number.isSafeInteger(value) &&
            value >= 0
        )
    ) {

        throw new Error(
            "Invalid original sale loyalty points."
        );

    }

    const originalSubtotalCents =
        toCents(sale.subtotal);

    const originalDiscountCents =
        toCents(sale.loyaltyDiscount ?? 0);

    const originalEligibleCents =

        originalSubtotalCents -
        originalDiscountCents;

    if (originalEligibleCents < 0) {

        throw new Error(
            "Original sale discount is inconsistent."
        );

    }

    if (
        (originalDiscountCents === 0) !==
        (originalRedeemedPoints === 0)
    ) {

        throw new Error(
            "Original redemption information is inconsistent."
        );

    }

    if (
        originalEarnedPoints !==
        Math.floor(originalEligibleCents / 100)
    ) {

        throw new Error(
            "Original earned points are inconsistent."
        );

    }


    // ======================================
    // CALCULATE PREVIOUS RETURN TOTALS
    // ======================================

    let previousRefundCents = 0;

    let previousDiscountCents = 0;

    let previousPointsReversed = 0;

    let previousPointsRestored = 0;

    for (const record of previousReturns) {

        if (
            String(record.sale) !== String(sale._id) ||
            String(record.customer) !==
                String(sale.customer) ||
            record.status !== "completed" ||
            record.loyaltyProcessed !== true
        ) {

            throw new Error(
                "Previous loyalty return record is inconsistent."
            );

        }

        if (
            ![
                record.loyaltyPointsReversed,
                record.loyaltyPointsRestored
            ].every(value =>
                Number.isSafeInteger(value) &&
                value >= 0
            )
        ) {

            throw new Error(
                "Invalid historical loyalty adjustment."
            );

        }

        previousRefundCents +=
            toCents(record.refundSubtotal);

        previousDiscountCents +=
            toCents(record.loyaltyDiscountReturned);

        previousPointsReversed +=
            record.loyaltyPointsReversed;

        previousPointsRestored +=
            record.loyaltyPointsRestored;

    }


    // ======================================
    // CALCULATE CUMULATIVE RETURN AMOUNTS
    // ======================================

    const cumulativeRefundCents =

        previousRefundCents +
        refundSubtotalCents;

    const cumulativeDiscountCents =

        previousDiscountCents +
        discountReturnedCents;

    if (
        ![
            previousRefundCents,
            previousDiscountCents,
            previousPointsReversed,
            previousPointsRestored,
            cumulativeRefundCents,
            cumulativeDiscountCents
        ].every(value =>
            Number.isSafeInteger(value) &&
            value >= 0
        )
    ) {

        throw new Error(
            "Cumulative return amount is invalid."
        );

    }

    if (
        cumulativeRefundCents >
            originalEligibleCents ||
        cumulativeDiscountCents >
            originalDiscountCents
    ) {

        throw new Error(
            "Return exceeds the original purchase amount."
        );

    }


    // ======================================
    // CALCULATE EARNED POINTS REVERSAL
    // ======================================

    // Keep only the points that would have
    // been earned on the remaining purchase.

    const previousRemainingCents =

        originalEligibleCents -
        previousRefundCents;

    const remainingEligibleCents =

        originalEligibleCents -
        cumulativeRefundCents;

    const expectedPreviousReversal =

        originalEarnedPoints -
        Math.floor(previousRemainingCents / 100);

    const cumulativePointsReversed =

        originalEarnedPoints -
        Math.floor(remainingEligibleCents / 100);


    // ======================================
    // CALCULATE REDEEMED POINTS RESTORATION
    // ======================================

    const expectedPreviousRestoration =

        proportionalFloor(

            originalRedeemedPoints,

            previousDiscountCents,

            originalDiscountCents

        );

    const cumulativePointsRestored =

        proportionalFloor(

            originalRedeemedPoints,

            cumulativeDiscountCents,

            originalDiscountCents

        );


    // Verify historical adjustments before
    // calculating the new adjustment.

    if (
        previousPointsReversed !==
            expectedPreviousReversal ||
        previousPointsRestored !==
            expectedPreviousRestoration
    ) {

        throw new Error(
            "Historical loyalty adjustments are inconsistent."
        );

    }


    // Only apply the difference for this return.

    const pointsReversed =

        cumulativePointsReversed -
        previousPointsReversed;

    const pointsRestored =

        cumulativePointsRestored -
        previousPointsRestored;

    if (
        pointsReversed < 0 ||
        pointsRestored < 0 ||
        cumulativePointsReversed >
            originalEarnedPoints ||
        cumulativePointsRestored >
            originalRedeemedPoints
    ) {

        throw new Error(
            "Invalid return loyalty adjustment."
        );

    }

    return {

        loyaltyDiscountReturned:

            fromCents(discountReturnedCents),

        loyaltyPointsReversed:

            pointsReversed,

        loyaltyPointsRestored:

            pointsRestored

    };

}


// ==========================================
// PREPARE RETURN LOYALTY SUMMARY
// ==========================================

async function getReturnLoyaltySummary(
    sale,
    previousReturns,
    refundSubtotal,
    discountReturned,
    session
) {

    requireTransaction(session);

    const adjustment = calculateReturnLoyalty(

        sale,

        previousReturns,

        refundSubtotal,

        discountReturned

    );


    // ======================================
    // GUEST RETURN
    // ======================================

    if (!sale.customer) {

        return {

            customer: null,

            customerName: "",

            customerMembershipId: "",

            ...adjustment,

            loyaltyBalanceBefore: 0,

            loyaltyBalanceAfter: 0,

            loyaltyProcessed: false

        };

    }


    // ======================================
    // RETRIEVE CUSTOMER
    // ======================================

    // Inactive customers can still receive
    // legitimate refunds and points adjustments.

    const customer = await Customer.findById(

        sale.customer

    ).session(session);

    if (!customer) {

        throw new Error(
            "Original customer account was not found."
        );

    }

    const balanceBefore =
        customer.loyaltyPoints;

    if (!Number.isSafeInteger(balanceBefore)) {

        throw new Error(
            "Invalid customer loyalty balance."
        );

    }

    const intermediateBalance =

        balanceBefore -
        adjustment.loyaltyPointsReversed;

    const balanceAfter =

        intermediateBalance +
        adjustment.loyaltyPointsRestored;

    if (
        !Number.isSafeInteger(intermediateBalance) ||
        !Number.isSafeInteger(balanceAfter)
    ) {

        throw new Error(
            "Resulting loyalty balance is too large."
        );

    }

    if (
        toCents(customer.totalSpent) <
        toCents(refundSubtotal)
    ) {

        throw new Error(
            "Customer spending records are inconsistent."
        );

    }

    return {

        customer: customer._id,

        customerName: sale.customerName,

        customerMembershipId:
            sale.customerMembershipId,

        ...adjustment,

        loyaltyBalanceBefore: balanceBefore,

        loyaltyBalanceAfter: balanceAfter,

        loyaltyProcessed: true

    };

}


// ==========================================
// SAVE RETURN AND APPLY LOYALTY ADJUSTMENTS
// ==========================================

async function applyReturnLoyalty(
    sale,
    returnData,
    employeeId,
    session
) {

    requireTransaction(session);

    if (
        !mongoose.isValidObjectId(sale._id) ||
        !mongoose.isValidObjectId(employeeId) ||
        String(returnData.sale) !== String(sale._id) ||
        returnData.saleId !== sale.saleId ||
        String(returnData.processedBy) !==
            String(employeeId) ||
        returnData.status !== "completed"
    ) {

        throw new Error(
            "Invalid return loyalty reference."
        );

    }


    // ======================================
    // RETRIEVE EXISTING RETURN HISTORY
    // ======================================

    const previousReturns = await Return.find({

        sale: sale._id,

        status: "completed"

    }).session(session);


    // ======================================
    // PREVENT DUPLICATE RETURN RECORD
    // ======================================

    const existingReturn = await Return.exists({

        returnId: returnData.returnId

    }).session(session);

    if (existingReturn) {

        throw new Error(
            "This return has already been processed."
        );

    }


    // ======================================
    // CALCULATE RETURN LOYALTY INFORMATION
    // ======================================

    const summary = await getReturnLoyaltySummary(

        sale,

        previousReturns,

        returnData.refundSubtotal,

        returnData.loyaltyDiscountReturned ?? 0,

        session

    );


    // Save the return in the same transaction.
    // The unique returnId also protects against
    // duplicate records, including zero-point returns.

    const [returnRecord] = await Return.create([{

        ...returnData,

        ...summary

    }], {

        session

    });


    // Guest returns require no customer updates.

    if (!summary.customer) {

        return returnRecord;

    }


    // ======================================
    // RETRIEVE CURRENT CUSTOMER
    // ======================================

    const customer = await Customer.findById(

        summary.customer

    ).session(session);

    if (!customer) {

        throw new Error(
            "Customer account was not found."
        );

    }

    if (
        customer.loyaltyPoints !==
        summary.loyaltyBalanceBefore
    ) {

        throw new Error(
            "Customer loyalty balance has changed."
        );

    }


    // ======================================
    // PREVENT DUPLICATE LOYALTY RECORDS
    // ======================================

    const existingTransaction =
        await LoyaltyTransaction.exists({

            returnRecord: returnRecord._id

        }).session(session);

    if (existingTransaction) {

        throw new Error(
            "Return loyalty has already been processed."
        );

    }

    let currentBalance =
        customer.loyaltyPoints;


    // ======================================
    // REVERSE PREVIOUSLY EARNED POINTS
    // ======================================

    if (summary.loyaltyPointsReversed > 0) {

        const previousBalance =
            currentBalance;

        currentBalance -=

            summary.loyaltyPointsReversed;

        await recordLoyaltyTransaction({

            customer: customer._id,

            transactionType: "RETURN_REVERSAL",

            pointsChange:

                -summary.loyaltyPointsReversed,

            previousBalance,

            newBalance: currentBalance,

            sale: sale._id,

            returnRecord: returnRecord._id,

            discountAmount: 0,

            description:

                `Earned points reversed for return ` +
                `${returnRecord.returnId}`,

            performedBy: employeeId

        }, session);

    }


    // ======================================
    // RESTORE PREVIOUSLY REDEEMED POINTS
    // ======================================

    if (summary.loyaltyPointsRestored > 0) {

        const previousBalance =
            currentBalance;

        currentBalance +=

            summary.loyaltyPointsRestored;

        await recordLoyaltyTransaction({

            customer: customer._id,

            transactionType: "REDEMPTION_RESTORE",

            pointsChange:

                summary.loyaltyPointsRestored,

            previousBalance,

            newBalance: currentBalance,

            sale: sale._id,

            returnRecord: returnRecord._id,

            discountAmount:

                summary.loyaltyDiscountReturned,

            description:

                `Redeemed points restored for return ` +
                `${returnRecord.returnId}`,

            performedBy: employeeId

        }, session);

    }


    // ======================================
    // UPDATE CUSTOMER STATISTICS
    // ======================================

    const newTotalSpentCents =

        toCents(customer.totalSpent) -

        toCents(returnRecord.refundSubtotal);

    if (
        !Number.isSafeInteger(currentBalance) ||
        !Number.isSafeInteger(newTotalSpentCents) ||
        newTotalSpentCents < 0
    ) {

        throw new Error(
            "Invalid customer statistics after return."
        );

    }

    if (
        currentBalance !==
        summary.loyaltyBalanceAfter
    ) {

        throw new Error(
            "Final return loyalty balance is inconsistent."
        );

    }

    customer.loyaltyPoints =
        currentBalance;

    customer.totalSpent =

        fromCents(newTotalSpentCents);


    // Lifetime points and total purchases remain
    // historical statistics and are not reduced.

    await customer.save({

        session

    });

    return returnRecord;

}


// ==========================================
// EXPORT LOYALTY SERVICE
// ==========================================

module.exports = {

    // Existing purchase functions

    getCustomerForCheckout,

    getMaximumRedeemablePoints,

    calculateLoyaltySummary,

    allocateDiscount,

    applySaleLoyalty,


    // New return functions

    calculateReturnLoyalty,

    getReturnLoyaltySummary,

    applyReturnLoyalty

};

