
const salesService = require("../services/salesService");

const {
    LOYALTY_RULES
} = require("../config/loyalty");


// ==========================================
// SALES ACCESS FILTER
// ==========================================

function getSalesFilter(user) {

    // Managers can access all sales.

    if (user.role.name === "manager") {

        return {};

    }

    // Cashiers can only access their own sales.

    return {

        cashier: user._id

    };

}


// ==========================================
// DISPLAY POINT OF SALE
// ==========================================

exports.showPOS = async (req, res, next) => {

    try {

        const products =
            await salesService.getPOSProducts();

        res.render("pos/index", {

            user: req.user,

            activePage: "pos",

            products,

            loyaltyRules: LOYALTY_RULES,

            error: null

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// PROCESS CHECKOUT
// ==========================================

exports.checkout = async (req, res) => {

    try {

        // Validate the checkout request.

        if (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body)
        ) {

            return res.status(400).json({

                success: false,

                message: "Invalid checkout request."

            });

        }


        // ==================================
        // PREPARE CHECKOUT INFORMATION
        // ==================================

        const checkoutData = {

            items: req.body.items,

            paymentMethod: req.body.paymentMethod,

            amountPaid: req.body.amountPaid,

            // Null represents guest checkout.

            customerId: req.body.customerId ?? null,

            // Default redemption is zero points.

            redeemPoints: req.body.redeemPoints ?? 0

        };


        // ==================================
        // PROCESS SALES TRANSACTION
        // ==================================

        const sale = await salesService.processSale(

            checkoutData,

            req.user._id

        );


        // ==================================
        // RETURN SUCCESSFUL CHECKOUT RESPONSE
        // ==================================

        res.status(201).json({

            success: true,

            message: "Sale completed successfully.",

            saleId: sale.saleId,

            id: sale._id,


            // Customer information

            customerId: sale.customer || null,

            customerName: sale.customerName || "",

            customerMembershipId:
                sale.customerMembershipId || "",


            // Financial information

            subtotal: sale.subtotal,

            loyaltyDiscount:
                sale.loyaltyDiscount || 0,

            tax: sale.tax,

            total: sale.total,


            // Payment information

            paymentMethod: sale.paymentMethod,

            amountPaid: sale.amountPaid,

            change: sale.change,


            // Customer loyalty information

            loyaltyPointsEarned:
                sale.loyaltyPointsEarned || 0,

            loyaltyPointsRedeemed:
                sale.loyaltyPointsRedeemed || 0,

            loyaltyBalanceBefore:
                sale.loyaltyBalanceBefore ?? 0,

            loyaltyBalanceAfter:
                sale.loyaltyBalanceAfter ?? 0,

            loyaltyProcessed:
                sale.loyaltyProcessed === true,


            // Printable receipt

            receiptUrl: `/sales/${sale._id}/receipt`

        });

    } catch (error) {

        console.error(

            "Checkout error:",

            error.message

        );


        // ==================================
        // EXPECTED CHECKOUT VALIDATION ERRORS
        // ==================================

        const expectedErrors = [

            // Shopping cart errors

            /^Shopping cart is empty/,

            /^Invalid cart item/,

            /^Invalid product ID/,

            /^Product quantity/,

            /^Product is unavailable/,


            // Inventory errors

            /^Insufficient stock/,

            /^Insufficient unexpired stock/,


            // Employee and payment errors

            /^Invalid employee ID/,

            /^Invalid payment method/,

            /^Invalid payment amount/,

            /^Enter the amount paid/,

            /^Insufficient payment amount/,


            // Financial validation errors

            /^Invalid monetary amount/,

            /^Sale amount is too large/,

            /^Sale total is too large/,

            /^Sale tax amount is too large/,

            /^Invalid final sale total/,

            /^Invalid product price or tax rate/,

            /^Invalid discounted product amount/,

            /^Tax rate not configured/,


            // Customer validation errors

            /^Invalid customer ID/,

            /^Active customer was not found/,

            /^Customer membership is inactive/,


            // Loyalty validation errors

            /^Invalid loyalty redemption points/,

            /^Invalid redemption points/,

            /^Points must be redeemed in blocks/,

            /^Requested points exceed/,

            /^Select a customer before redeeming points/,

            /^Select a registered customer before redeeming points/,

            /^Discount cannot exceed the subtotal/,

            /^Customer loyalty checkout is not enabled yet/

        ];

        const isExpectedError = expectedErrors.some(

            pattern => pattern.test(error.message)

        );


        // ==================================
        // LOYALTY CONFLICT ERRORS
        // ==================================

        const conflictErrors = [

            /^Customer loyalty information has changed/,

            /^Loyalty has already been processed/,

            /^Loyalty points have already been processed/

        ];

        const isConflictError = conflictErrors.some(

            pattern => pattern.test(error.message)

        );

        let statusCode = 500;

        if (isExpectedError) {

            statusCode = 400;

        } else if (isConflictError) {

            statusCode = 409;

        }

        res.status(statusCode).json({

            success: false,

            message:

                isExpectedError || isConflictError

                    ? error.message

                    : "Unable to complete checkout. " +
                      "Please check sales history before retrying."

        });

    }

};


// ==========================================
// DISPLAY SALES HISTORY
// ==========================================

exports.history = async (req, res, next) => {

    try {

        const filter = getSalesFilter(req.user);

        const sales =
            await salesService.getSalesHistory(filter);


        // ==================================
        // TOTAL SALES REVENUE
        // ==================================

        const totalRevenue = sales.reduce(

            (sum, sale) =>

                sum + Math.round(sale.total * 100),

            0

        ) / 100;


        // ==================================
        // TOTAL TAX
        // ==================================

        const totalTax = sales.reduce(

            (sum, sale) =>

                sum + Math.round(sale.tax * 100),

            0

        ) / 100;


        // ==================================
        // TOTAL PRODUCTS SOLD
        // ==================================

        const totalItems = sales.reduce(

            (sum, sale) => {

                return sum + sale.items.reduce(

                    (itemSum, item) =>

                        itemSum + item.quantity,

                    0

                );

            },

            0

        );


        // ==================================
        // TOTAL LOYALTY DISCOUNTS
        // ==================================

        const totalLoyaltyDiscount = sales.reduce(

            (sum, sale) =>

                sum + Math.round(

                    (sale.loyaltyDiscount || 0) * 100

                ),

            0

        ) / 100;


        // ==================================
        // TOTAL LOYALTY POINTS EARNED
        // ==================================

        const totalPointsEarned = sales.reduce(

            (sum, sale) =>

                sum + (sale.loyaltyPointsEarned || 0),

            0

        );


        // ==================================
        // TOTAL LOYALTY POINTS REDEEMED
        // ==================================

        const totalPointsRedeemed = sales.reduce(

            (sum, sale) =>

                sum + (sale.loyaltyPointsRedeemed || 0),

            0

        );


        // ==================================
        // CUSTOMER AND GUEST SALES
        // ==================================

        const memberSales = sales.filter(

            sale => Boolean(sale.customer)

        ).length;

        const guestSales = sales.length - memberSales;


        // ==================================
        // RENDER SALES HISTORY
        // ==================================

        res.render("pos/history", {

            user: req.user,

            activePage: "sales",

            sales,

            stats: {

                totalSales: sales.length,

                totalRevenue,

                totalTax,

                totalItems,

                totalLoyaltyDiscount,

                totalPointsEarned,

                totalPointsRedeemed,

                memberSales,

                guestSales

            }

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// DISPLAY SALES DETAILS
// ==========================================

exports.details = async (req, res, next) => {

    try {

        const filter = getSalesFilter(req.user);

        const sale = await salesService.getSaleById(

            req.params.id,

            filter

        );

        if (!sale) {

            return res.status(404).send(

                "Sale not found or access denied."

            );

        }

        res.render("pos/details", {

            user: req.user,

            activePage: "sales",

            sale,

            loyaltyRules: LOYALTY_RULES

        });

    } catch (error) {

        next(error);

    }

};


// ==========================================
// DISPLAY PRINTABLE RECEIPT
// ==========================================

exports.receipt = async (req, res, next) => {

    try {

        const filter = getSalesFilter(req.user);

        const sale = await salesService.getSaleById(

            req.params.id,

            filter

        );

        if (!sale) {

            return res.status(404).send(

                "Receipt not found or access denied."

            );

        }

        res.render("pos/receipt", {

            user: req.user,

            activePage: "sales",

            sale,

            loyaltyRules: LOYALTY_RULES

        });

    } catch (error) {

        next(error);

    }

};
