
require("dotenv").config();

const mongoose = require("mongoose");
const assert = require("node:assert/strict");

const Customer = require("../models/customer");
const Employee = require("../models/employee");
const customerService = require("../services/customerService");


// ========================================
// SAMPLE CUSTOMERS
// ========================================

const sampleCustomers = [

    {
        name: "John Smith",
        phone: "416-555-0101",
        email: "john@example.com",
        address: ""
    },

    {
        name: "Emily Brown",
        phone: "416-555-0102",
        email: "emily@example.com",
        address: ""
    },

    {
        name: "Daniel Wilson",
        phone: "416-555-0103",
        email: "daniel@example.com",
        address: ""
    }

];


// ========================================
// RUN CUSTOMER BACKEND TESTS
// ========================================

async function runTests() {

    try {

        await mongoose.connect(process.env.MONGO_URI);

        await Customer.init();

        console.log("MongoDB connected successfully");

        console.log("\n================================");
        console.log("CUSTOMER BACKEND TESTS");
        console.log("================================");


        // Find existing employees

        const manager = await Employee.findOne({
            email: "manager@smallmart.com"
        }).populate("role");

        const cashier = await Employee.findOne({
            email: "cashier@smallmart.com"
        }).populate("role");

        const inventoryClerk = await Employee.findOne({
            email: "inventory@smallmart.com"
        }).populate("role");


        assert.ok(manager, "Manager account not found.");
        assert.ok(cashier, "Cashier account not found.");
        assert.ok(
            inventoryClerk,
            "Inventory clerk account not found."
        );


        console.log("Manager:", manager.name);
        console.log("Cashier:", cashier.name);
        console.log("Inventory Clerk:", inventoryClerk.name);


        // Prevent accidental repeated registration

        const existing = await Customer.findOne({
            phone: {
                $in: [
                    "4165550101",
                    "4165550102",
                    "4165550103"
                ]
            }
        });

        if (existing) {

            throw new Error(
                "Sample customers already exist. " +
                "Do not run this registration test again."
            );

        }


        const beforeCount = await Customer.countDocuments();

        const customers = [];


        // ========================================
        // TEST 1: CUSTOMER REGISTRATION
        // ========================================

        console.log("\nTEST 1 - Customer registration");

        for (let i = 0; i < sampleCustomers.length; i++) {

            const employee = i === 0
                ? manager
                : cashier;

            const customer =
                await customerService.registerCustomer(
                    sampleCustomers[i],
                    employee._id
                );

            customers.push(customer);

            assert.ok(customer.customerId);

            assert.equal(customer.loyaltyPoints, 0);

            assert.equal(customer.lifetimePoints, 0);

            assert.equal(customer.totalSpent, 0);

            assert.equal(customer.totalPurchases, 0);

            assert.equal(customer.status, "active");

            console.log(
                "Registered:",
                customer.name,
                "|",
                customer.customerId
            );

        }

        assert.equal(
            await Customer.countDocuments(),
            beforeCount + 3
        );

        assert.equal(
            new Set(customers.map(c => c.customerId)).size,
            3
        );

        console.log("Customer registration: PASSED");


        // ========================================
        // TEST 2: DUPLICATE PHONE PREVENTION
        // ========================================

        console.log("\nTEST 2 - Duplicate phone prevention");

        await assert.rejects(

            () => customerService.registerCustomer({

                name: "Duplicate Customer",
                phone: "(416) 555-0101",
                email: "duplicate@example.com"

            }, cashier._id),

            /phone number already exists/i

        );

        assert.equal(
            await Customer.countDocuments(),
            beforeCount + 3
        );

        console.log("Duplicate phone prevention: PASSED");


        // ========================================
        // TEST 3: CUSTOMER SEARCH
        // ========================================

        console.log("\nTEST 3 - Customer search");

        const nameResults =
            await customerService.getCustomers("John Smith");

        assert.ok(
            nameResults.some(
                c => String(c._id) === String(customers[0]._id)
            )
        );


        const phoneResults =
            await customerService.getCustomers("416-555-0102");

        assert.ok(
            phoneResults.some(
                c => String(c._id) === String(customers[1]._id)
            )
        );


        const idResults =
            await customerService.getCustomers(
                customers[2].customerId
            );

        assert.ok(
            idResults.some(
                c => String(c._id) === String(customers[2]._id)
            )
        );

        console.log("Search by name: PASSED");
        console.log("Search by phone: PASSED");
        console.log("Search by customer ID: PASSED");


        // ========================================
        // TEST 4: CUSTOMER PROFILE UPDATE
        // ========================================

        console.log("\nTEST 4 - Customer profile update");

        const updatedCustomer =
            await customerService.updateCustomer(

                customers[1]._id,

                {
                    name: "Emily Brown",
                    phone: "4165550102",
                    email: "emily.brown@example.com",
                    address: "Brampton, Ontario",

                    // These fields must be ignored
                    loyaltyPoints: 9999,
                    status: "inactive"
                },

                cashier._id

            );

        assert.equal(
            updatedCustomer.email,
            "emily.brown@example.com"
        );

        assert.equal(
            updatedCustomer.address,
            "Brampton, Ontario"
        );

        assert.equal(updatedCustomer.loyaltyPoints, 0);

        assert.equal(updatedCustomer.status, "active");

        console.log("Customer profile update: PASSED");
        console.log("Protected loyalty fields: PASSED");


        // ========================================
        // TEST 5: DUPLICATE PHONE UPDATE
        // ========================================

        console.log("\nTEST 5 - Duplicate phone update");

        await assert.rejects(

            () => customerService.updateCustomer(

                customers[1]._id,

                {
                    name: "Emily Brown",
                    phone: "4165550101",
                    email: "emily.brown@example.com",
                    address: "Brampton, Ontario"
                },

                cashier._id

            ),

            /phone number belongs to another customer/i

        );

        const unchangedCustomer =
            await customerService.getCustomerById(
                customers[1]._id
            );

        assert.equal(
            unchangedCustomer.phone,
            "4165550102"
        );

        console.log("Duplicate phone update: PASSED");


        // ========================================
        // TEST 6: INVALID CUSTOMER INFORMATION
        // ========================================

        console.log("\nTEST 6 - Invalid customer information");

        await assert.rejects(

            () => customerService.registerCustomer({

                name: "Invalid Customer",
                phone: "123",
                email: "invalid@example.com"

            }, cashier._id),

            /valid phone number/i

        );


        await assert.rejects(

            () => customerService.registerCustomer({

                name: "Invalid Customer",
                phone: "4165550104",
                email: "invalid-email"

            }, cashier._id),

            /valid email address/i

        );

        console.log("Invalid phone prevention: PASSED");
        console.log("Invalid email prevention: PASSED");


        // ========================================
        // TEST 7: EMPLOYEE AUTHORIZATION
        // ========================================

        console.log("\nTEST 7 - Employee authorization");

        await assert.rejects(

            () => customerService.registerCustomer({

                name: "Unauthorized Customer",
                phone: "4165550105",
                email: "unauthorized@example.com"

            }, inventoryClerk._id),

            /not authorized/i

        );


        await assert.rejects(

            () => customerService.toggleCustomerStatus(
                customers[0]._id,
                cashier._id
            ),

            /not authorized/i

        );

        console.log(
            "Inventory clerk registration prevention: PASSED"
        );

        console.log(
            "Cashier status modification prevention: PASSED"
        );


        // ========================================
        // TEST 8: CUSTOMER DEACTIVATION
        // ========================================

        console.log("\nTEST 8 - Customer deactivation");

        const inactiveCustomer =
            await customerService.toggleCustomerStatus(

                customers[2]._id,
                manager._id

            );

        assert.equal(inactiveCustomer.status, "inactive");

        await assert.rejects(

            () => customerService.findActiveCustomer(
                customers[2].customerId
            ),

            /active customer was not found/i

        );

        console.log("Customer deactivation: PASSED");
        console.log("Inactive customer POS prevention: PASSED");


        // ========================================
        // TEST 9: CUSTOMER REACTIVATION
        // ========================================

        console.log("\nTEST 9 - Customer reactivation");

        const activeCustomer =
            await customerService.toggleCustomerStatus(

                customers[2]._id,
                manager._id

            );

        assert.equal(activeCustomer.status, "active");

        const foundCustomer =
            await customerService.findActiveCustomer(
                customers[2].customerId
            );

        assert.equal(
            String(foundCustomer._id),
            String(customers[2]._id)
        );

        console.log("Customer reactivation: PASSED");


        // ========================================
        // TEST 10: LOYALTY HISTORY
        // ========================================

        console.log("\nTEST 10 - Loyalty history");

        for (const customer of customers) {

            const history =
                await customerService.getLoyaltyHistory(
                    customer._id
                );

            assert.equal(history.length, 0);

        }

        console.log("Empty loyalty history: PASSED");


        // ========================================
        // FINAL DATABASE VERIFICATION
        // ========================================

        assert.equal(
            await Customer.countDocuments(),
            beforeCount + 3
        );

        const finalCustomers = await Customer.find({

            _id: {
                $in: customers.map(c => c._id)
            }

        }).sort({ name: 1 });


        for (const customer of finalCustomers) {

            assert.equal(customer.status, "active");
            assert.equal(customer.loyaltyPoints, 0);
            assert.equal(customer.lifetimePoints, 0);
            assert.equal(customer.totalSpent, 0);
            assert.equal(customer.totalPurchases, 0);

        }


        console.log("\n================================");
        console.log("FINAL CUSTOMER RECORDS");
        console.log("================================");

        console.table(

            finalCustomers.map(customer => ({

                Name: customer.name,
                Phone: customer.phone,
                Points: customer.loyaltyPoints,
                Status: customer.status

            }))

        );


        console.log("\nCUSTOMER DASHBOARD STATISTICS");

        console.table(
            await customerService.getCustomerStats()
        );


        console.log("\n================================");
        console.log("ALL CUSTOMER BACKEND TESTS PASSED");
        console.log("================================");


    } catch (error) {

        console.error("\nCUSTOMER TEST FAILED:");

        console.error(error.message);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("\nMongoDB disconnected.");

    }

}


runTests();
