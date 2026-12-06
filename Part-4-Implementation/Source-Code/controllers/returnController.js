
const mongoose = require("mongoose");

const returnService = require("../services/returnService");

const Customer = require("../models/customer");

const Return = require("../models/return");

const {
    LOYALTY_RULES
} = require("../config/loyalty");


// ==========================================
// MONEY CONVERSION HELPER
// ==========================================

function toCents(amount) {

    return Math.round(Number(amount ?? 0) * 100);

}


// ==========================================
// CALCULATE RETURN STATISTICS
// ==========================================

function calculateStats(records) {

    const totalRefundCents = records.reduce(
        (sum, record) =>
            sum + toCents(record.refundTotal),
        0
    );

    const totalTaxCents = records.reduce(
        (sum, record) =>
            sum + toCents(record.refundTax),
        0
    );

    const totalSubtotalCents = records.reduce(
        (sum, record) =>
            sum + toCents(record.refundSubtotal),
        0
    );

    const totalItems = records.reduce(

        (sum, record) =>

            sum + record.items.reduce(
                (itemSum, item) =>
                    itemSum + item.quantity,
                0
            ),

        0

    );

    const restockedItems = records.reduce(

        (sum, record) =>

            sum + record.items.reduce(
                (itemSum, item) =>
                    itemSum + item.restockedQuantity,
                0
            ),

        0

    );


    // ======================================
    // CUSTOMER RETURN STATISTICS
    // ======================================

    const memberReturns = records.filter(
        record => Boolean(record.customer)
    );

    const guestReturns = records.filter(
        record => !record.customer
    );

    const processedMemberReturns =
        memberReturns.filter(
            record => record.loyaltyProcessed === true
        );


    // ======================================
    // LOYALTY RETURN STATISTICS
    // ======================================

    const totalDiscountReturnedCents =
        processedMemberReturns.reduce(

            (sum, record) =>

                sum + toCents(
                    record.loyaltyDiscountReturned
                ),

            0

        );

    const totalPointsReversed =
        processedMemberReturns.reduce(

            (sum, record) =>

                sum +
                (record.loyaltyPointsReversed ?? 0),

            0

        );

    const totalPointsRestored =
        processedMemberReturns.reduce(

            (sum, record) =>

                sum +
                (record.loyaltyPointsRestored ?? 0),

            0

        );


    return {

        // Existing return statistics

        totalReturns: records.length,

        totalRefunds:
            totalRefundCents / 100,

        totalRefundSubtotal:
            totalSubtotalCents / 100,

        totalRefundTax:
            totalTaxCents / 100,

        totalItems,

        restockedItems,

        nonRestockedItems:
            totalItems - restockedItems,


        // Customer statistics

        memberReturns:
            memberReturns.length,

        guestReturns:
            guestReturns.length,

        processedMemberReturns:
            processedMemberReturns.length,

        unconfirmedMemberReturns:

            memberReturns.length -
            processedMemberReturns.length,


        // Loyalty statistics

        totalDiscountReturned:
            totalDiscountReturnedCents / 100,

        totalPointsReversed,

        totalPointsRestored,

        netPointsAdjustment:

            totalPointsRestored -
            totalPointsReversed

    };

}


// ==========================================
// PREPARE RETURN LOYALTY INFORMATION
// ==========================================

