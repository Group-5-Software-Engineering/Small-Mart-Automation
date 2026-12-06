const mongoose = require("mongoose");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");

const PurchaseOrder = require("../models/purchaseOrder");
const Supplier = require("../models/supplier");
const Product = require("../models/product");
const Employee = require("../models/employee");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

require("../models/role");

const purchaseService = require("../services/purchaseService");
const stockSubject = require("../patterns/stockObserver");

const TEST_URI =
    "mongodb://127.0.0.1:27017/smallMartAutomationTest?replicaSet=rs0";

let passed = 0;
let failed = 0;

const prefix = `TEST-PO-${randomUUID().slice(0, 8)}`;

function heading(title) {
    console.log("\n==========================================");
    console.log(title);
    console.log("==========================================");
}

function check(condition, message) {
    if (condition) {
        passed++;
        console.log(`PASS: ${message}`);
    } else {
        failed++;
        console.error(`FAIL: ${message}`);
        throw new Error(message);
    }
}

async function expectReject(operation, pattern, message) {
    try {
        await assert.rejects(operation, pattern);
        check(true, message);
    } catch (error) {
        check(false, `${message}: ${error.message}`);
    }
}

function cents(value) {
    return Math.round(value * 100);
}

function futureDate(days) {
    const date = new Date();

    date.setUTCDate(date.getUTCDate() + days);

    return date.toISOString().slice(0, 10);
}

async function snapshot() {
    const result = {};

    const models = [
        PurchaseOrder,
        Product,
        StockBatch,
        StockMovement,
        Supplier
    ];

    for (const model of models) {
        result[model.modelName] = JSON.stringify(
            await model.find()
                .sort({ _id: 1 })
                .lean()
        );
    }

    return result;
}

async function verifyUnchanged(before, message) {
    const after = await snapshot();

    for (const key of Object.keys(before)) {
        check(
            before[key] === after[key],
            `${message}: ${key} unchanged`
        );
    }
}

async function inventorySnapshot() {
    const products = await Product.find()
        .sort({ _id: 1 })
        .lean();

    const batches = await StockBatch.find()
        .sort({ _id: 1 })
        .lean();

    const movements = await StockMovement.find()
        .sort({ _id: 1 })
        .lean();

    return JSON.stringify({
        products,
        batches,
        movements
    });
}

async function getStock(productId) {
    const product = await Product.findById(productId);

    return product.quantity;
}

