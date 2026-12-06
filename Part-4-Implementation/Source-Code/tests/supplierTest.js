const mongoose = require("mongoose");
const assert = require("node:assert/strict");

require("../models/role");

const Employee = require("../models/employee");
const Product = require("../models/product");
const Supplier = require("../models/supplier");
const PurchaseOrder = require("../models/purchaseOrder");
const StockBatch = require("../models/stockBatch");
const StockMovement = require("../models/stockMovement");

const supplierService = require("../services/supplierService");

// IMPORTANT: Use only the isolated test database.
const TEST_DATABASE = "smallMartAutomationTest";

const TEST_URI =
    "mongodb://127.0.0.1:27017/" +
    TEST_DATABASE +
    "?replicaSet=rs0";

let passed = 0;

function heading(title) {
    console.log("\n==========================================");
    console.log(title);
    console.log("==========================================");
}

function pass(message) {
    passed++;
    console.log(`PASS: ${message}`);
}

function check(actual, expected, message) {
    assert.deepEqual(actual, expected, message);
    pass(message);
}

async function expectFailure(action, pattern, message) {
    await assert.rejects(action, pattern);
    pass(message);
}

// Capture inventory records before and after testing.
async function getInventorySnapshot() {
    return {
        products: await Product.find()
            .sort({ _id: 1 })
            .lean(),

        stockBatches: await StockBatch.find()
            .sort({ _id: 1 })
            .lean(),

        stockMovements: await StockMovement.find()
            .sort({ _id: 1 })
            .lean()
    };
}

