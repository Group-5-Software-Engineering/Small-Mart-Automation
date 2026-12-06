
const mongoose = require("mongoose");
const { randomUUID, createHash } = require("crypto");

const Product = require("../models/product");
const Sale = require("../models/sale");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");
const Employee = require("../models/employee");
const Role = require("../models/role");
const Customer = require("../models/customer");
const LoyaltyTransaction = require("../models/loyaltyTransaction");

const stockSubject = require("../patterns/stockObserver");

const { getTaxRate } = require("../config/tax");

const {
    getCustomerForCheckout,
    calculateLoyaltySummary,
    allocateDiscount,
    applySaleLoyalty
} = require("./loyaltyService");


// ==========================================
// LOYALTY CHECKOUT CONFIGURATION
// ==========================================

// Member checkout remains disabled in the
// original application until testing passes.

const LOYALTY_CHECKOUT_ENABLED = true;

const TEST_DATABASE = "smallMartAutomationTest";


// ==========================================
// MONEY HELPER FUNCTIONS
// ==========================================

function toCents(amount) {

    const value = Number(amount);
    const cents = Math.round(value * 100);

    if (
        !Number.isFinite(value) ||
        value < 0 ||
        !Number.isSafeInteger(cents)
    ) {
        throw new Error("Invalid monetary amount.");
    }

    return cents;

}


function fromCents(cents) {

    return cents / 100;

}


// ==========================================
// GENERATE UNIQUE SALE ID
// ==========================================

function generateSaleId() {

    const date = new Date()
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");

    return `SALE-${date}-${randomUUID()}`;

}


// ==========================================
// CURRENT DATE FOR EXPIRY CHECK
// ==========================================

function getToday() {

    return new Date(
        new Date().toISOString().slice(0, 10)
    );

}


// ==========================================
// VERIFY EMPLOYEE AUTHORIZATION
// ==========================================

async function verifyEmployee(employeeId, session) {

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error("Invalid employee ID.");

    }

    const employee = await Employee.findOne({

        _id: employeeId,

        status: "active"

    }).session(session).populate("role");

    if (!employee || !employee.role) {

        throw new Error("Active employee was not found.");

    }

    if (
        !["manager", "cashier"].includes(
            employee.role.name
        )
    ) {

        throw new Error(
            "Employee is not authorized to process sales."
        );

    }

    return employee;

}


// ==========================================
// GET SELLABLE STOCK BATCHES
// ==========================================

async function getSellableBatches(productId, session) {

    const query = StockBatch.find({

        product: productId,

        quantity: { $gt: 0 },

        $or: [
            { expiryDate: null },
            { expiryDate: { $gte: getToday() } }
        ]

    });

    if (session) {

        query.session(session);

    }

    const batches = await query;

    // FEFO: First Expired, First Out.
    // Non-expiring batches use FIFO.

    batches.sort((a, b) => {

        const expiryA = a.expiryDate
            ? a.expiryDate.getTime()
            : Infinity;

        const expiryB = b.expiryDate
            ? b.expiryDate.getTime()
            : Infinity;

        if (expiryA !== expiryB) {

            return expiryA < expiryB ? -1 : 1;

        }

        return a.receivedDate.getTime() -
            b.receivedDate.getTime();

    });

    return batches;

}


// ==========================================
// GET PRODUCTS AVAILABLE FOR POS
// ==========================================

async function getPOSProducts() {

    const products = await Product.find({

        status: "active",

        quantity: { $gt: 0 }

    }).sort({ name: 1 });

    const availableProducts = [];

    for (const product of products) {

        const batches = await getSellableBatches(
            product._id
        );

        const availableQuantity = batches.reduce(

            (sum, batch) => sum + batch.quantity,

            0

        );

        const sellableQuantity = Math.min(

            product.quantity,

            availableQuantity

        );

        if (sellableQuantity > 0) {

            availableProducts.push({

                _id: product._id,

                sku: product.sku,

                barcode: product.barcode || "",

                name: product.name,

                category: product.category,

                image: product.image || "",

                price: product.price,

                quantity: sellableQuantity,

                taxRate: getTaxRate(product)

            });

        }

    }

    return availableProducts;

}