async function prepareLoyaltyInformation(sale) {

    const isMember = Boolean(sale.customer);


    // ======================================
    // ORIGINAL PURCHASE INFORMATION
    // ======================================

    const originalSubtotalCents =
        toCents(sale.subtotal);

    const originalDiscountCents =
        toCents(sale.loyaltyDiscount);

    const originalEligibleCents =

        originalSubtotalCents -
        originalDiscountCents;


    // ======================================
    // RETRIEVE PREVIOUS COMPLETED RETURNS
    // ======================================

    const previousReturns = await Return.find({

        sale: sale._id,

        status: "completed"

    }).lean();


    // ======================================
    // CALCULATE PREVIOUS RETURN TOTALS
    // ======================================

    const previousRefundSubtotalCents =
        previousReturns.reduce(

            (sum, record) =>

                sum + toCents(
                    record.refundSubtotal
                ),

            0

        );

    const previousRefundTaxCents =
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
                    record.loyaltyDiscountReturned
                ),

            0

        );

    const previousPointsReversed =
        previousReturns.reduce(

            (sum, record) =>

                sum +
                (record.loyaltyPointsReversed ?? 0),

            0

        );

    const previousPointsRestored =
        previousReturns.reduce(

            (sum, record) =>

                sum +
                (record.loyaltyPointsRestored ?? 0),

            0

        );


    // ======================================
    // INITIALIZE LOYALTY INFORMATION
    // ======================================

    const information = {

        isMember,

        customer: null,

        customerName:

            isMember
                ? sale.customerName
                : "Guest Customer",

        customerMembershipId:

            isMember
                ? sale.customerMembershipId
                : "",

        customerStatus: null,

        currentBalance: 0,

        availablePoints: 0,

        loyaltyProcessed:
            sale.loyaltyProcessed === true,

        originalSubtotal:
            originalSubtotalCents / 100,

        originalDiscount:
            originalDiscountCents / 100,

        originalEligibleSubtotal:
            originalEligibleCents / 100,

        originalPointsEarned:
            sale.loyaltyPointsEarned ?? 0,

        originalPointsRedeemed:
            sale.loyaltyPointsRedeemed ?? 0,

        previousRefundSubtotal:
            previousRefundSubtotalCents / 100,

        previousRefundTax:
            previousRefundTaxCents / 100,

        previousDiscountReturned:
            previousDiscountCents / 100,

        previousPointsReversed,

        previousPointsRestored,

        remainingEligibleSubtotal:

            (
                originalEligibleCents -
                previousRefundSubtotalCents
            ) / 100,

        remainingDiscount:

            (
                originalDiscountCents -
                previousDiscountCents
            ) / 100,

        remainingPointsToReverse:

            (sale.loyaltyPointsEarned ?? 0) -
            previousPointsReversed,

        remainingPointsToRestore:

            (sale.loyaltyPointsRedeemed ?? 0) -
            previousPointsRestored,

        previousReturnCount:
            previousReturns.length,

        canProcessReturn: true,

        warning: null

    };


    // ======================================
    // VALIDATE ORIGINAL SALE STATUS
    // ======================================

    if (sale.status === "returned") {

        information.canProcessReturn = false;

        information.warning =
            "This sale has already been fully returned.";

    } else if (

        !["completed", "partiallyReturned"]
            .includes(sale.status)

    ) {

        information.canProcessReturn = false;

        information.warning =
            "This sale is not eligible for returns.";

    }


    // ======================================
    // VALIDATE REMAINING REFUND INFORMATION
    // ======================================

    if (

        information.remainingEligibleSubtotal < 0 ||

        information.remainingDiscount < 0 ||

        information.remainingPointsToReverse < 0 ||

        information.remainingPointsToRestore < 0 ||

        previousRefundTaxCents >
            toCents(sale.tax)

    ) {

        information.canProcessReturn = false;

        information.warning =
            "Historical return information is inconsistent.";

    }


    // Guest customers do not require
    // additional loyalty information.

    if (!isMember) {

        return information;

    }


    // ======================================
    // VERIFY ORIGINAL LOYALTY PROCESSING
    // ======================================

    if (sale.loyaltyProcessed !== true) {

        information.canProcessReturn = false;

        information.warning =
            "Original sale loyalty processing is not confirmed.";

        return information;

    }


    // ======================================
    // RETRIEVE CURRENT CUSTOMER INFORMATION
    // ======================================

    const customer = await Customer.findById(

        sale.customer

    ).select(

        "name customerId loyaltyPoints status"

    ).lean();


    if (!customer) {

        information.canProcessReturn = false;

        information.warning =
            "Original customer account was not found.";

        return information;

    }


    if (!Number.isSafeInteger(customer.loyaltyPoints)) {

        information.canProcessReturn = false;

        information.warning =
            "Customer loyalty balance is invalid.";

        return information;

    }


    // ======================================
    // CUSTOMER ACCOUNT INFORMATION
    // ======================================

    information.customer =
        String(customer._id);

    information.customerStatus =
        customer.status;

    information.currentBalance =
        customer.loyaltyPoints;

    information.availablePoints =
        Math.max(0, customer.loyaltyPoints);


    // Inactive customer accounts can still
    // receive legitimate refunds.

    return information;

}


// ==========================================
// RENDER RETURN FORM
// ==========================================

async function renderReturnForm(
    req,
    res,
    sale,
    options = {}
) {

    const loyalty =
        await prepareLoyaltyInformation(sale);

    return res.status(

        options.statusCode || 200

    ).render("returns/new", {

        user: req.user,

        activePage: "returns",

        sale,

        loyalty,

        loyaltyRules: LOYALTY_RULES,

        error: options.error || null,

        formData: options.formData || []

    });

}


// ==========================================
// RENDER RETURNS DASHBOARD
// ==========================================