async function runTests() {
    try {
        heading("SUPPLIER MANAGEMENT BACKEND TEST");

        await mongoose.connect(TEST_URI);

        check(
            mongoose.connection.name,
            TEST_DATABASE,
            "Connected to isolated test database"
        );

        const hello = await mongoose.connection.db
            .admin()
            .command({ hello: 1 });

        check(
            hello.setName,
            "rs0",
            "Replica set verified"
        );

        check(
            hello.isWritablePrimary,
            true,
            "MongoDB PRIMARY verified"
        );

        // Initialize model indexes.
        await Supplier.init();
        await PurchaseOrder.init();

        // Protect against accidental repeated execution.
        check(
            await Supplier.countDocuments(),
            0,
            "Initial supplier collection is empty"
        );

        check(
            await PurchaseOrder.countDocuments(),
            0,
            "Initial purchase order collection is empty"
        );

        const initialInventory =
            await getInventorySnapshot();

        // ==========================================
        // TEST 1: EMPLOYEE AUTHORIZATION
        // ==========================================

        heading("TEST 1: EMPLOYEE AUTHORIZATION");

        const manager = await Employee.findOne({
            email: "manager@smallmart.com",
            status: "active"
        }).populate("role");

        const cashier = await Employee.findOne({
            email: "cashier@smallmart.com",
            status: "active"
        }).populate("role");

        const inventoryClerk = await Employee.findOne({
            email: "inventory@smallmart.com",
            status: "active"
        }).populate("role");

        check(
            manager?.role?.name,
            "manager",
            "Manager role verified"
        );

        check(
            cashier?.role?.name,
            "cashier",
            "Cashier role verified"
        );

        check(
            inventoryClerk?.role?.name,
            "inventoryClerk",
            "Inventory clerk role verified"
        );

        // ==========================================
        // TEST 2: PRODUCT RETRIEVAL
        // ==========================================

        heading("TEST 2: PRODUCT RETRIEVAL");

        const products =
            await supplierService.getAvailableProducts();

        check(
            products.length,
            10,
            "All 10 active products retrieved"
        );

        const productMap = new Map(
            products.map(product => [
                product.sku,
                product
            ])
        );

        function productId(sku) {
            const product = productMap.get(sku);

            assert.ok(product, `Missing product: ${sku}`);

            return product._id.toString();
        }

        const freshFoodData = {
            name: "Fresh Valley Foods",
            contactPerson: "James Wilson",
            phone: "416-555-0201",
            email: "freshvalley@example.com",
            address: "Brampton, Ontario",
            products: [
                productId("P001"),
                productId("P002"),
                productId("P003")
            ],
            paymentTerms: "Net 15",
            leadTimeDays: 2,
            notes: "Fresh dairy and bakery products."
        };

        const wholesaleData = {
            name: "Maple Wholesale Distribution",
            contactPerson: "Emma Davis",
            phone: "416-555-0202",
            email: "maplewholesale@example.com",
            address: "Mississauga, Ontario",
            products: [
                productId("P004"),
                productId("P005"),
                productId("P009"),
                productId("P010")
            ],
            paymentTerms: "Net 30",
            leadTimeDays: 5,
            notes: "General grocery and household supplies."
        };

        const beverageData = {
            name: "Ontario Beverage and Snacks",
            contactPerson: "Daniel Miller",
            phone: "416-555-0203",
            email: "ontariobeverage@example.com",
            address: "Toronto, Ontario",
            products: [
                productId("P006"),
                productId("P007"),
                productId("P008")
            ],
            paymentTerms: "Net 30",
            leadTimeDays: 3,
            notes: "Beverages and snack products."
        };

        // ==========================================
        // TEST 3: REGISTER SUPPLIERS
        // ==========================================

        heading("TEST 3: REGISTER SUPPLIERS");

        const freshSupplier =
            await supplierService.registerSupplier(
                freshFoodData,
                manager._id
            );

        const wholesaleSupplier =
            await supplierService.registerSupplier(
                wholesaleData,
                manager._id
            );

        const beverageSupplier =
            await supplierService.registerSupplier(
                beverageData,
                manager._id
            );

        check(
            await Supplier.countDocuments(),
            3,
            "Three suppliers registered"
        );

        check(
            freshSupplier.status,
            "active",
            "New supplier is active"
        );

        check(
            freshSupplier.phone,
            "4165550201",
            "Phone number normalized"
        );

        check(
            freshSupplier.products.length,
            3,
            "Fresh food product associations"
        );

        check(
            wholesaleSupplier.products.length,
            4,
            "Wholesale product associations"
        );

        check(
            beverageSupplier.products.length,
            3,
            "Beverage product associations"
        );

        check(
            String(freshSupplier.registeredBy),
            String(manager._id),
            "Supplier registration employee recorded"
        );

        check(
            new Set([
                freshSupplier.supplierId,
                wholesaleSupplier.supplierId,
                beverageSupplier.supplierId
            ]).size,
            3,
            "Unique supplier IDs generated"
        );

        // ==========================================
        // TEST 4: SEARCH SUPPLIERS
        // ==========================================

        heading("TEST 4: SEARCH SUPPLIERS");

        const nameResults =
            await supplierService.getSuppliers("Fresh");

        check(
            nameResults.length,
            1,
            "Search by supplier name"
        );

        check(
            nameResults[0].name,
            "Fresh Valley Foods",
            "Correct supplier returned"
        );

        check(
            (await supplierService.getSuppliers(
                "416-555-0202"
            )).length,
            1,
            "Search by formatted phone number"
        );

        check(
            (await supplierService.getSuppliers(
                "Daniel Miller"
            )).length,
            1,
            "Search by contact person"
        );

        check(
            (await supplierService.getSuppliers(
                "freshvalley@example.com"
            )).length,
            1,
            "Search by email"
        );

        check(
            (await supplierService.getSuppliers(
                freshSupplier.supplierId
            )).length,
            1,
            "Search by supplier ID"
        );

        check(
            (await supplierService.getSuppliers(".*")).length,
            0,
            "Regular expression characters safely escaped"
        );

        // ==========================================
        // TEST 5: SUPPLIER DETAILS
        // ==========================================

        heading("TEST 5: SUPPLIER DETAILS");

        const details =
            await supplierService.getSupplierById(
                freshSupplier._id
            );

        check(
            details.products.length,
            3,
            "Associated products populated"
        );

        check(
            details.registeredBy.name,
            manager.name,
            "Registration employee populated"
        );

        check(
            details.products.every(product =>
                Boolean(product.sku && product.name)
            ),
            true,
            "Product information available"
        );

        // ==========================================
        // TEST 6: UPDATE SUPPLIER
        // ==========================================

        heading("TEST 6: UPDATE SUPPLIER");

        const updated =
            await supplierService.updateSupplier(
                freshSupplier._id,
                {
                    ...freshFoodData,
                    contactPerson: "James Anderson",
                    leadTimeDays: 1,
                    paymentTerms: "Net 30",

                    // Attempt to modify protected fields.
                    supplierId: "INVALID-ID",
                    status: "inactive",
                    registeredBy: cashier._id
                },
                manager._id
            );

        check(
            updated.contactPerson,
            "James Anderson",
            "Contact person updated"
        );

        check(
            updated.leadTimeDays,
            1,
            "Lead time updated"
        );

        check(
            updated.paymentTerms,
            "Net 30",
            "Payment terms updated"
        );

        check(
            updated.supplierId,
            freshSupplier.supplierId,
            "Supplier ID protected"
        );

        check(
            updated.status,
            "active",
            "Supplier status protected"
        );

        check(
            String(updated.registeredBy),
            String(manager._id),
            "Registration employee protected"
        );

        // ==========================================
        // TEST 7: INVALID INPUT
        // ==========================================

        heading("TEST 7: INVALID INPUT");

        await expectFailure(
            () => supplierService.registerSupplier(
                { ...freshFoodData, name: "" },
                manager._id
            ),
            /Supplier name/,
            "Empty supplier name rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                { ...freshFoodData, phone: "123" },
                manager._id
            ),
            /Phone number/,
            "Invalid phone number rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                { ...freshFoodData, email: "invalid-email" },
                manager._id
            ),
            /Invalid supplier email/,
            "Invalid email rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                { ...freshFoodData, leadTimeDays: -1 },
                manager._id
            ),
            /Lead time/,
            "Negative lead time rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                { ...freshFoodData, leadTimeDays: 1.5 },
                manager._id
            ),
            /Lead time/,
            "Fractional lead time rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                {
                    ...freshFoodData,
                    paymentTerms: "Invalid Terms"
                },
                manager._id
            ),
            /Invalid supplier payment terms/,
            "Invalid payment terms rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                {
                    ...freshFoodData,
                    products: ["invalid-id"]
                },
                manager._id
            ),
            /Invalid supplied product ID/,
            "Invalid product ID rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                {
                    ...freshFoodData,
                    products: [
                        productId("P001"),
                        productId("P001")
                    ]
                },
                manager._id
            ),
            /Duplicate supplied products/,
            "Duplicate product associations rejected"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                {
                    ...freshFoodData,
                    products: [
                        new mongoose.Types.ObjectId()
                            .toString()
                    ]
                },
                manager._id
            ),
            /selected products do not exist/,
            "Nonexistent product rejected"
        );

        check(
            await Supplier.countDocuments(),
            3,
            "Invalid registrations created no records"
        );

        // ==========================================
        // TEST 8: ROLE RESTRICTIONS
        // ==========================================

        heading("TEST 8: ROLE RESTRICTIONS");

        await expectFailure(
            () => supplierService.registerSupplier(
                freshFoodData,
                cashier._id
            ),
            /not authorized/,
            "Cashier cannot register suppliers"
        );

        await expectFailure(
            () => supplierService.registerSupplier(
                freshFoodData,
                inventoryClerk._id
            ),
            /not authorized/,
            "Inventory clerk cannot register suppliers"
        );

        await expectFailure(
            () => supplierService.updateSupplier(
                freshSupplier._id,
                freshFoodData,
                cashier._id
            ),
            /not authorized/,
            "Cashier cannot update suppliers"
        );

        await expectFailure(
            () => supplierService.toggleSupplierStatus(
                freshSupplier._id,
                inventoryClerk._id
            ),
            /not authorized/,
            "Inventory clerk cannot deactivate suppliers"
        );

        // ==========================================
        // TEST 9: SUPPLIER STATUS
        // ==========================================

        heading("TEST 9: SUPPLIER STATUS");

        const inactive =
            await supplierService.toggleSupplierStatus(
                wholesaleSupplier._id,
                manager._id
            );

        check(
            inactive.status,
            "inactive",
            "Supplier deactivated"
        );

        check(
            (await supplierService.getActiveSuppliers()).length,
            2,
            "Inactive supplier excluded from active list"
        );

        check(
            (await supplierService.getSuppliers(
                "",
                "inactive"
            )).length,
            1,
            "Inactive supplier filter"
        );

        check(
            (await supplierService.getSuppliers(
                "",
                "active"
            )).length,
            2,
            "Active supplier filter"
        );

        const reactivated =
            await supplierService.toggleSupplierStatus(
                wholesaleSupplier._id,
                manager._id
            );

        check(
            reactivated.status,
            "active",
            "Supplier reactivated"
        );

        check(
            (await supplierService.getActiveSuppliers()).length,
            3,
            "All suppliers active again"
        );

        // ==========================================
        // TEST 10: OPEN ORDER PROTECTION
        // ==========================================

        heading("TEST 10: OPEN ORDER PROTECTION");

        // Create a temporary draft purchase order
        // solely for testing supplier protection.

        const temporaryOrder = await PurchaseOrder.create({
            purchaseOrderId: "PO-SUPPLIER-TEST-001",
            supplier: beverageSupplier._id,
            supplierName: beverageSupplier.name,

            items: [{
                product: productId("P006"),
                productName: productMap.get("P006").name,
                sku: "P006",
                orderedQuantity: 10,
                receivedQuantity: 0,
                unitCost: 1.50,
                lineTotal: 15.00
            }],

            subtotal: 15.00,
            tax: 0,
            shippingCost: 0,
            totalCost: 15.00,
            status: "draft",
            createdBy: manager._id,
            notes: "Temporary supplier protection test."
        });

        try {
            await expectFailure(
                () => supplierService.toggleSupplierStatus(
                    beverageSupplier._id,
                    manager._id
                ),
                /open purchase orders exist/,
                "Supplier with open order cannot be deactivated"
            );

            const protectedSupplier =
                await Supplier.findById(beverageSupplier._id);

            check(
                protectedSupplier.status,
                "active",
                "Protected supplier remains active"
            );

            const history =
                await supplierService.getSupplierPurchaseHistory(
                    beverageSupplier._id
                );

            check(
                history.length,
                1,
                "Supplier purchase history retrieved"
            );

            check(
                history[0].purchaseOrderId,
                temporaryOrder.purchaseOrderId,
                "Correct purchase order retrieved"
            );

            const stats =
                await supplierService.getSupplierStats();

            check(
                stats.openPurchaseOrders,
                1,
                "Open purchase order statistics"
            );
        } finally {
            // Remove only the temporary test order.
            await PurchaseOrder.deleteOne({
                _id: temporaryOrder._id,
                purchaseOrderId: "PO-SUPPLIER-TEST-001"
            });
        }

        check(
            await PurchaseOrder.countDocuments(),
            0,
            "Temporary purchase order removed"
        );

        // ==========================================
        // TEST 11: SUPPLIER STATISTICS
        // ==========================================

        heading("TEST 11: SUPPLIER STATISTICS");

        const stats =
            await supplierService.getSupplierStats();

        check(
            stats.totalSuppliers,
            3,
            "Total supplier count"
        );

        check(
            stats.activeSuppliers,
            3,
            "Active supplier count"
        );

        check(
            stats.inactiveSuppliers,
            0,
            "Inactive supplier count"
        );

        check(
            stats.totalSuppliedProducts,
            10,
            "All ten products covered by suppliers"
        );

        check(
            stats.openPurchaseOrders,
            0,
            "No remaining open purchase orders"
        );

        // ==========================================
        // TEST 12: INVENTORY CONSISTENCY
        // ==========================================

        heading("TEST 12: INVENTORY CONSISTENCY");

        const finalInventory =
            await getInventorySnapshot();

        check(
            finalInventory.products,
            initialInventory.products,
            "All product records unchanged"
        );

        check(
            finalInventory.stockBatches,
            initialInventory.stockBatches,
            "All stock batch records unchanged"
        );

        check(
            finalInventory.stockMovements,
            initialInventory.stockMovements,
            "All stock movement records unchanged"
        );

        // ==========================================
        // FINAL RESULTS
        // ==========================================

        heading("FINAL SUPPLIER RECORDS");

        const suppliers =
            await supplierService.getSuppliers();

        console.table(
            suppliers.map(supplier => ({
                name: supplier.name,
                products: supplier.products.length,
                paymentTerms: supplier.paymentTerms,
                leadTimeDays: supplier.leadTimeDays,
                status: supplier.status
            }))
        );

        heading("FINAL SUPPLIER STATISTICS");

        console.table(stats);

        heading("SUPPLIER MANAGEMENT TEST PASSED");

        console.log(`Passed: ${passed}`);
        console.log("Failed: 0");

    } finally {
        await mongoose.disconnect();

        console.log("\nDatabase connection closed.");
    }
}

runTests().catch(error => {
    heading("SUPPLIER MANAGEMENT TEST FAILED");

    console.error(error);

    console.log(`Passed before failure: ${passed}`);

    process.exitCode = 1;
});