// ==========================================
// VALIDATE AND NORMALIZE SHOPPING CART
// ==========================================

function normalizeCart(items) {

    if (!Array.isArray(items) || items.length === 0) {

        throw new Error("Shopping cart is empty.");

    }

    const cart = new Map();

    for (const item of items) {

        if (!item || typeof item !== "object") {

            throw new Error("Invalid cart item.");

        }

        const productId = String(
            item.productId || ""
        );

        const quantity = Number(item.quantity);

        if (!mongoose.isValidObjectId(productId)) {

            throw new Error("Invalid product ID.");

        }

        if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0
        ) {

            throw new Error(
                "Product quantity must be a positive whole number."
            );

        }

        const normalizedId =
            new mongoose.Types.ObjectId(productId)
                .toString();

        const combinedQuantity =
            (cart.get(normalizedId) || 0) + quantity;

        if (!Number.isSafeInteger(combinedQuantity)) {

            throw new Error(
                "Product quantity is too large."
            );

        }

        cart.set(normalizedId, combinedQuantity);

    }

    return Array.from(

        cart,

        ([productId, quantity]) => ({

            productId,

            quantity

        })

    );

}


// ==========================================
// VALIDATE CUSTOMER CHECKOUT REQUEST
// ==========================================

function normalizeCustomerRequest(data) {

    const customerId = String(
        data.customerId ?? ""
    ).trim();

    const rawPoints = data.redeemPoints ?? 0;

    if (
        typeof rawPoints !== "number" &&
        typeof rawPoints !== "string"
    ) {

        throw new Error(
            "Invalid loyalty redemption points."
        );

    }

    const redeemPoints = Number(rawPoints);

    if (
        !Number.isSafeInteger(redeemPoints) ||
        redeemPoints < 0
    ) {

        throw new Error(
            "Invalid loyalty redemption points."
        );

    }

    if (
        customerId &&
        !mongoose.isValidObjectId(customerId)
    ) {

        throw new Error("Invalid customer ID.");

    }

    if (!customerId && redeemPoints > 0) {

        throw new Error(
            "Select a registered customer before redeeming points."
        );

    }

    // Allow member purchases only in the isolated
    // test database until integration tests pass.

    if (
        customerId &&
        !LOYALTY_CHECKOUT_ENABLED &&
        mongoose.connection.name !== TEST_DATABASE
    ) {

        throw new Error(
            "Registered customer checkout is temporarily disabled."
        );

    }

    return {

        customerId: customerId || null,

        redeemPoints

    };

}


// ==========================================
// PROCESS COMPLETE SALES TRANSACTION
// ==========================================