async function renderReturnsDashboard(
    req,
    res,
    options = {}
) {

    const records =
        await returnService.getReturnHistory();

    return res.status(

        options.statusCode || 200

    ).render("returns/index", {

        user: req.user,

        activePage: "returns",

        stats: calculateStats(records),

        recentReturns: records.slice(0, 5),

        saleId: options.saleId || "",

        error: options.error || null,

        loyaltyRules: LOYALTY_RULES

    });

}


// ==========================================
// SHOW RETURNS DASHBOARD
// ==========================================

exports.index = async (req, res, next) => {

    try {

        return await renderReturnsDashboard(

            req,

            res

        );

    } catch (error) {

        next(error);

    }

};


// ==========================================
// SEARCH ORIGINAL SALE
// ==========================================

exports.searchSale = async (req, res, next) => {

    const saleId = String(

        req.query.saleId || ""

    ).trim();


    try {

        if (!saleId || saleId.length > 200) {

            return await renderReturnsDashboard(

                req,

                res,

                {

                    statusCode: 400,

                    saleId,

                    error:
                        "Please enter a valid sale ID."

                }

            );

        }


        const sale =
            await returnService.findSaleForReturn(

                saleId

            );


        return await renderReturnForm(

            req,

            res,

            sale

        );

    } catch (error) {

        if (

            error.message !==
            "Original sale was not found."

        ) {

            return next(error);

        }


        try {

            return await renderReturnsDashboard(

                req,

                res,

                {

                    statusCode: 404,

                    saleId,

                    error:
                        "Original sale was not found."

                }

            );

        } catch (databaseError) {

            return next(databaseError);

        }

    }

};


// ==========================================
// NORMALIZE RETURN FORM DATA
// ==========================================

function normalizeItems(items) {

    if (!items || typeof items !== "object") {

        return [];

    }


    const submittedItems = Array.isArray(items)

        ? items

        : Object.values(items);


    return submittedItems

        .filter(item =>

            item &&

            typeof item === "object" &&

            item.selected === "on"

        )

        .map(item => ({

            saleItemId: String(

                item.saleItemId || ""

            ),

            quantity: Number(item.quantity),

            reason: String(

                item.reason || ""

            ).trim(),

            condition: String(

                item.condition || ""

            )

        }));

}


// ==========================================
// IDENTIFY EXPECTED RETURN VALIDATION ERRORS
// ==========================================

function isExpectedReturnError(error) {

    if (!error || typeof error.message !== "string") {

        return false;

    }


    const expectedMessages = [

        "Please enter a sale ID.",

        "Original sale was not found.",

        "Invalid original sale reference.",

        "Please select at least one product to return.",

        "Invalid return item.",

        "Invalid sale item reference.",

        "Duplicate return items are not allowed.",

        "Return quantity must be a positive integer.",

        "Please provide a valid return reason.",

        "Invalid product condition.",

        "This sale has already been fully returned.",

        "This sale is not eligible for returns.",

        "Selected product does not belong to this sale.",

        "Original sale loyalty processing is not confirmed.",

        "Original customer account was not found.",

        "This return has already been processed."

    ];


    return expectedMessages.includes(error.message) ||

        /^Only \d+ unit\(s\) of .+ can be returned\.$/
            .test(error.message);

}


// ==========================================
// PROCESS RETURN REQUEST
// ==========================================

exports.processReturn = async (req, res, next) => {

    const originalSaleId = String(

        req.body?.originalSaleId || ""

    ).trim();


    const items = normalizeItems(

        req.body?.items

    );


    let sale;


    try {


        // ==================================
        // VALIDATE ORIGINAL SALE REFERENCE
        // ==================================

        if (

            !originalSaleId ||

            originalSaleId.length > 200

        ) {

            return await renderReturnsDashboard(

                req,

                res,

                {

                    statusCode: 400,

                    saleId: originalSaleId,

                    error:
                        "Please enter a valid sale ID."

                }

            );

        }


        // ==================================
        // VERIFY AUTHENTICATED EMPLOYEE
        // ==================================

        if (

            !req.user ||

            !mongoose.isValidObjectId(req.user._id) ||

            !["manager", "cashier"]
                .includes(req.user.role?.name)

        ) {

            return res.status(403).send(

                "You are not authorized to process returns."

            );

        }


        // ==================================
        // RESOLVE ORIGINAL SALE ON SERVER
        // ==================================

        sale =
            await returnService.findSaleForReturn(

                originalSaleId

            );


        // ==================================
        // VALIDATE SELECTED RETURN PRODUCTS
        // ==================================

        if (items.length === 0) {

            return await renderReturnForm(

                req,

                res,

                sale,

                {

                    statusCode: 400,

                    error:
                        "Please select at least one product to return.",

                    formData: items

                }

            );

        }


        // ==================================
        // PREPARE RETURN REQUEST
        // ==================================

        // Refund totals, discounts, points and
        // customer balances are never accepted
        // directly from the browser.
        //
        // The Return service calculates these
        // values using original database records.

        const returnData = {

            saleId: String(sale._id),

            items

        };


        // ==================================
        // PROCESS ATOMIC RETURN TRANSACTION
        // ==================================

        const result =
            await returnService.processReturn(

                returnData,

                req.user._id

            );


        // ==================================
        // REDIRECT TO COMPLETED RETURN RECEIPT
        // ==================================

        return res.redirect(

            `/returns/${result._id}/receipt?success=1`

        );

    } catch (error) {


        // Unexpected database and programming
        // errors are passed to the application's
        // central error handler.

        if (!isExpectedReturnError(error)) {

            return next(error);

        }


        try {

            if (!sale) {

                return await renderReturnsDashboard(

                    req,

                    res,

                    {

                        statusCode: 404,

                        saleId: originalSaleId,

                        error: error.message

                    }

                );

            }


            // Refresh sale information because
            // another transaction may have
            // changed the remaining quantities.

            const refreshedSale =
                await returnService.findSaleForReturn(

                    originalSaleId

                );


            return await renderReturnForm(

                req,

                res,

                refreshedSale,

                {

                    statusCode: 400,

                    error: error.message,

                    formData: items

                }

            );

        } catch (lookupError) {

            return next(lookupError);

        }

    }

};