async function run() {
    heading("PURCHASE ORDER INTEGRATION TEST");

    await mongoose.connect(TEST_URI);

    check(
        mongoose.connection.name === "smallMartAutomationTest",
        "Connected to isolated test database"
    );

    const hello = await mongoose.connection.db
        .admin()
        .command({ hello: 1 });

    check(
        hello.setName === "rs0",
        "Replica set verified"
    );

    check(
        hello.isWritablePrimary === true,
        "MongoDB PRIMARY verified"
    );

    check(
        await PurchaseOrder.countDocuments() === 0,
        "Initial purchase order collection is empty"
    );

    // ==========================================
    // TEST 1: LOAD REQUIRED RECORDS
    // ==========================================

    heading("TEST 1: REQUIRED RECORDS");

    const employees = await Employee.find({
        status: "active"
    }).populate("role");

    const manager = employees.find(
        employee => employee.role?.name === "manager"
    );

    const cashier = employees.find(
        employee => employee.role?.name === "cashier"
    );

    const clerk = employees.find(
        employee => employee.role?.name === "inventoryClerk"
    );

    check(!!manager, "Manager found");
    check(!!cashier, "Cashier found");
    check(!!clerk, "Inventory clerk found");

    const supplier = await Supplier.findOne({
        name: "Fresh Valley Foods",
        status: "active"
    });

    check(!!supplier, "Active supplier found");

    const milk = await Product.findOne({ sku: "P001" });
    const bread = await Product.findOne({ sku: "P002" });
    const eggs = await Product.findOne({ sku: "P003" });
    const coke = await Product.findOne({ sku: "P006" });

    check(!!milk, "Milk product found");
    check(!!bread, "Bread product found");
    check(!!eggs, "Egg product found");
    check(!!coke, "Coca-Cola product found");

    const initialMilk = milk.quantity;
    const initialBread = bread.quantity;
    const initialEggs = eggs.quantity;

    const initialBatchCount =
        await StockBatch.countDocuments();

    const initialMovementCount =
        await StockMovement.countDocuments();

    const initialProducts = await Product.find();

    const initialTotalStock = initialProducts.reduce(
        (sum, product) => sum + product.quantity,
        0
    );

    const originalInventory = await inventorySnapshot();

    const orderData = {
        supplierId: String(supplier._id),
        items: [
            {
                productId: String(milk._id),
                orderedQuantity: 20,
                unitCost: 3.50
            },
            {
                productId: String(bread._id),
                orderedQuantity: 15,
                unitCost: 1.75
            },
            {
                productId: String(eggs._id),
                orderedQuantity: 10,
                unitCost: 3.25
            }
        ],
        tax: 0,
        shippingCost: 10,
        expectedDeliveryDate: futureDate(3),
        notes: "Purchase order integration test"
    };

    // ==========================================
    // TEST 2: CREATE PURCHASE ORDER
    // ==========================================

    heading("TEST 2: CREATE PURCHASE ORDER");

    let order = await purchaseService.createPurchaseOrder(
        orderData,
        manager._id
    );

    const orderId = order._id;

    check(!!orderId, "Purchase order created");

    check(
        order.status === "draft",
        "Initial order status is draft"
    );

    check(
        order.items.length === 3,
        "Three purchase items recorded"
    );

    check(
        cents(order.subtotal) === 12875,
        "Subtotal is $128.75"
    );

    check(
        cents(order.shippingCost) === 1000,
        "Shipping cost is $10.00"
    );

    check(
        cents(order.tax) === 0,
        "Purchase tax is $0.00"
    );

    check(
        cents(order.totalCost) === 13875,
        "Total purchase cost is $138.75"
    );

    check(
        order.items.every(
            item => item.receivedQuantity === 0
        ),
        "Initial received quantities are zero"
    );

    check(
        String(order.createdBy) === String(manager._id),
        "Order creator recorded correctly"
    );

    check(
        await inventorySnapshot() === originalInventory,
        "Order creation does not change inventory"
    );

    // ==========================================
    // TEST 3: INVALID ORDER REQUESTS
    // ==========================================

    heading("TEST 3: INVALID ORDER REQUESTS");

    const beforeInvalid = await snapshot();

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            supplierId: String(new mongoose.Types.ObjectId())
        }, manager._id),
        /supplier/i,
        "Nonexistent supplier rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: []
        }, manager._id),
        /at least one product/i,
        "Empty order rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: [
                orderData.items[0],
                orderData.items[0]
            ]
        }, manager._id),
        /duplicate/i,
        "Duplicate product rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: [{
                productId: String(coke._id),
                orderedQuantity: 10,
                unitCost: 1
            }]
        }, manager._id),
        /not supplied/i,
        "Unassociated product rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: [{
                ...orderData.items[0],
                orderedQuantity: -5
            }]
        }, manager._id),
        /positive whole number/i,
        "Negative quantity rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: [{
                ...orderData.items[0],
                orderedQuantity: 2.5
            }]
        }, manager._id),
        /positive whole number/i,
        "Fractional quantity rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            items: [{
                ...orderData.items[0],
                unitCost: -3
            }]
        }, manager._id),
        /monetary amount/i,
        "Negative purchase cost rejected"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder({
            ...orderData,
            expectedDeliveryDate: futureDate(-1)
        }, manager._id),
        /past/i,
        "Past delivery date rejected"
    );

    await verifyUnchanged(
        beforeInvalid,
        "Invalid purchase requests"
    );

    // ==========================================
    // TEST 4: ROLE RESTRICTIONS
    // ==========================================

    heading("TEST 4: ROLE RESTRICTIONS");

    const beforeRoles = await snapshot();

    await expectReject(
        () => purchaseService.createPurchaseOrder(
            orderData,
            cashier._id
        ),
        /not authorized/i,
        "Cashier cannot create purchase orders"
    );

    await expectReject(
        () => purchaseService.createPurchaseOrder(
            orderData,
            clerk._id
        ),
        /not authorized/i,
        "Inventory clerk cannot create purchase orders"
    );

    await expectReject(
        () => purchaseService.approvePurchaseOrder(
            orderId,
            clerk._id
        ),
        /not authorized/i,
        "Inventory clerk cannot approve orders"
    );

    await expectReject(
        () => purchaseService.cancelPurchaseOrder(
            orderId,
            "Unauthorized cancellation",
            cashier._id
        ),
        /not authorized/i,
        "Cashier cannot cancel orders"
    );

    await verifyUnchanged(
        beforeRoles,
        "Unauthorized operations"
    );

    // ==========================================
    // TEST 5: APPROVE PURCHASE ORDER
    // ==========================================

    heading("TEST 5: APPROVE PURCHASE ORDER");

    await expectReject(
        () => purchaseService.placePurchaseOrder(
            orderId,
            manager._id
        ),
        /only approved/i,
        "Draft order cannot be placed"
    );

    order = await purchaseService.approvePurchaseOrder(
        orderId,
        manager._id
    );

    check(
        order.status === "approved",
        "Purchase order approved"
    );

    check(
        String(order.approvedBy) === String(manager._id),
        "Approving manager recorded"
    );

    check(
        !!order.approvedAt,
        "Approval date recorded"
    );

    await expectReject(
        () => purchaseService.approvePurchaseOrder(
            orderId,
            manager._id
        ),
        /only draft/i,
        "Duplicate approval rejected"
    );

    check(
        await inventorySnapshot() === originalInventory,
        "Approval does not change inventory"
    );

    // ==========================================
    // TEST 6: PLACE PURCHASE ORDER
    // ==========================================

    heading("TEST 6: PLACE PURCHASE ORDER");

    order = await purchaseService.placePurchaseOrder(
        orderId,
        manager._id
    );

    check(
        order.status === "ordered",
        "Purchase order placed"
    );

    check(
        !!order.orderedAt,
        "Order placement date recorded"
    );

    await expectReject(
        () => purchaseService.placePurchaseOrder(
            orderId,
            manager._id
        ),
        /only approved/i,
        "Duplicate order placement rejected"
    );

    check(
        await inventorySnapshot() === originalInventory,
        "Order placement does not change inventory"
    );

    const milkItem = order.items.find(
        item => item.sku === "P001"
    );

    const breadItem = order.items.find(
        item => item.sku === "P002"
    );

    const eggsItem = order.items.find(
        item => item.sku === "P003"
    );

    const firstShipment = {
        items: [
            {
                orderItemId: String(milkItem._id),
                quantity: 10,
                batchId: `${prefix}-MILK-01`,
                expiryDate: futureDate(30)
            },
            {
                orderItemId: String(breadItem._id),
                quantity: 5,
                batchId: `${prefix}-BREAD-01`,
                expiryDate: futureDate(10)
            }
        ]
    };

    // Capture Observer notifications.

    const events = [];

    const testObserver = {
        update(event) {
            events.push({
                type: event.type,
                productId: String(event.product._id),
                quantityDelta: event.quantityDelta,
                purchaseOrderId: event.purchaseOrderId
            });
        }
    };

    stockSubject.subscribe(testObserver);

    try {
        // ======================================
        // TEST 7: PARTIAL SHIPMENT
        // ======================================

        heading("TEST 7: PARTIAL SHIPMENT");

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                firstShipment,
                cashier._id
            ),
            /not authorized/i,
            "Cashier cannot receive purchase shipments"
        );

        let result =
            await purchaseService.receivePurchaseOrder(
                orderId,
                firstShipment,
                clerk._id
            );

        order = result.order;

        check(
            order.status === "partiallyReceived",
            "Order marked partially received"
        );

        check(
            result.receivedBatches.length === 2,
            "Two stock batches created"
        );

        check(
            await getStock(milk._id) === initialMilk + 10,
            "Milk inventory increased by 10"
        );

        check(
            await getStock(bread._id) === initialBread + 5,
            "Bread inventory increased by 5"
        );

        check(
            await getStock(eggs._id) === initialEggs,
            "Egg inventory remains unchanged"
        );

        check(
            order.items.id(milkItem._id).receivedQuantity === 10,
            "Milk received quantity recorded"
        );

        check(
            order.items.id(breadItem._id).receivedQuantity === 5,
            "Bread received quantity recorded"
        );

        check(
            order.items.id(eggsItem._id).receivedQuantity === 0,
            "Egg received quantity remains zero"
        );

        check(
            !order.receivedAt,
            "Incomplete order has no completion date"
        );

        check(
            await StockBatch.countDocuments() ===
                initialBatchCount + 2,
            "Stock batch count increased by two"
        );

        check(
            await StockMovement.countDocuments() ===
                initialMovementCount + 2,
            "Two stock movement records created"
        );

        check(
            events.length === 2,
            "Two Observer notifications generated"
        );

        check(
            events.every(
                event =>
                    event.type === "RECEIVE" &&
                    event.purchaseOrderId === order.purchaseOrderId
            ),
            "Observer events reference purchase order"
        );

        // ======================================
        // TEST 8: INVALID SHIPMENTS
        // ======================================

        heading("TEST 8: INVALID SHIPMENTS");

        const beforeInvalidShipment = await snapshot();

        const beforeEventCount = events.length;

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                {
                    items: [{
                        ...firstShipment.items[0],
                        quantity: 1
                    }]
                },
                clerk._id
            ),
            /batch id already exists/i,
            "Duplicate batch ID rejected"
        );

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                {
                    items: [{
                        ...firstShipment.items[0],
                        quantity: 11,
                        batchId: `${prefix}-EXCESS`
                    }]
                },
                clerk._id
            ),
            /exceeds remaining/i,
            "Excessive shipment rejected"
        );

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                {
                    items: [{
                        ...firstShipment.items[0],
                        quantity: 0,
                        batchId: `${prefix}-ZERO`
                    }]
                },
                clerk._id
            ),
            /positive whole number/i,
            "Zero received quantity rejected"
        );

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                {
                    items: [{
                        ...firstShipment.items[0],
                        batchId: `${prefix}-EXPIRED`,
                        expiryDate: futureDate(-1)
                    }]
                },
                clerk._id
            ),
            /expired stock/i,
            "Expired shipment rejected"
        );

        await expectReject(
            () => purchaseService.cancelPurchaseOrder(
                orderId,
                "Cancel partially received order",
                manager._id
            ),
            /cannot be cancelled/i,
            "Partially received order cannot be cancelled"
        );

        await verifyUnchanged(
            beforeInvalidShipment,
            "Invalid shipments"
        );

        check(
            events.length === beforeEventCount,
            "Invalid shipments generated no notifications"
        );

        // ======================================
        // TEST 9: TRANSACTION ROLLBACK
        // ======================================

        heading("TEST 9: TRANSACTION ROLLBACK");

        const beforeRollback = await snapshot();

        const rollbackEventCount = events.length;

        // The first item is valid and performs writes.
        // The second item fails because it exceeds
        // the remaining ordered quantity.

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                {
                    items: [
                        {
                            orderItemId: String(milkItem._id),
                            quantity: 1,
                            batchId: `${prefix}-ROLLBACK`,
                            expiryDate: futureDate(30)
                        },
                        {
                            orderItemId: String(eggsItem._id),
                            quantity: 11,
                            batchId: `${prefix}-INVALID-EGGS`,
                            expiryDate: futureDate(30)
                        }
                    ]
                },
                clerk._id
            ),
            /exceeds remaining/i,
            "Shipment transaction failed as expected"
        );

        await verifyUnchanged(
            beforeRollback,
            "Transaction rollback"
        );

        check(
            await StockBatch.countDocuments({
                batchId: `${prefix}-ROLLBACK`
            }) === 0,
            "Temporary stock batch rolled back"
        );

        check(
            events.length === rollbackEventCount,
            "Rolled-back shipment generated no notifications"
        );

        // ======================================
        // TEST 10: COMPLETE SHIPMENT
        // ======================================

        heading("TEST 10: COMPLETE SHIPMENT");

        const finalShipment = {
            items: [
                {
                    orderItemId: String(milkItem._id),
                    quantity: 10,
                    batchId: `${prefix}-MILK-02`,
                    expiryDate: futureDate(30)
                },
                {
                    orderItemId: String(breadItem._id),
                    quantity: 10,
                    batchId: `${prefix}-BREAD-02`,
                    expiryDate: futureDate(10)
                },
                {
                    orderItemId: String(eggsItem._id),
                    quantity: 10,
                    batchId: `${prefix}-EGGS-01`,
                    expiryDate: futureDate(30)
                }
            ]
        };

        result =
            await purchaseService.receivePurchaseOrder(
                orderId,
                finalShipment,
                clerk._id
            );

        order = result.order;

        check(
            order.status === "received",
            "Purchase order fully received"
        );

        check(
            !!order.receivedAt,
            "Delivery completion date recorded"
        );

        check(
            order.items.every(
                item =>
                    item.receivedQuantity ===
                    item.orderedQuantity
            ),
            "All ordered quantities fully received"
        );

        check(
            await getStock(milk._id) === initialMilk + 20,
            "Final milk quantity correct"
        );

        check(
            await getStock(bread._id) === initialBread + 15,
            "Final bread quantity correct"
        );

        check(
            await getStock(eggs._id) === initialEggs + 10,
            "Final egg quantity correct"
        );

        check(
            cents(order.totalCost) === 13875,
            "Original purchase cost preserved"
        );

        check(
            await StockBatch.countDocuments() ===
                initialBatchCount + 5,
            "Five total stock batches created"
        );

        check(
            await StockMovement.countDocuments() ===
                initialMovementCount + 5,
            "Five total stock movements created"
        );

        check(
            events.length === 5,
            "Five total Observer notifications"
        );

        const beforeDuplicateDelivery = await snapshot();

        await expectReject(
            () => purchaseService.receivePurchaseOrder(
                orderId,
                finalShipment,
                clerk._id
            ),
            /not awaiting delivery/i,
            "Completed order cannot receive duplicate delivery"
        );

        await verifyUnchanged(
            beforeDuplicateDelivery,
            "Duplicate delivery prevention"
        );

        check(
            events.length === 5,
            "Duplicate delivery generated no notifications"
        );

        // ======================================
        // TEST 11: PURCHASE ORDER CANCELLATION
        // ======================================

        heading("TEST 11: PURCHASE ORDER CANCELLATION");

        const beforeCancellation =
            await inventorySnapshot();

        let cancelledOrder =
            await purchaseService.createPurchaseOrder(
                {
                    ...orderData,
                    notes: "Cancellation test order"
                },
                manager._id
            );

        cancelledOrder =
            await purchaseService.approvePurchaseOrder(
                cancelledOrder._id,
                manager._id
            );

        cancelledOrder =
            await purchaseService.placePurchaseOrder(
                cancelledOrder._id,
                manager._id
            );

        cancelledOrder =
            await purchaseService.cancelPurchaseOrder(
                cancelledOrder._id,
                "Supplier delivery no longer required",
                manager._id
            );

        check(
            cancelledOrder.status === "cancelled",
            "Eligible purchase order cancelled"
        );

        check(
            String(cancelledOrder.cancelledBy) ===
                String(manager._id),
            "Cancellation employee recorded"
        );

        check(
            !!cancelledOrder.cancelledAt,
            "Cancellation date recorded"
        );

        check(
            cancelledOrder.cancellationReason ===
                "Supplier delivery no longer required",
            "Cancellation reason preserved"
        );

        check(
            await inventorySnapshot() === beforeCancellation,
            "Cancellation does not change inventory"
        );

        await expectReject(
            () => purchaseService.cancelPurchaseOrder(
                orderId,
                "Cancel completed order",
                manager._id
            ),
            /cannot be cancelled/i,
            "Completed purchase order cannot be cancelled"
        );

        // ======================================
        // TEST 12: SEARCH AND DETAILS
        // ======================================

        heading("TEST 12: SEARCH AND DETAILS");

        const allOrders =
            await purchaseService.getPurchaseOrders();

        check(
            allOrders.length === 2,
            "Two purchase orders retrieved"
        );

        const receivedOrders =
            await purchaseService.getPurchaseOrders(
                "",
                "received"
            );

        check(
            receivedOrders.length === 1,
            "Received order filter works"
        );

        const cancelledOrders =
            await purchaseService.getPurchaseOrders(
                "",
                "cancelled"
            );

        check(
            cancelledOrders.length === 1,
            "Cancelled order filter works"
        );

        const searchResults =
            await purchaseService.getPurchaseOrders(
                order.purchaseOrderId
            );

        check(
            searchResults.length === 1,
            "Search by purchase order ID works"
        );

        const supplierOrders =
            await purchaseService.getPurchaseOrders(
                "",
                "",
                String(supplier._id)
            );

        check(
            supplierOrders.length === 2,
            "Supplier purchase order filter works"
        );

        const details =
            await purchaseService.getPurchaseOrderById(
                orderId
            );

        check(
            details.supplier.name === supplier.name,
            "Supplier details populated"
        );

        check(
            details.createdBy.name === manager.name,
            "Order creator populated"
        );

        check(
            details.items.every(
                item => !!item.product?.name
            ),
            "Product details populated"
        );

        // ======================================
        // TEST 13: STOCK MOVEMENT HISTORY
        // ======================================

        heading("TEST 13: STOCK MOVEMENT HISTORY");

        const movements =
            await purchaseService.getPurchaseOrderMovements(
                orderId
            );

        check(
            movements.length === 5,
            "Five purchase order movements retrieved"
        );

        check(
            movements.every(
                movement =>
                    movement.movementType === "RECEIVE"
            ),
            "All movements have RECEIVE type"
        );

        check(
            movements.every(
                movement =>
                    movement.referenceId ===
                    order.purchaseOrderId
            ),
            "All movements reference purchase order"
        );

        check(
            movements.every(
                movement =>
                    String(movement.performedBy._id) ===
                    String(clerk._id)
            ),
            "Receiving employee recorded correctly"
        );

        check(
            movements.reduce(
                (sum, movement) =>
                    sum + movement.quantityDelta,
                0
            ) === 45,
            "Stock movements total 45 units"
        );

        check(
            movements.every(
                movement =>
                    movement.previousQuantity +
                    movement.quantityDelta ===
                    movement.newQuantity
            ),
            "Stock movement quantities are consistent"
        );

        // ======================================
        // TEST 14: PURCHASE ORDER STATISTICS
        // ======================================

        heading("TEST 14: PURCHASE ORDER STATISTICS");

        const stats =
            await purchaseService.getPurchaseOrderStats();

        check(
            stats.totalOrders === 2,
            "Total purchase orders correct"
        );

        check(
            stats.receivedOrders === 1,
            "Completed purchase order count correct"
        );

        check(
            stats.cancelledOrders === 1,
            "Cancelled purchase order count correct"
        );

        check(
            stats.openOrders === 0,
            "No remaining open purchase orders"
        );

        check(
            stats.totalOrderedUnits === 45,
            "Cancelled quantities excluded from totals"
        );

        check(
            stats.totalReceivedUnits === 45,
            "Total received units correct"
        );

        check(
            stats.outstandingUnits === 0,
            "No outstanding shipment quantities"
        );

        check(
            cents(stats.totalPurchaseCost) === 13875,
            "Completed purchase cost correct"
        );

        check(
            cents(stats.openOrderValue) === 0,
            "No open purchase order value"
        );

        // ======================================
        // TEST 15: INVENTORY CONSISTENCY
        // ======================================

        heading("TEST 15: INVENTORY CONSISTENCY");

        const finalProducts = await Product.find();

        const finalTotalStock = finalProducts.reduce(
            (sum, product) => sum + product.quantity,
            0
        );

        check(
            finalTotalStock === initialTotalStock + 45,
            "Total inventory increased by exactly 45 units"
        );

        check(
            finalProducts.length === initialProducts.length,
            "Product count unchanged"
        );

        for (const product of finalProducts) {
            const batches = await StockBatch.find({
                product: product._id
            });

            const batchQuantity = batches.reduce(
                (sum, batch) => sum + batch.quantity,
                0
            );

            check(
                batchQuantity === product.quantity,
                `Product and batch stock consistent: ${product.name}`
            );

            if (!["P001", "P002", "P003"].includes(product.sku)) {
                const original = initialProducts.find(
                    item =>
                        String(item._id) === String(product._id)
                );

                check(
                    original.quantity === product.quantity,
                    `Unrelated product unchanged: ${product.name}`
                );
            }
        }

        heading("FINAL PURCHASE ORDER RECORDS");

        console.table(
            (await PurchaseOrder.find()).map(item => ({
                purchaseOrderId: item.purchaseOrderId,
                supplier: item.supplierName,
                status: item.status,
                totalCost: item.totalCost,
                orderedUnits: item.items.reduce(
                    (sum, line) =>
                        sum + line.orderedQuantity,
                    0
                ),
                receivedUnits: item.items.reduce(
                    (sum, line) =>
                        sum + line.receivedQuantity,
                    0
                )
            }))
        );

        heading("FINAL PURCHASE ORDER STATISTICS");

        console.table(stats);

        heading("FINAL INVENTORY SUMMARY");

        console.table([
            {
                product: milk.name,
                before: initialMilk,
                received: 20,
                after: await getStock(milk._id)
            },
            {
                product: bread.name,
                before: initialBread,
                received: 15,
                after: await getStock(bread._id)
            },
            {
                product: eggs.name,
                before: initialEggs,
                received: 10,
                after: await getStock(eggs._id)
            }
        ]);

        console.log("Initial inventory:", initialTotalStock);
        console.log("Final inventory:", finalTotalStock);

    } finally {
        stockSubject.unsubscribe(testObserver);
    }
}

run()
    .then(() => {
        heading("PURCHASE ORDER INTEGRATION TEST PASSED");

        console.log("Passed:", passed);
        console.log("Failed:", failed);
    })
    .catch(error => {
        heading("PURCHASE ORDER INTEGRATION TEST FAILED");

        console.error(error);
        console.log("Passed:", passed);
        console.log("Failed:", failed);

        process.exitCode = 1;
    })
    .finally(async () => {
        await mongoose.disconnect();

        console.log("\nDatabase connection closed.");
    });