async function processSale(data, employeeId) {

    if (!data || typeof data !== "object") {

        throw new Error("Invalid sale request.");

    }

    const cart = normalizeCart(data.items);

    const paymentMethod = data.paymentMethod;

    if (!["cash", "card"].includes(paymentMethod)) {

        throw new Error("Invalid payment method.");

    }

    if (!mongoose.isValidObjectId(employeeId)) {

        throw new Error("Invalid employee ID.");

    }

    const {

        customerId,

        redeemPoints

    } = normalizeCustomerRequest(data);

    const offlineTransactionId =
        typeof data.offlineTransactionId === "string"
            ? data.offlineTransactionId.toLowerCase()
            : data.offlineTransactionId;

    let offlineRequestHash;

    if (offlineTransactionId !== undefined) {

        if (
            typeof offlineTransactionId !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
                .test(offlineTransactionId)
        ) {
            throw new Error(
                "Invalid offline transaction ID."
            );
        }

        if (
            paymentMethod !== "cash" ||
            customerId ||
            redeemPoints !== 0
        ) {
            throw new Error(
                "Offline synchronization supports guest cash sales only."
            );
        }

        if (
            !Number.isSafeInteger(data.expectedTotalCents) ||
            data.expectedTotalCents < 0
        ) {
            throw new Error(
                "Invalid confirmed sale total."
            );
        }

        if (
            typeof data.amountPaid !== "number" ||
            !Number.isFinite(data.amountPaid) ||
            data.amountPaid < 0
        ) {
            throw new Error(
                "Invalid payment amount."
            );
        }

        const normalizedItems = [...cart].sort(
            (a, b) =>
                a.productId.localeCompare(b.productId)
        );

        offlineRequestHash = createHash("sha256")
            .update(JSON.stringify({

                employeeId: String(employeeId),

                items: normalizedItems,

                amountPaid: toCents(data.amountPaid),

                expectedTotalCents:
                    data.expectedTotalCents

            }))
            .digest("hex");

    }

    const saleId = generateSaleId();

    // Initialize models before starting transaction.

    await Promise.all([

        Sale.init(),

        Product.init(),

        StockBatch.init(),

        StockMovement.init(),

        Customer.init(),

        LoyaltyTransaction.init(),

        Employee.init(),

        Role.init()

    ]);

    const session = await mongoose.startSession();

    let completedSale;

    let stockEvents = [];

    try {

        await session.withTransaction(async () => {

            completedSale = null;

            stockEvents = [];

            const saleItems = [];

            const preparedItems = [];

            let subtotalCents = 0;


            // ======================================
            // VERIFY EMPLOYEE
            // ======================================

            const verifiedEmployee = await verifyEmployee(
                employeeId,
                session
            );

            if (offlineTransactionId !== undefined) {

                if (verifiedEmployee.role.name !== "cashier") {

                    throw new Error(
                        "Offline transaction requires a cashier."
                    );

                }

                const existingSale = await Sale.findOne({

                    offlineTransactionId

                }).session(session);

                if (existingSale) {

                    if (
                        String(existingSale.cashier) !==
                            String(employeeId) ||

                        existingSale.offlineRequestHash !==
                            offlineRequestHash
                    ) {

                        throw new Error(
                            "Offline transaction conflict."
                        );

                    }

                    completedSale = existingSale;

                    return;

                }

            }


            // ======================================
            // RETRIEVE REGISTERED CUSTOMER
            // ======================================

            let customer = null;

            if (customerId) {

                customer = await getCustomerForCheckout(

                    customerId,

                    session

                );

            }


            // ======================================
            // VALIDATE PRODUCTS AND STOCK
            // ======================================

            for (const item of cart) {

                const product = await Product.findOne({

                    _id: item.productId,

                    status: "active"

                }).session(session);

                if (!product) {

                    throw new Error(
                        "Product is unavailable."
                    );

                }

                if (product.quantity < item.quantity) {

                    throw new Error(
                        `Insufficient stock for ${product.name}.`
                    );

                }

                const batches = await getSellableBatches(

                    product._id,

                    session

                );

                const availableQuantity = batches.reduce(

                    (sum, batch) =>
                        sum + batch.quantity,

                    0

                );

                if (availableQuantity < item.quantity) {

                    throw new Error(
                        `Insufficient unexpired stock for ${product.name}.`
                    );

                }

                const unitPriceCents = toCents(
                    product.price
                );

                const lineTotalCents =
                    unitPriceCents * item.quantity;

                subtotalCents += lineTotalCents;

                if (
                    !Number.isSafeInteger(lineTotalCents) ||
                    !Number.isSafeInteger(subtotalCents)
                ) {

                    throw new Error(
                        "Sale amount is too large."
                    );

                }

                const taxRate = getTaxRate(product);

                if (
                    typeof taxRate !== "number" ||
                    !Number.isFinite(taxRate) ||
                    taxRate < 0 ||
                    taxRate > 1
                ) {

                    throw new Error(
                        "Invalid product tax rate."
                    );

                }

                preparedItems.push({

                    product,

                    batches,

                    quantity: item.quantity

                });

                saleItems.push({

                    product: product._id,

                    productName: product.name,

                    sku: product.sku,

                    quantity: item.quantity,

                    unitPrice: fromCents(
                        unitPriceCents
                    ),

                    lineTotal: fromCents(
                        lineTotalCents
                    ),

                    taxRate,

                    taxAmount: 0,

                    discountAmount: 0,

                    batchAllocations: [],

                    returnedQuantity: 0

                });

            }


            // ======================================
            // CALCULATE CUSTOMER LOYALTY
            // ======================================

            const loyaltySummary =
                calculateLoyaltySummary(

                    customer,

                    fromCents(subtotalCents),

                    redeemPoints

                );


            // ======================================
            // ALLOCATE DISCOUNT ACROSS PRODUCTS
            // ======================================

            const discountedItems = allocateDiscount(

                saleItems,

                loyaltySummary.loyaltyDiscount

            );

            const discountCents = toCents(

                loyaltySummary.loyaltyDiscount

            );

            let taxCents = 0;

            let allocatedDiscountCents = 0;


            // ======================================
            // CALCULATE TAX AFTER DISCOUNT
            // ======================================

            for (const item of discountedItems) {

                const itemDiscountCents =
                    toCents(item.discountAmount);

                const netLineCents =

                    toCents(item.lineTotal) -

                    itemDiscountCents;

                if (netLineCents < 0) {

                    throw new Error(
                        "Invalid discounted item amount."
                    );

                }

                const lineTaxCents = Math.round(

                    netLineCents * item.taxRate

                );

                item.taxAmount =
                    fromCents(lineTaxCents);

                taxCents += lineTaxCents;

                allocatedDiscountCents +=
                    itemDiscountCents;

            }

            if (
                allocatedDiscountCents !== discountCents
            ) {

                throw new Error(
                    "Loyalty discount allocation is inconsistent."
                );

            }


            // ======================================
            // CALCULATE FINAL SALE TOTAL
            // ======================================

            const eligibleSubtotalCents =

                subtotalCents - discountCents;

            const totalCents =

                eligibleSubtotalCents + taxCents;

            if (
                !Number.isSafeInteger(taxCents) ||
                !Number.isSafeInteger(totalCents) ||
                eligibleSubtotalCents < 0 ||
                totalCents < 0
            ) {

                throw new Error(
                    "Invalid final sale total."
                );

            }

            if (
                toCents(loyaltySummary.eligibleSubtotal) !==
                eligibleSubtotalCents
            ) {

                throw new Error(
                    "Eligible purchase subtotal is inconsistent."
                );

            }


            // ======================================
            // VALIDATE PAYMENT
            // ======================================

            // Validate confirmed offline sale total.

            if (
                offlineTransactionId !== undefined &&
                totalCents !== data.expectedTotalCents
            ) {

                throw new Error(
                    "Sale total has changed. Review current prices before checkout."
                );

            }

            let amountPaidCents;

            let changeCents = 0;

            if (paymentMethod === "cash") {

                if (
                    data.amountPaid === undefined ||
                    data.amountPaid === null ||
                    String(data.amountPaid).trim() === ""
                ) {

                    throw new Error(
                        "Enter the amount paid."
                    );

                }

                if (
                    typeof data.amountPaid !== "number" &&
                    typeof data.amountPaid !== "string"
                ) {

                    throw new Error(
                        "Invalid payment amount."
                    );

                }

                amountPaidCents = toCents(

                    data.amountPaid

                );

                if (amountPaidCents < totalCents) {

                    throw new Error(
                        "Insufficient payment amount."
                    );

                }

                changeCents =

                    amountPaidCents - totalCents;

            } else {

                // Simulated card payment.
                // No external payment gateway is used.

                amountPaidCents = totalCents;

            }


            // ======================================
            // DEDUCT INVENTORY USING FEFO
            // ======================================

            for (
                let index = 0;
                index < preparedItems.length;
                index++
            ) {

                const {

                    product,

                    batches,

                    quantity

                } = preparedItems[index];

                let remainingQuantity = quantity;

                const batchAllocations = [];

                for (const batch of batches) {

                    if (remainingQuantity === 0) {

                        break;

                    }

                    const deductedQuantity = Math.min(

                        batch.quantity,

                        remainingQuantity

                    );

                    if (deductedQuantity <= 0) {

                        continue;

                    }

                    batch.quantity -= deductedQuantity;

                    await batch.save({ session });

                    batchAllocations.push({

                        batch: batch._id,

                        batchId: batch.batchId,

                        quantity: deductedQuantity

                    });

                    remainingQuantity -=
                        deductedQuantity;

                }

                if (remainingQuantity !== 0) {

                    throw new Error(
                        `Stock allocation failed for ${product.name}.`
                    );

                }


                // ==================================
                // UPDATE PRODUCT QUANTITY
                // ==================================

                const previousQuantity =
                    product.quantity;

                product.quantity -= quantity;

                await product.save({ session });

                discountedItems[index].batchAllocations =
                    batchAllocations;


                // ==================================
                // RECORD STOCK MOVEMENT
                // ==================================

                await StockMovement.create([{

                    product: product._id,

                    movementType: "SALE",

                    quantityDelta: -quantity,

                    previousQuantity,

                    newQuantity: product.quantity,

                    reason: "Point of Sale transaction",

                    performedBy: employeeId,

                    referenceId: saleId

                }], { session });


                // ==================================
                // PREPARE OBSERVER NOTIFICATION
                // ==================================

                stockEvents.push({

                    type: "SALE",

                    product,

                    quantityDelta: -quantity

                });

            }


            // ======================================
            // SAVE COMPLETED SALE
            // ======================================

            const [sale] = await Sale.create([{

                saleId,

                ...(offlineTransactionId !== undefined
                    ? {
                        offlineTransactionId,
                        offlineRequestHash
                    }
                    : {}),

                items: discountedItems,

                subtotal: fromCents(
                    subtotalCents
                ),

                tax: fromCents(
                    taxCents
                ),

                total: fromCents(
                    totalCents
                ),

                paymentMethod,

                amountPaid: fromCents(
                    amountPaidCents
                ),

                change: fromCents(
                    changeCents
                ),

                cashier: employeeId,

                status: "completed",


                // Customer membership snapshots

                customer:
                    loyaltySummary.customer,

                customerName:
                    loyaltySummary.customerName,

                customerMembershipId:
                    loyaltySummary.customerMembershipId,


                // Loyalty transaction snapshots

                loyaltyDiscount:
                    loyaltySummary.loyaltyDiscount,

                loyaltyPointsEarned:
                    loyaltySummary.loyaltyPointsEarned,

                loyaltyPointsRedeemed:
                    loyaltySummary.loyaltyPointsRedeemed,

                loyaltyBalanceBefore:
                    loyaltySummary.loyaltyBalanceBefore,

                loyaltyBalanceAfter:
                    loyaltySummary.loyaltyBalanceAfter,

                loyaltyProcessed: false

            }], { session });


            // ======================================
            // APPLY CUSTOMER LOYALTY
            // ======================================

            if (customer) {

                await applySaleLoyalty(

                    sale,

                    employeeId,

                    session

                );

                if (sale.loyaltyProcessed !== true) {

                    throw new Error(
                        "Customer loyalty processing failed."
                    );

                }

            }

            completedSale = sale;

        });

    } finally {

        await session.endSession();

    }


    // ==========================================
    // NOTIFY OBSERVERS AFTER SUCCESSFUL COMMIT
    // ==========================================

    for (const event of stockEvents) {

        try {

            await stockSubject.notify(event);

        } catch (error) {

            // The sale has already committed.
            // Observer failure must not cause checkout
            // to be reported as an unsuccessful sale.

            console.error(

                "Stock observer notification failed:",

                error.message

            );

        }

    }

    return completedSale;

}


// ==========================================
// GET SALES HISTORY
// ==========================================

async function getSalesHistory(filter = {}) {

    return await Sale.find(filter)

        .populate("cashier", "name email")

        .sort({ createdAt: -1 });

}


// ==========================================
// GET SINGLE SALE DETAILS
// ==========================================

async function getSaleById(id, filter = {}) {

    if (!mongoose.isValidObjectId(id)) {

        return null;

    }

    return await Sale.findOne({

        ...filter,

        _id: id

    }).populate("cashier", "name email");

}


// ==========================================
// EXPORT SERVICE FUNCTIONS
// ==========================================

module.exports = {

    getPOSProducts,

    processSale,

    getSalesHistory,

    getSaleById

};