// ==========================================
// SHOW RETURN HISTORY
// ==========================================

exports.history = async (req, res, next) => {

    try {

        const records =
            await returnService.getReturnHistory();

        const stats =
            calculateStats(records);


        // ==================================
        // SEARCH KEYWORD
        // ==================================

        const search = String(

            req.query.search || ""

        ).trim().slice(0, 200);


        const searchValue =
            search.toLowerCase();


        // ==================================
        // CUSTOMER TYPE FILTER
        // ==================================

        const requestedCustomerType = String(

            req.query.customerType || ""

        );


        const customerType =

            ["guest", "member"]
                .includes(requestedCustomerType)

                ? requestedCustomerType

                : "";


        // ==================================
        // SEARCH HELPER
        // ==================================

        function matches(value) {

            return String(value ?? "")

                .toLowerCase()

                .includes(searchValue);

        }


        // ==================================
        // FILTER RETURN HISTORY
        // ==================================

        const filteredRecords = records.filter(

            record => {

                const isMember =
                    Boolean(record.customer);


                // Filter by customer type.

                if (

                    customerType === "member" &&

                    !isMember

                ) {

                    return false;

                }


                if (

                    customerType === "guest" &&

                    isMember

                ) {

                    return false;

                }


                // No search keyword.

                if (!searchValue) {

                    return true;

                }


                // Search original and new fields.

                return (

                    // Return reference

                    matches(record.returnId) ||


                    // Original sale reference

                    matches(record.saleId) ||


                    // Employee name

                    matches(record.processedBy?.name) ||


                    // Customer name

                    matches(record.customerName) ||


                    // Customer membership ID

                    matches(record.customerMembershipId) ||


                    // Refund payment method

                    matches(record.refundMethod) ||


                    // Customer type

                    matches(

                        isMember

                            ? "Registered Member"

                            : "Guest Customer"

                    ) ||


                    // Product and return information

                    record.items.some(item =>

                        matches(item.productName) ||

                        matches(item.sku) ||

                        matches(item.reason) ||

                        matches(item.condition)

                    )

                );

            }

        );


        // ==================================
        // RENDER RETURN HISTORY
        // ==================================

        return res.render("returns/history", {

            user: req.user,

            activePage: "returns",

            records: filteredRecords,

            stats,

            filteredStats:
                calculateStats(filteredRecords),

            search,

            customerType,

            loyaltyRules: LOYALTY_RULES

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// SHOW RETURN DETAILS
// ==========================================

exports.details = async (req, res, next) => {

    try {

        const record =
            await returnService.getReturnById(

                req.params.id

            );


        return res.render("returns/details", {

            user: req.user,

            activePage: "returns",

            record,

            isMember:
                Boolean(record.customer),

            loyaltyRules: LOYALTY_RULES

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// SHOW PRINTABLE RETURN RECEIPT
// ==========================================

exports.receipt = async (req, res, next) => {

    try {

        const record =
            await returnService.getReturnById(

                req.params.id

            );


        return res.render("returns/receipt", {

            user: req.user,

            activePage: "returns",

            record,

            isMember:
                Boolean(record.customer),

            loyaltyRules: LOYALTY_RULES,

            success:
                req.query.success === "1"

        });

    } catch (error) {

        next(error);

    }

};
